import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../eprocAudit.js';
import { catatPengumumanDilihat } from '../eprocPengumumanService.js';
import { MD_TABLE } from '../eprocMdHelpers.js';
import { eprocNotify } from '../eprocNotify.js';
import { isMetodeTerbuka, kbliIntersects } from '../eprocTenderEligibility.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../fwModuleHelpers.js';
import { errValidate } from '../fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload, VENDOR_FILE_MAX_BYTES, VENDOR_FILE_MSG } from '../vendorFileStorage.js';
import { buildPaktaIntegritasPdf, validatePaktaBasahUpload } from './applyPaktaPdf.js';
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
    visiblePengumumanUntukPenyedia,
    type ApplyItem,
    type ApplyState,
    type Persyaratan,
} from './helpers.js';
import {
    allowedProfilIdsForPersyaratan,
    enrichPersyaratanProfilOptions,
    type ProfilDokumenRow,
} from './applyProfilDokumen.js';
import {instansiOf, needUuid, resolveActor, toDate, type Ctx } from './common.js';
export type { Ctx } from './common.js';

/** Pastikan tabel domain ada. */
async function assertTables(knex: Knex): Promise<void> {
    for (const t of ['paket', 'tender_undangan', 'paket_apply', 'paket_apply_dokumen', 'paket_pengumuman', 'vendor']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PP_MSG.NOT_AVAILABLE);
        }
    }
}

/** Keadaan penyedia yang memengaruhi Apply. */
type VendorState = { nama: string | null; aktif: boolean; diblacklist: boolean; kbli: unknown };

