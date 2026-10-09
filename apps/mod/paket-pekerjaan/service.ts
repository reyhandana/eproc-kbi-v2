import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { eprocNotify } from '../_shared/eprocNotify.js';
import { isMetodeTerbuka, kbliIntersects } from '../_shared/eprocTenderEligibility.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { isVendorOwnDataActor, resolveVendorId } from '../_shared/eprocVendorHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from '../_shared/vendorFileStorage.js';
import {
    PAKTA_TEKS,
    PAKTA_VERSI,
    PP_MSG,
    STATUS_SAYA_LABEL,
    cekPersyaratanWajib,
    parseApplyItems,
    resolveApplyState,
    resolvePengumumanSort,
    resolveSayaSort,
    segeraBerakhir,
    sisaHari,
    statusSaya,
    urlBerkasMilik,
    type ApplyItem,
    type ApplyState,
    type Persyaratan,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Pembuktian UUID sederhana. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(PP_MSG.TENANT);
    }
}

/** UUID wajib. */
function needUuid(v: unknown, message: string = PP_MSG.REQUIRED): string {
    const s = String(v ?? '').trim();
    if (!UUID_RE.test(s)) {
        throw errValidate(message);
    }
    return s;
}

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['paket', 'tender_undangan', 'paket_apply', 'paket_apply_dokumen', 'paket_pengumuman', 'vendor']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PP_MSG.NOT_AVAILABLE);
        }
    }
}

/** Aktor: penyedia murni (vendor_id dari akun) atau developer (boleh memilih vendor_id untuk uji). */
async function resolveActor(knex: Knex, ctx: Ctx, params: Record<string, unknown>, wajibVendor: boolean): Promise<{ vendorId: string | null; own: boolean }> {
    if (await isVendorOwnDataActor(knex, ctx.userId)) {
        const own = await resolveVendorId(knex, ctx.userId);
        if (!own) {
            throw errValidate(PP_MSG.VENDOR_MISSING);
        }
        // vendor_id dari klien sengaja diabaikan.
        return { vendorId: own, own: true };
    }
    const asked = String(params.vendor_id ?? '').trim();
    if (asked !== '') {
        return { vendorId: needUuid(asked, PP_MSG.VENDOR_REQUIRED), own: false };
    }
    if (wajibVendor) {
        throw errValidate(PP_MSG.VENDOR_REQUIRED);
    }
    return { vendorId: null, own: false };
}

/** Keadaan penyedia yang memengaruhi Apply. */
type VendorState = { nama: string | null; aktif: boolean; diblacklist: boolean; kbli: unknown };

/** Muat keadaan penyedia (status aktif, blacklist, KBLI). */
async function loadVendorState(knex: Knex, tenantId: string, vendorId: string | null): Promise<VendorState> {
    if (!vendorId) {
        return { nama: null, aktif: true, diblacklist: false, kbli: null };
    }
    const v = (await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first('vendor_nama', 'vendor_status')) as { vendor_nama?: string; vendor_status?: string } | undefined;
    if (!v) {
        throw errValidate(PP_MSG.VENDOR_MISSING);
    }
    const hari = new Date().toISOString().slice(0, 10);
    const bl = (await knex.schema.hasTable('vendor_blacklist'))
        ? await knex('vendor_blacklist')
              .where({ vendor_id: vendorId, vendor_blacklist_status: 'active' })
              .where((b) => void b.whereNull('vendor_blacklist_mulai').orWhere('vendor_blacklist_mulai', '<=', hari))
              .where((b) => void b.whereNull('vendor_blacklist_selesai').orWhere('vendor_blacklist_selesai', '>=', hari))
              .first('vendor_blacklist_id')
        : undefined;
    const detail = (await knex.schema.hasTable('vendor_detail')) ? ((await knex('vendor_detail').where({ vendor_id: vendorId }).first('vendor_kbli')) as { vendor_kbli?: unknown } | undefined) : undefined;
    return { nama: v.vendor_nama ?? null, aktif: String(v.vendor_status ?? '') === 'active', diblacklist: Boolean(bl), kbli: detail?.vendor_kbli ?? null };
}