/** Muat keadaan penyedia (status aktif, blacklist, KBLI). */
async function loadVendorState(knex: Knex, tenantId: string, vendorId: string | null): Promise<VendorState> {
    if (!vendorId) {
        return { nama: null, aktif: true, diblacklist: false, kbli: null };
    }
    const v = (await knex('vendor').where({ vendor_id: vendorId, instansi_id: tenantId }).first('vendor_nama', 'vendor_status')) as { vendor_nama?: string; vendor_status?: string } | undefined;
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

/** Query dasar paket + pengumuman milik tenant (tanpa HPS). */
async function basePaketQuery(knex: Knex, tenantId: string, hasKbliCol: boolean) {
    const hasPublikasi = await knex.schema.hasColumn('paket', 'pakai_publikasi');
    const hasPeriode = await knex.schema.hasColumn('paket_pengumuman', 'pendaftaran_mulai');
    const cols: (string | Knex.Raw)[] = [
        'p.paket_id',
        'p.paket_judul',
        'p.paket_kode',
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
        knex.raw(`(SELECT x.paket_tahap_status FROM paket_tahap x JOIN ${MD_TABLE.tahap} t ON t.tahap_id = x.tahap_id WHERE x.paket_id = p.paket_id AND t.tahap_kode = 'pengumuman' ORDER BY x.paket_tahap_urutan LIMIT 1) AS tahap_pengumuman_status`),
    ];
    if (hasPublikasi) cols.push('p.pakai_publikasi');
    if (hasPeriode) cols.push('pg.pendaftaran_mulai', 'pg.pendaftaran_batas_akhir');
    if (hasKbliCol) cols.push('pd.paket_kbli');
    return knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin('paket_detail as pd', 'pd.paket_id', 'p.paket_id')
        .leftJoin('paket_pengumuman as pg', 'pg.paket_id', 'p.paket_id')
        .where('p.instansi_id', tenantId)
        .select(cols);
}

/** Kolom paket_kbli ada? */
async function hasKbli(knex: Knex): Promise<boolean> {
    return (await knex.schema.hasTable('paket_detail')) && (await knex.schema.hasColumn('paket_detail', 'paket_kbli'));
}

/** Hitung keputusan Apply untuk satu baris paket. */
function applyStateOf(row: Record<string, unknown>, vs: VendorState, sudahApply: boolean, now: Date, undanganTerkirim: boolean): ApplyState {
    const metodeKode = String(row.metode_kode ?? '');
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
        metodeKode,
        pakaiPublikasi: metodeKode === 'tender' || row.pakai_publikasi === true,
        pendaftaranMulai: toDate(row.pendaftaran_mulai),
        pendaftaranBatas: toDate(row.pendaftaran_batas_akhir),
        undanganTerkirim,
        tahapStatus: String(row.tahap_pengumuman_status ?? ''),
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
async function loadPersyaratan(knex: Knex, paketId: string): Promise<(Persyaratan & { keterangan: string | null; requirement_type_id: string | null })[]> {
    if (!(await knex.schema.hasTable('paket_persyaratan'))) {
        return [];
    }
    const cols = ['paket_persyaratan_id', 'nama', 'wajib', 'keterangan'];
    if (await knex.schema.hasColumn('paket_persyaratan', 'requirement_type_id')) cols.push('requirement_type_id');
    const rows = (await knex('paket_persyaratan').where({ paket_id: paketId, dipilih: true }).orderBy('urutan', 'asc').select(cols)) as Record<string, unknown>[];
    return rows.map((r) => ({
        paket_persyaratan_id: String(r.paket_persyaratan_id),
        nama: String(r.nama),
        wajib: r.wajib === true,
        keterangan: (r.keterangan as string | null) ?? null,
        requirement_type_id: r.requirement_type_id ? String(r.requirement_type_id) : null,
    }));
}

/** Dokumen profil penyedia untuk wizard Apply (termasuk kode kelengkapan). */
async function loadProfilDokumenRows(knex: Knex, tenantId: string, vendorId: string): Promise<ProfilDokumenRow[]> {
    if (!(await knex.schema.hasTable('vendor_dokumen'))) return [];
    const hasReview = await knex.schema.hasColumn('vendor_dokumen', 'review_status');
    const hasVersi = await knex.schema.hasColumn('vendor_dokumen', 'versi');
    const hasReqType = await knex.schema.hasColumn('vendor_dokumen', 'requirement_type_id');
    const hasVendorType = await knex.schema.hasTable('vendor_requirement_type');
    const q = knex('vendor_dokumen as d').where({ 'd.vendor_id': vendorId, 'd.instansi_id': tenantId }).orderBy('d.created_at', 'desc');
    if (hasVendorType && hasReqType) q.leftJoin('vendor_requirement_type as v', 'v.vendor_requirement_type_id', 'd.requirement_type_id');
    const cols = [
        'd.vendor_dokumen_id',
        'd.vendor_dokumen_jenis',
        'd.vendor_dokumen_kategori',
        'd.vendor_dokumen_nomor',
        'd.vendor_dokumen_berlaku_sampai',
        'd.vendor_dokumen_url',
    ];
    if (hasReqType) cols.push('d.requirement_type_id');
    if (hasReview) cols.push('d.review_status');
    if (hasVersi) cols.push('d.versi');
    if (hasVendorType && hasReqType) cols.push('v.kode as kelengkapan_kode');
    const rows = (await q.select(cols)) as Record<string, unknown>[];
    return rows.map((r) => ({
        vendor_dokumen_id: String(r.vendor_dokumen_id),
        vendor_dokumen_jenis: (r.vendor_dokumen_jenis as string | null) ?? null,
        vendor_dokumen_kategori: (r.vendor_dokumen_kategori as string | null) ?? null,
        vendor_dokumen_nomor: (r.vendor_dokumen_nomor as string | null) ?? null,
        vendor_dokumen_berlaku_sampai: r.vendor_dokumen_berlaku_sampai ? String(r.vendor_dokumen_berlaku_sampai).slice(0, 10) : null,
        vendor_dokumen_url: (r.vendor_dokumen_url as string | null) ?? null,
        requirement_type_id: r.requirement_type_id ? String(r.requirement_type_id) : null,
        review_status: hasReview ? ((r.review_status as string | null) ?? null) : 'approved',
        versi: hasVersi ? Number(r.versi ?? 1) : 1,
        kelengkapan_kode: (r.kelengkapan_kode as string | null) ?? null,
    }));
}

/** Jejak keikutsertaan penyedia pada satu paket. */
type IkutSerta = { sumber: string | null; adaApply: boolean; emailTerkirim: boolean };

/** Muat sumber undangan + ada-tidaknya apply untuk paket yang tampil. */
async function loadKeikutsertaan(knex: Knex, vendorId: string | null, paketIds: string[]): Promise<Map<string, IkutSerta>> {
    const map = new Map<string, IkutSerta>();
    if (!vendorId || paketIds.length === 0) return map;
    const hasEmail = await knex.schema.hasColumn('tender_undangan', 'tender_undangan_email_status');
    const undangan = (await knex('tender_undangan')
        .where({ vendor_id: vendorId })
        .whereIn('paket_id', paketIds)
        .select('paket_id', 'tender_undangan_sumber', ...(hasEmail ? ['tender_undangan_email_status'] : []))) as {
        paket_id: string;
        tender_undangan_sumber?: string;
        tender_undangan_email_status?: string;
    }[];
    for (const r of undangan) {
        map.set(String(r.paket_id), {
            sumber: String(r.tender_undangan_sumber ?? '') || null,
            adaApply: false,
            emailTerkirim: String(r.tender_undangan_email_status ?? '') === 'terkirim',
        });
    }
    const applies = (await knex('paket_apply').where({ vendor_id: vendorId }).whereIn('paket_id', paketIds).select('paket_id')) as { paket_id: string }[];
    for (const r of applies) {
        const id = String(r.paket_id);
        const cur = map.get(id) ?? { sumber: null, adaApply: false, emailTerkirim: false };
        cur.adaApply = true;
        map.set(id, cur);
    }
    return map;
}

/** Email undangan ke penyedia ini sudah berstatus terkirim? */
async function emailUndanganTerkirim(knex: Knex, paketId: string, vendorId: string | null): Promise<boolean> {
    if (!vendorId) return false;
    if (!(await knex.schema.hasColumn('tender_undangan', 'tender_undangan_email_status'))) return false;
    const r = (await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId }).first('tender_undangan_email_status')) as
        | { tender_undangan_email_status?: string }
        | undefined;
    return String(r?.tender_undangan_email_status ?? '') === 'terkirim';
}

/** Sudah ada keikutsertaan (undangan/apply) vendor pada paket? */
async function sudahTerdaftar(knex: Knex, paketId: string, vendorId: string | null): Promise<boolean> {
    if (!vendorId) return false;
    const r = await knex('tender_undangan').where({ paket_id: paketId, vendor_id: vendorId }).first('tender_undangan_id');
    return Boolean(r);
}

/** Paket boleh dilihat penyedia: tender terbuka (KBLI) atau undangan panitia. */
function rowVisibleUntukPenyedia(row: Record<string, unknown>, vs: VendorState, diundang: boolean): boolean {
    return visiblePengumumanUntukPenyedia({
        metodeTerbuka: isMetodeTerbuka(row.metode_kode, row.metode_nama),
        kbliCocok: kbliIntersects(row.paket_kbli, vs.kbli),
        punyaTahapPengumuman: row.punya_tahap_pengumuman === true,
        pengumumanStatus: (row.pengumuman_status as string | null) ?? null,
        diundang,
        pakaiPublikasi: String(row.metode_kode ?? '') === 'tender' || row.pakai_publikasi === true,
    });
}

/** Satu baris paket tersedia untuk penyedia (galat ramah bila tidak ada). */
async function loadPaketRow(knex: Knex, tenantId: string, paketId: string): Promise<Record<string, unknown>> {
    const row = (await (await basePaketQuery(knex, tenantId, await hasKbli(knex))).where('p.paket_id', paketId).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    return row;
}

/** Flag tampilan undangan/apply pada baris pengumuman. */
type PengumumanIkut = { diundang: boolean; sumber: string | null };

/** Bentuk ringkas baris pengumuman untuk daftar/detail. */
function toPengumuman(row: Record<string, unknown>, state: ApplyState, sudahApply: boolean, now: Date, ikut: PengumumanIkut = { diundang: false, sumber: null }): Record<string, unknown> {
    const batas = toDate(row.pengumuman_batas_akhir);
    return {
        paket_id: row.paket_id,
        judul: row.pengumuman_judul || row.paket_judul,
        paket_judul: row.paket_judul,
        paket_kode: row.paket_kode ?? null,
        nomor: row.pengumuman_nomor ?? null,
        metode_nama: row.metode_nama ?? null,
        metode_terbuka: isMetodeTerbuka(row.metode_kode, row.metode_nama),
        mulai: row.pengumuman_mulai ?? null,
        batas_akhir: row.pengumuman_batas_akhir ?? null,
        sisa_hari: sisaHari(batas, now),
        segera: segeraBerakhir(batas, now),
        berakhir: batas ? now.getTime() > batas.getTime() : false,
        diundang: ikut.diundang,
        sumber: ikut.sumber,
        sudah_apply: sudahApply,
        bisa_apply: state.boleh,
        alasan: state.alasan,
    };
}

/** data.list — ringkasan akses + penyedia aktif. */
export async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, false);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    return { ok: true, vendor_id: actor.vendorId, vendor_nama: vs.nama, vendor_aktif: vs.aktif, diblacklist: vs.diblacklist };
}