/** Tanggal dari kolom DB → Date atau null. */
function toDate(v: unknown): Date | null {
    if (!v) return null;
    const d = new Date(v as string | number | Date);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** Query dasar paket + pengumuman milik tenant (tanpa HPS). */
function basePaketQuery(knex: Knex, tenantId: string, hasKbliCol: boolean) {
    const cols = [
        'p.paket_id',
        'p.paket_judul',
        'p.paket_status',
        'p.paket_deskripsi',
        'm.metode_kode',
        'm.metode_nama',
        'pg.pengumuman_nomor',
        'pg.pengumuman_judul',
        'pg.pengumuman_uraian',
        'pg.pengumuman_mulai',
        'pg.pengumuman_batas_akhir',
        'pg.pengumuman_kontak_nama',
        'pg.pengumuman_kontak_email',
        'pg.pengumuman_kontak_telp',
        'pg.pengumuman_status',
        'pg.pengumuman_revisi',
        'pg.pengumuman_diterbitkan_pada',
        knex.raw(`EXISTS (SELECT 1 FROM paket_tahap x JOIN ${MD_TABLE.tahap} t ON t.tahap_id = x.tahap_id WHERE x.paket_id = p.paket_id AND t.tahap_kode = 'pengumuman') AS punya_tahap_pengumuman`),
    ];
    if (hasKbliCol) cols.push('pd.paket_kbli');
    return knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin('paket_detail as pd', 'pd.paket_id', 'p.paket_id')
        .leftJoin('paket_pengumuman as pg', 'pg.paket_id', 'p.paket_id')
        .where('p.tenant_id', tenantId)
        .select(cols);
}

/** Kolom paket_kbli ada? */
async function hasKbli(knex: Knex): Promise<boolean> {
    return (await knex.schema.hasTable('paket_detail')) && (await knex.schema.hasColumn('paket_detail', 'paket_kbli'));
}

/** Hitung keputusan Apply untuk satu baris paket. */
function applyStateOf(row: Record<string, unknown>, vs: VendorState, sudahApply: boolean, now: Date): ApplyState {
    return resolveApplyState({
        sudahApply,
        paketStatus: String(row.paket_status ?? ''),
        metodeTerbuka: isMetodeTerbuka(row.metode_kode, row.metode_nama),
        kbliCocok: kbliIntersects(row.paket_kbli, vs.kbli),
        vendorAktif: vs.aktif,
        diblacklist: vs.diblacklist,
        punyaTahapPengumuman: row.punya_tahap_pengumuman === true,
        pengumumanStatus: (row.pengumuman_status as string | null) ?? null,
        mulai: toDate(row.pengumuman_mulai),
        batasAkhir: toDate(row.pengumuman_batas_akhir),
        now,
    });
}

/** Dokumen paket yang boleh dilihat penyedia (publik, bukan rahasia/HPS) termasuk lampiran pengumuman. */
async function loadDokumenPublik(knex: Knex, paketId: string): Promise<{ nama: string; url: string | null }[]> {
    const rows = (await knex('paket_dokumen')
        .where({ paket_id: paketId })
        .where((b) => void b.where('paket_dokumen_publik', true).orWhere('paket_dokumen_rahasia', false))
        .whereNot('paket_dokumen_jenis', 'hps')
        .orderBy('created_at', 'asc')
        .select('paket_dokumen_label', 'paket_dokumen_nama', 'paket_dokumen_jenis', 'paket_dokumen_url')) as Record<string, unknown>[];
    return rows.map((d) => ({ nama: String(d.paket_dokumen_nama || d.paket_dokumen_label || d.paket_dokumen_jenis || 'Dokumen'), url: (d.paket_dokumen_url as string | null) ?? null }));
}

/** Persyaratan terpilih paket. */
async function loadPersyaratan(knex: Knex, paketId: string): Promise<(Persyaratan & { keterangan: string | null })[]> {
    if (!(await knex.schema.hasTable('paket_persyaratan'))) {
        return [];
    }
    const rows = (await knex('paket_persyaratan').where({ paket_id: paketId, dipilih: true }).orderBy('urutan', 'asc').select('paket_persyaratan_id', 'nama', 'wajib', 'keterangan')) as Record<string, unknown>[];
    return rows.map((r) => ({ paket_persyaratan_id: String(r.paket_persyaratan_id), nama: String(r.nama), wajib: r.wajib === true, keterangan: (r.keterangan as string | null) ?? null }));
}

/** Sudah ada keikutsertaan (undangan/apply) vendor pada paket? */
async function sudahTerdaftar(knex: Knex, paketId: string, vendorId: string | null): Promise<boolean> {
    if (!vendorId) return false;
    const r = await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId }).first('tender_undangan_id');
    return Boolean(r);
}