/** pengumuman.list — tender terbuka (KBLI) plus pengadaan lain yang mengundang penyedia. */
export async function pengumumanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, false);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = String(params.status ?? 'aktif');
    const jenis = String(params.jenis ?? 'semua');
    const { column, dir } = resolvePengumumanSort(params.sort_field, params.sort_order);
    const now = new Date();

    let q = (await basePaketQuery(knex, tenantId, await hasKbli(knex))).whereIn('p.paket_status', ['published', 'berjalan']);
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 'pg.pengumuman_judul', 'pg.pengumuman_nomor', 'm.metode_nama']);
    const rows = (await q.orderBy(column, dir).orderBy('p.paket_judul', 'asc')) as Record<string, unknown>[];
    const ikut = await loadKeikutsertaan(
        knex,
        actor.vendorId,
        rows.map((r) => String(r.paket_id)),
    );

    const tampil = rows.filter((r) => rowVisibleUntukPenyedia(r, vs, ikut.get(String(r.paket_id))?.sumber === 'undangan'));
    const semua = tampil.map((r) => {
        const src = ikut.get(String(r.paket_id));
        const diundang = src?.sumber === 'undangan';
        const sudahApply = src?.sumber === 'apply' || Boolean(src?.adaApply);
        const terdaftar = Boolean(src?.sumber);
        return toPengumuman(r, applyStateOf(r, vs, terdaftar, now, src?.emailTerkirim === true), sudahApply, now, { diundang, sumber: src?.sumber ?? null });
    });
    const byJenis = jenis === 'undangan' ? semua.filter((x) => x.diundang) : jenis === 'tender' ? semua.filter((x) => x.metode_terbuka) : semua;
    const aktif = byJenis.filter((x) => !x.berakhir);
    const filtered = status === 'semua' ? byJenis : status === 'berakhir' ? byJenis.filter((x) => x.berakhir) : aktif;
    const summary = {
        aktif: semua.filter((x) => !x.berakhir).length,
        undangan: semua.filter((x) => x.diundang).length,
        sudah_apply: semua.filter((x) => x.sudah_apply).length,
        segera: semua.filter((x) => !x.berakhir && x.segera).length,
        berakhir: semua.filter((x) => x.berakhir).length,
    };
    return { ...listResponse(filtered.slice(offset, offset + limit), filtered.length, page, limit), summary };
}

/** Detail pengumuman satu paket (tanpa HPS) + keputusan Apply. */
async function buildDetail(knex: Knex, tenantId: string, row: Record<string, unknown>, vendorId: string | null, vs: VendorState) {
    const now = new Date();
    const paketId = String(row.paket_id);
    const ikut = await loadKeikutsertaan(knex, vendorId, [paketId]);
    const src = ikut.get(paketId);
    const diundang = src?.sumber === 'undangan';
    if (!rowVisibleUntukPenyedia(row, vs, diundang)) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    const sudahApply = src?.sumber === 'apply' || Boolean(src?.adaApply);
    const terdaftar = Boolean(src?.sumber);
    const state = applyStateOf(row, vs, terdaftar, now, src?.emailTerkirim === true);
    return {
        ...toPengumuman(row, state, sudahApply, now, { diundang, sumber: src?.sumber ?? null }),
        uraian: row.pengumuman_uraian || row.paket_deskripsi || null,
        revisi: row.pengumuman_revisi ?? 0,
        diterbitkan_pada: row.pengumuman_diterbitkan_pada ?? null,
        kontak: { nama: row.pengumuman_kontak_nama ?? null, email: row.pengumuman_kontak_email ?? null, telp: row.pengumuman_kontak_telp ?? null },
        persyaratan: await loadPersyaratan(knex, paketId),
        dokumen: await loadDokumenPublik(knex, paketId),
        instansi_id: tenantId,
    };
}

/** pengumuman.get — detail pengumuman satu paket. */
export async function pengumumanGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, false);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    const row = await loadPaketRow(knex, tenantId, needUuid(params.paket_id));
    const detail = await buildDetail(knex, tenantId, row, actor.vendorId, vs);
    await catatPengumumanDilihat(knex, { paketId: String(row.paket_id) });
    const { instansi_id: _t, ...out } = detail;
    return out;
}