/** Satu baris paket tersedia untuk penyedia (galat ramah bila tidak ada). */
async function loadPaketRow(knex: Knex, tenantId: string, paketId: string): Promise<Record<string, unknown>> {
    const row = (await basePaketQuery(knex, tenantId, await hasKbli(knex)).where('p.paket_id', paketId).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    return row;
}

/** Bentuk ringkas baris pengumuman untuk daftar/detail. */
function toPengumuman(row: Record<string, unknown>, state: ApplyState, sudahApply: boolean, now: Date): Record<string, unknown> {
    const batas = toDate(row.pengumuman_batas_akhir);
    return {
        paket_id: row.paket_id,
        judul: row.pengumuman_judul || row.paket_judul,
        paket_judul: row.paket_judul,
        nomor: row.pengumuman_nomor ?? null,
        metode_nama: row.metode_nama ?? null,
        mulai: row.pengumuman_mulai ?? null,
        batas_akhir: row.pengumuman_batas_akhir ?? null,
        sisa_hari: sisaHari(batas, now),
        segera: segeraBerakhir(batas, now),
        berakhir: batas ? now.getTime() > batas.getTime() : false,
        sudah_apply: sudahApply,
        bisa_apply: state.boleh,
        alasan: state.alasan,
    };
}

/** data.list — ringkasan akses + penyedia aktif. */
export async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, false);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    return { ok: true, vendor_id: actor.vendorId, vendor_nama: vs.nama, vendor_aktif: vs.aktif, diblacklist: vs.diblacklist };
}

/** pengumuman.list — paket tender terbuka yang sedang/telah diumumkan, sesuai KBLI penyedia. */
export async function pengumumanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, false);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = String(params.status ?? 'aktif');
    const { column, dir } = resolvePengumumanSort(params.sort_field, params.sort_order);
    const now = new Date();

    let q = basePaketQuery(knex, tenantId, await hasKbli(knex)).whereIn('p.paket_status', ['published', 'berjalan']);
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'pg.pengumuman_judul', 'pg.pengumuman_nomor', 'm.metode_nama']);
    const rows = (await q.orderBy(column, dir).orderBy('p.paket_judul', 'asc')) as Record<string, unknown>[];

    // Hanya tender terbuka yang pengumumannya diterbitkan (atau paket tanpa tahap pengumuman) dan KBLI-nya cocok.
    const tampil = rows.filter((r) => {
        if (!isMetodeTerbuka(r.metode_kode, r.metode_nama)) return false;
        if (r.punya_tahap_pengumuman === true && r.pengumuman_status !== 'diterbitkan') return false;
        return kbliIntersects(r.paket_kbli, vs.kbli);
    });
    const ids = tampil.map((r) => String(r.paket_id));
    const terdaftar = new Set<string>();
    if (actor.vendorId && ids.length > 0) {
        for (const x of (await knex('tender_undangan').where({ vendor_id: actor.vendorId }).whereIn('paket_id', ids).pluck('paket_id')) as string[]) terdaftar.add(String(x));
    }
    const semua = tampil.map((r) => {
        const sudah = terdaftar.has(String(r.paket_id));
        return toPengumuman(r, applyStateOf(r, vs, sudah, now), sudah, now);
    });
    const aktif = semua.filter((x) => !x.berakhir);
    const filtered = status === 'semua' ? semua : status === 'berakhir' ? semua.filter((x) => x.berakhir) : aktif;
    const summary = {
        aktif: aktif.length,
        sudah_apply: semua.filter((x) => x.sudah_apply).length,
        segera: aktif.filter((x) => x.segera).length,
        berakhir: semua.length - aktif.length,
    };
    return { ...listResponse(filtered.slice(offset, offset + limit), filtered.length, page, limit), summary };
}

/** Detail pengumuman satu paket (tanpa HPS) + keputusan Apply. */
async function buildDetail(knex: Knex, tenantId: string, row: Record<string, unknown>, vendorId: string | null, vs: VendorState) {
    const now = new Date();
    const paketId = String(row.paket_id);
    const sudah = await sudahTerdaftar(knex, paketId, vendorId);
    const state = applyStateOf(row, vs, sudah, now);
    return {
        ...toPengumuman(row, state, sudah, now),
        uraian: row.pengumuman_uraian || row.paket_deskripsi || null,
        revisi: row.pengumuman_revisi ?? 0,
        diterbitkan_pada: row.pengumuman_diterbitkan_pada ?? null,
        kontak: { nama: row.pengumuman_kontak_nama ?? null, email: row.pengumuman_kontak_email ?? null, telp: row.pengumuman_kontak_telp ?? null },
        persyaratan: await loadPersyaratan(knex, paketId),
        dokumen: await loadDokumenPublik(knex, paketId),
        tenant_id: tenantId,
    };
}

/** pengumuman.get — detail pengumuman satu paket. */
export async function pengumumanGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, false);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    const row = await loadPaketRow(knex, tenantId, needUuid(params.paket_id));
    const detail = await buildDetail(knex, tenantId, row, actor.vendorId, vs);
    const { tenant_id: _t, ...out } = detail;
    return out;
}

/** apply.get — data wizard: pengumuman, persyaratan, dokumen profil penyedia, teks pakta. */
export async function applyGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, true);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    const row = await loadPaketRow(knex, tenantId, needUuid(params.paket_id));
    const detail = await buildDetail(knex, tenantId, row, actor.vendorId, vs);
    const profil = (await knex.schema.hasTable('vendor_dokumen'))
        ? ((await knex('vendor_dokumen')
              .where({ vendor_id: actor.vendorId })
              .orderBy('created_at', 'desc')
              .select('vendor_dokumen_id', 'vendor_dokumen_jenis', 'vendor_dokumen_kategori', 'vendor_dokumen_nomor', 'vendor_dokumen_berlaku_sampai', 'vendor_dokumen_url')) as Record<string, unknown>[])
        : [];
    const { tenant_id: _t, ...out } = detail;
    return { ...out, vendor_nama: vs.nama, dokumen_profil: profil, pakta: { versi: PAKTA_VERSI, teks: PAKTA_TEKS } };
}

/** apply.dokumen_upload — unggah berkas persyaratan ke folder penyedia (belum terkait apply sampai dikirim). */
export async function applyDokumenUpload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const vs = await loadVendorState(knex, tenantId, vendorId);
    const row = await loadPaketRow(knex, tenantId, needUuid(params.paket_id));
    const state = applyStateOf(row, vs, await sudahTerdaftar(knex, String(row.paket_id), vendorId), new Date());
    if (!state.boleh) {
        throw errValidate(state.alasan ?? PP_MSG.TIDAK_BOLEH_APPLY);
    }
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(vendorId, info.purpose, info.ext, params.file as Buffer);
    return { result: { ok: true, url, nama: String(params.file_name ?? '').trim() || null }, message: 'Berkas diunggah.' };
}