/** apply.get — data wizard: pengumuman, persyaratan, dokumen profil penyedia, teks pakta. */
export async function applyGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vs = await loadVendorState(knex, tenantId, actor.vendorId);
    const row = await loadPaketRow(knex, tenantId, needUuid(params.paket_id));
    const detail = await buildDetail(knex, tenantId, row, actor.vendorId, vs);
    const vendorId = actor.vendorId as string;
    const profilRows = await loadProfilDokumenRows(knex, tenantId, vendorId);
    const hasReview = await knex.schema.hasColumn('vendor_dokumen', 'review_status');
    const today = new Date().toISOString().slice(0, 10);
    const persyaratan = await enrichPersyaratanProfilOptions(knex, tenantId, detail.persyaratan, profilRows, today, hasReview);
    const dokumen_profil = profilRows.map((d) => ({
        vendor_dokumen_id: d.vendor_dokumen_id,
        vendor_dokumen_jenis: d.vendor_dokumen_jenis,
        vendor_dokumen_kategori: d.vendor_dokumen_kategori,
        vendor_dokumen_nomor: d.vendor_dokumen_nomor,
        vendor_dokumen_berlaku_sampai: d.vendor_dokumen_berlaku_sampai,
        vendor_dokumen_url: d.vendor_dokumen_url,
    }));
    const { instansi_id: _t, persyaratan: _p, ...out } = detail;
    return { ...out, persyaratan, vendor_nama: vs.nama, dokumen_profil, pakta: { versi: PAKTA_VERSI, teks: PAKTA_TEKS } };
}

/** apply.dokumen_upload — unggah berkas persyaratan ke folder penyedia (belum terkait apply sampai dikirim). */
export async function applyDokumenUpload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const vs = await loadVendorState(knex, tenantId, vendorId);
    const row = await loadPaketRow(knex, tenantId, needUuid(params.paket_id));
    const state = applyStateOf(row, vs, await sudahTerdaftar(knex, String(row.paket_id), vendorId), new Date(), await emailUndanganTerkirim(knex, String(row.paket_id), vendorId));
    if (!state.boleh) {
        throw errValidate(state.alasan ?? PP_MSG.TIDAK_BOLEH_APPLY);
    }
    const info = validateVendorUpload('lampiran', params.file_name, params.file);
    const url = await saveVendorFile(vendorId, info.purpose, info.ext, params.file as Buffer);
    return { result: { ok: true, url, nama: String(params.file_name ?? '').trim() || null }, message: 'Berkas diunggah.' };
}

/** apply.pakta_pdf — generate PDF pakta integritas untuk dicetak dan ditandatangani basah. */
export async function applyPaktaPdf(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const vs = await loadVendorState(knex, tenantId, vendorId);
    const paketId = needUuid(params.paket_id);
    const row = await loadPaketRow(knex, tenantId, paketId);
    const state = applyStateOf(row, vs, await sudahTerdaftar(knex, paketId, vendorId), new Date(), await emailUndanganTerkirim(knex, paketId, vendorId));
    if (!state.boleh) {
        throw errValidate(state.alasan ?? PP_MSG.TIDAK_BOLEH_APPLY);
    }
    const now = new Date();
    const buffer = await buildPaktaIntegritasPdf({
        vendorNama: vs.nama ?? '',
        paketKode: String(row.paket_kode ?? ''),
        paketJudul: String(row.paket_judul ?? ''),
        pengumumanNomor: (row.pengumuman_nomor as string | null) ?? null,
        versi: PAKTA_VERSI,
        generatedAt: now,
    });
    const nama = `Pakta_Integritas_${String(row.paket_kode ?? paketId).replace(/[^\w.-]+/g, '_')}_${PAKTA_VERSI}.pdf`;
    const url = await saveVendorFile(vendorId, 'dokumen', 'pdf', buffer);
    return {
        result: { ok: true, url, nama, versi: PAKTA_VERSI, generated_at: now.toISOString() },
        message: 'PDF pakta integritas siap diunduh.',
    };
}