/** apply.submit — validasi ulang lalu simpan apply + persyaratan + keikutsertaan secara atomik. */
export async function applySubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const paketId = needUuid(params.paket_id);
    const setuju = params.pakta_setuju === true || params.pakta_setuju === 'true' || params.pakta_setuju === 1 || params.pakta_setuju === '1';
    if (!setuju) {
        throw errValidate(PP_MSG.PAKTA_WAJIB);
    }
    if (String(params.pakta_versi ?? '') !== PAKTA_VERSI) {
        throw errValidate(PP_MSG.PAKTA_VERSI);
    }
    const items = parseApplyItems(params.items);

    const applyId = randomUUID();
    const undanganId = randomUUID();
    let paketJudul = '';
    let picUser = ctx.userId;
    await knex.transaction(async (trx) => {
        const vs = await loadVendorState(trx, tenantId, vendorId);
        const row = await loadPaketRow(trx, tenantId, paketId);
        const state = applyStateOf(row, vs, await sudahTerdaftar(trx, paketId, vendorId), new Date());
        if (!state.boleh) {
            throw errValidate(state.alasan ?? PP_MSG.TIDAK_BOLEH_APPLY);
        }
        paketJudul = String(row.paket_judul ?? '');
        const pers = await loadPersyaratan(trx, paketId);
        const known = new Set(pers.map((p) => p.paket_persyaratan_id));
        const pakai: ApplyItem[] = items.filter((i) => known.has(i.paket_persyaratan_id));
        const kurang = cekPersyaratanWajib(pakai, pers);
        if (kurang.length > 0) {
            throw errValidate(`${PP_MSG.PERSYARATAN}: ${kurang.join(', ')}.`);
        }
        // Siapkan baris dokumen (berkas wajib milik penyedia; dokumen profil harus ada).
        const dokRows: Record<string, unknown>[] = [];
        for (const it of pakai) {
            const p = pers.find((x) => x.paket_persyaratan_id === it.paket_persyaratan_id) as Persyaratan;
            const base = { paket_apply_dokumen_id: randomUUID(), tenant_id: tenantId, paket_apply_id: applyId, paket_persyaratan_id: p.paket_persyaratan_id, persyaratan_nama: p.nama, dokumen_jenis: it.jenis, created_by: ctx.userId };
            if (it.jenis === 'upload') {
                if (!urlBerkasMilik(it.url, vendorId)) {
                    throw errValidate(PP_MSG.BERKAS_INVALID);
                }
                dokRows.push({ ...base, dokumen_nama: it.nama, dokumen_url: it.url });
            } else if (it.jenis === 'profil') {
                const vd = (await trx('vendor_dokumen')
                    .where({ vendor_dokumen_id: it.vendor_dokumen_id, vendor_id: vendorId })
                    .first('vendor_dokumen_id', 'vendor_dokumen_jenis', 'vendor_dokumen_nomor', 'vendor_dokumen_berlaku_sampai', 'vendor_dokumen_url')) as Record<string, unknown> | undefined;
                if (!vd) {
                    throw errValidate(PP_MSG.DOKUMEN_PROFIL);
                }
                dokRows.push({ ...base, dokumen_nama: vd.vendor_dokumen_jenis, dokumen_url: vd.vendor_dokumen_url ?? null, vendor_dokumen_id: vd.vendor_dokumen_id, dokumen_nomor: vd.vendor_dokumen_nomor ?? null, dokumen_berlaku_sampai: vd.vendor_dokumen_berlaku_sampai ?? null });
            } else if (it.pernyataan) {
                dokRows.push({ ...base, dokumen_nama: 'Pernyataan penyedia' });
            }
        }
        const pic = (await trx('paket').where({ paket_id: paketId }).first('paket_pic_user_id')) as { paket_pic_user_id?: string } | undefined;
        picUser = String(pic?.paket_pic_user_id ?? ctx.userId);
        const now = trx.fn.now();
        try {
            await trx('tender_undangan').insert({
                tender_undangan_id: undanganId,
                tenant_id: tenantId,
                paket_id: paketId,
                vendor_id: vendorId,
                tender_undangan_sumber: 'apply',
                tender_undangan_diundang_pada: now,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
            await trx('paket_apply').insert({
                paket_apply_id: applyId,
                tenant_id: tenantId,
                paket_id: paketId,
                vendor_id: vendorId,
                tender_undangan_id: undanganId,
                paket_apply_status: 'diajukan',
                paket_apply_pakta_versi: PAKTA_VERSI,
                paket_apply_pakta_pada: now,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        } catch (err) {
            if ((err as { code?: string })?.code === '23505') {
                throw errValidate(PP_MSG.SUDAH_APPLY);
            }
            throw err;
        }
        if (dokRows.length > 0) {
            await trx('paket_apply_dokumen').insert(dokRows);
        }
        await writeAudit(trx, { tenantId, entity: 'paket_apply', id: applyId, action: 'apply', before: null, after: { paket_id: paketId, vendor_id: vendorId, jumlah_persyaratan: dokRows.length, pakta_versi: PAKTA_VERSI }, userId: ctx.userId });
    });
    try {
        await eprocNotify(knex, {
            user_id: picUser,
            jenis: 'info',
            judul: 'Penyedia mengajukan Apply',
            pesan: `Ada Apply baru pada paket "${paketJudul}".`.slice(0, 200),
            module_id: 'paket',
            entity_type: 'paket_apply',
            entity_id: applyId,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
    return { result: { ok: true, paket_apply_id: applyId, paket_id: paketId }, message: 'Apply berhasil dikirim.' };
}

/** Baris paket yang diikuti penyedia (undangan atau apply) beserta tahap berjalan dan hasil penetapan. */
function sayaQuery(knex: Knex, tenantId: string, vendorId: string) {
    return knex('tender_undangan as tu')
        .join('paket as p', 'p.paket_id', 'tu.paket_id')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin('paket_apply as pa', function joinApply() {
            this.on('pa.paket_id', '=', 'tu.paket_id').andOn('pa.vendor_id', '=', 'tu.vendor_id');
        })
        .leftJoin('penetapan as pet', 'pet.paket_id', 'p.paket_id')
        .where({ 'tu.tenant_id': tenantId, 'tu.vendor_id': vendorId })
        .select(
            'p.paket_id',
            'p.paket_judul',
            'p.paket_status',
            'm.metode_nama',
            'tu.tender_undangan_sumber as sumber',
            'tu.tender_undangan_diundang_pada as apply_pada',
            'pa.paket_apply_id',
            'pet.penetapan_status',
            'pet.vendor_id_pemenang',
            knex.raw(`(SELECT t.tahap_nama FROM paket_tahap x JOIN ${MD_TABLE.tahap} t ON t.tahap_id = x.tahap_id WHERE x.paket_id = p.paket_id AND x.paket_tahap_status = 'ongoing' ORDER BY x.paket_tahap_urutan ASC LIMIT 1) AS tahap_berjalan`),
        );
}

/** Tambah status keikutsertaan pada baris Paket Saya. */
function withStatus(r: Record<string, unknown>, vendorId: string): Record<string, unknown> {
    const st = statusSaya(String(r.paket_status ?? ''), (r.penetapan_status as string | null) ?? null, (r.vendor_id_pemenang as string | null) ?? null, vendorId);
    const { penetapan_status: _p, vendor_id_pemenang: _v, ...rest } = r;
    return { ...rest, status: st, status_label: STATUS_SAYA_LABEL[st] };
}

/** saya.list — paket yang diikuti/diundang beserta ringkasan. */
export async function sayaList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const filter = String(params.status ?? '');
    const { column, dir } = resolveSayaSort(params.sort_field, params.sort_order);
    let q = sayaQuery(knex, tenantId, vendorId);
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'm.metode_nama']);
    const rows = ((await q.orderBy(column, dir)) as Record<string, unknown>[]).map((r) => withStatus(r, vendorId));
    const filtered = filter === '' ? rows : rows.filter((r) => r.status === filter);
    const summary = {
        total: rows.length,
        diundang: rows.filter((r) => r.sumber === 'undangan').length,
        mengikuti: rows.filter((r) => r.status === 'mengikuti').length,
        menang: rows.filter((r) => r.status === 'menang').length,
    };
    return { ...listResponse(filtered.slice(offset, offset + limit), filtered.length, page, limit), summary };
}

/** saya.get — detail keikutsertaan: persyaratan terkirim, persetujuan pakta, dan progres tahap (tanpa HPS). */
export async function sayaGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = tenantOf(ctx);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const paketId = needUuid(params.paket_id);
    const base = (await sayaQuery(knex, tenantId, vendorId).where('p.paket_id', paketId).first()) as Record<string, unknown> | undefined;
    if (!base) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    const apply = base.paket_apply_id
        ? ((await knex('paket_apply').where({ paket_apply_id: base.paket_apply_id }).first('paket_apply_pakta_versi', 'paket_apply_pakta_pada', 'paket_apply_status')) as Record<string, unknown>)
        : null;
    const dokumen = base.paket_apply_id
        ? await knex('paket_apply_dokumen').where({ paket_apply_id: base.paket_apply_id }).orderBy('created_at', 'asc').select('persyaratan_nama', 'dokumen_jenis', 'dokumen_nama', 'dokumen_url', 'dokumen_nomor', 'dokumen_berlaku_sampai')
        : [];
    const tahapan = await knex('paket_tahap as x')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'x.tahap_id')
        .where({ 'x.paket_id': paketId, 'x.tenant_id': tenantId })
        .orderBy('x.paket_tahap_urutan', 'asc')
        .select('t.tahap_nama', 'x.paket_tahap_status');
    return { ...withStatus(base, vendorId), apply, dokumen, tahapan };
}