/** apply.pakta_basah_upload — unggah scan pakta yang sudah ditandatangani basah. */
export async function applyPaktaBasahUpload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const vs = await loadVendorState(knex, tenantId, vendorId);
    const paketId = needUuid(params.paket_id);
    const row = await loadPaketRow(knex, tenantId, paketId);
    const state = applyStateOf(row, vs, await sudahTerdaftar(knex, paketId, vendorId), new Date(), await emailUndanganTerkirim(knex, paketId, vendorId));
    if (!state.boleh) {
        throw errValidate(state.alasan ?? PP_MSG.TIDAK_BOLEH_APPLY);
    }
    const file = params.file as Buffer;
    if (Buffer.isBuffer(file) && file.length > VENDOR_FILE_MAX_BYTES) {
        throw errValidate(VENDOR_FILE_MSG.TOO_BIG);
    }
    const info = validatePaktaBasahUpload(params.file_name, file);
    const url = await saveVendorFile(vendorId, 'lampiran', info.ext, file);
    return { result: { ok: true, url, nama: String(params.file_name ?? '').trim() || null }, message: 'Pakta basah diunggah.' };
}

/** apply.submit — validasi ulang lalu simpan apply + persyaratan + keikutsertaan secara atomik. */
export async function applySubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTables(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const paketId = needUuid(params.paket_id);
    const draftUrl = String(params.pakta_draft_url ?? '').trim();
    const basahUrl = String(params.pakta_basah_url ?? '').trim();
    if (!draftUrl) {
        throw errValidate(PP_MSG.PAKTA_DRAFT);
    }
    if (!basahUrl) {
        throw errValidate(PP_MSG.PAKTA_WAJIB);
    }
    if (String(params.pakta_versi ?? '') !== PAKTA_VERSI) {
        throw errValidate(PP_MSG.PAKTA_VERSI);
    }
    if (!urlBerkasMilik(draftUrl, vendorId) || !urlBerkasMilik(basahUrl, vendorId)) {
        throw errValidate(PP_MSG.PAKTA_BASAH_INVALID);
    }
    const items = parseApplyItems(params.items);

    const applyId = randomUUID();
    const undanganId = randomUUID();
    let paketJudul = '';
    let picUser = ctx.userId;
    await knex.transaction(async (trx) => {
        const vs = await loadVendorState(trx, tenantId, vendorId);
        const row = await loadPaketRow(trx, tenantId, paketId);
        const state = applyStateOf(row, vs, await sudahTerdaftar(trx, paketId, vendorId), new Date(), await emailUndanganTerkirim(trx, paketId, vendorId));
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
        const profilRows = await loadProfilDokumenRows(trx, tenantId, vendorId);
        const hasReviewCol = await trx.schema.hasColumn('vendor_dokumen', 'review_status');
        const todayApply = new Date().toISOString().slice(0, 10);
        // Siapkan baris dokumen (berkas wajib milik penyedia; dokumen profil harus ada).
        const dokRows: Record<string, unknown>[] = [];
        for (const it of pakai) {
            const p = pers.find((x) => x.paket_persyaratan_id === it.paket_persyaratan_id) as Persyaratan;
            const base = { paket_apply_dokumen_id: randomUUID(), paket_apply_id: applyId, paket_persyaratan_id: p.paket_persyaratan_id, persyaratan_nama: p.nama, dokumen_jenis: it.jenis, created_by: ctx.userId };
            if (it.jenis === 'upload') {
                if (!urlBerkasMilik(it.url, vendorId)) {
                    throw errValidate(PP_MSG.BERKAS_INVALID);
                }
                dokRows.push({ ...base, dokumen_nama: it.nama, dokumen_url: it.url });
            } else if (it.jenis === 'profil') {
                const allowed = await allowedProfilIdsForPersyaratan(trx, tenantId, p, profilRows, todayApply, hasReviewCol);
                if (!it.vendor_dokumen_id || !allowed.has(it.vendor_dokumen_id)) {
                    throw errValidate(PP_MSG.DOKUMEN_BELUM_DAPAT);
                }
                const cols = ['vendor_dokumen_id', 'vendor_dokumen_jenis', 'vendor_dokumen_nomor', 'vendor_dokumen_berlaku_sampai', 'vendor_dokumen_url'];
                if (await trx.schema.hasColumn('vendor_dokumen', 'review_status')) cols.push('review_status');
                const vd = (await trx('vendor_dokumen')
                    .where({ vendor_dokumen_id: it.vendor_dokumen_id, vendor_id: vendorId })
                    .first(...cols)) as Record<string, unknown> | undefined;
                if (!vd) {
                    throw errValidate(PP_MSG.DOKUMEN_PROFIL);
                }
                const status = String(vd.review_status ?? '');
                if (status === 'rejected' || status === 'revision_required') {
                    throw errValidate(PP_MSG.DOKUMEN_BELUM_DAPAT);
                }
                dokRows.push({ ...base, dokumen_nama: vd.vendor_dokumen_jenis, dokumen_url: vd.vendor_dokumen_url ?? null, vendor_dokumen_id: vd.vendor_dokumen_id, dokumen_nomor: vd.vendor_dokumen_nomor ?? null, dokumen_berlaku_sampai: vd.vendor_dokumen_berlaku_sampai ?? null });
            } else if (it.pernyataan) {
                dokRows.push({ ...base, dokumen_nama: 'Pernyataan penyedia' });
            }
        }
        const pic = (await trx('paket').where({ paket_id: paketId }).first('paket_pic_user_id')) as { paket_pic_user_id?: string } | undefined;
        picUser = String(pic?.paket_pic_user_id ?? ctx.userId);
        const now = trx.fn.now();
        const hasPaktaUrls = await trx.schema.hasColumn('paket_apply', 'paket_apply_pakta_url');
        const applyRow: Record<string, unknown> = {
            paket_apply_id: applyId,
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
        };
        if (hasPaktaUrls) {
            applyRow.paket_apply_pakta_draft_url = draftUrl;
            applyRow.paket_apply_pakta_url = basahUrl;
        }
        try {
            await trx('tender_undangan').insert({
                tender_undangan_id: undanganId,
                instansi_id: tenantId,
                paket_id: paketId,
                vendor_id: vendorId,
                tender_undangan_sumber: 'apply',
                tender_undangan_diundang_pada: now,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
            await trx('paket_apply').insert(applyRow);
        } catch (err) {
            if ((err as { code?: string })?.code === '23505') {
                throw errValidate(PP_MSG.SUDAH_APPLY);
            }
            throw err;
        }
        if (dokRows.length > 0) {
            await trx('paket_apply_dokumen').insert(dokRows);
        }
        await writeAudit(trx, { tenantId, entity: 'paket_apply', id: applyId, action: 'apply', before: null, after: { paket_id: paketId, vendor_id: vendorId, jumlah_persyaratan: dokRows.length, pakta_versi: PAKTA_VERSI, pakta_basah: basahUrl }, userId: ctx.userId });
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
        .where({ 'tu.instansi_id': tenantId, 'tu.vendor_id': vendorId })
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
    const tenantId = await instansiOf(knex, ctx, params);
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
    const tenantId = await instansiOf(knex, ctx, params);
    const actor = await resolveActor(knex, ctx, params, true);
    const vendorId = actor.vendorId as string;
    const paketId = needUuid(params.paket_id);
    const base = (await sayaQuery(knex, tenantId, vendorId).where('p.paket_id', paketId).first()) as Record<string, unknown> | undefined;
    if (!base) {
        throw errValidate(PP_MSG.NOT_FOUND);
    }
    const applyCols = ['paket_apply_pakta_versi', 'paket_apply_pakta_pada', 'paket_apply_status'];
    if (await knex.schema.hasColumn('paket_apply', 'paket_apply_pakta_draft_url')) {
        applyCols.push('paket_apply_pakta_draft_url', 'paket_apply_pakta_url');
    }
    const apply = base.paket_apply_id
        ? ((await knex('paket_apply').where({ paket_apply_id: base.paket_apply_id }).first(...applyCols)) as Record<string, unknown>)
        : null;
    const dokumen = base.paket_apply_id
        ? await knex('paket_apply_dokumen').where({ paket_apply_id: base.paket_apply_id }).orderBy('created_at', 'asc').select('persyaratan_nama', 'dokumen_jenis', 'dokumen_nama', 'dokumen_url', 'dokumen_nomor', 'dokumen_berlaku_sampai')
        : [];
    const tahapan = await knex('paket_tahap as x')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'x.tahap_id')
        .where({ 'x.paket_id': paketId })
        .orderBy('x.paket_tahap_urutan', 'asc')
        .select('t.tahap_nama', 'x.paket_tahap_status');
    return { ...withStatus(base, vendorId), apply, dokumen, tahapan };
}
