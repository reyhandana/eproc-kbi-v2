import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import {
    assertPaketCancellable,
    assertPaketEditable,
    paketStatusesAtLeast,
    PAKET_STATUS_NOMOR_KATALOG_MIN,
    assertPaketRetenderable,
    assertSameMetode,
    buildPaketTahapRows,
    formatPaketKode,
    mergePersyaratan,
    mergeTextLists,
    mergeTim,
    PAKET_PR_MSG,
    resolvePaketJudul,
    resolvePaketSort,
} from './eprocPaketHelpers.js';
import { resolveMetodeIdByKode } from './eprocPaketScope.js';
import { alokasiStatus, assertTransition } from './eprocProcReqHelpers.js';
import { computeItemSubtotal, parseOptionalDate, parseOptionalUuid, requireText, requireUuid, roundMoney2 } from './eprocRequestHelpers.js';
import { requestJenisKontrakPicklist, requestJenisPengadaanPicklist, requestMetodePicklist, requestOrganisasiPicklist, requestVendorPicklist } from './eprocRequestService.js';
import { getStrukturUserContext, STR_TABLE } from './eprocStruktur.js';
import {
    resolveActorInstansiId,
    resolveRequestWorkContext,
    stampPaketWorkContext,
    type RequestWorkContext,
} from './eprocRequestWorkContext.js';
import { vendorKbliPicklist } from './eprocVendorService.js';
import { procReqPersyaratanDefault, procReqTahapDefault, procReqUserPicklist } from './eprocProcReqService.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Params = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(PAKET_PR_MSG.TENANT);
    }
}

/** Scope actor: instansi header paket + tenant MD. */
async function scopeOf(
    knex: Knex,
    ctx: Ctx,
    params: Params = {},
): Promise<{ work: RequestWorkContext; tenantId: string; instansiId: string }> {
    const work = await resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
    return { work, tenantId: work.config_tenant_id, instansiId: work.instansi_id };
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(PAKET_PR_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Teks opsional: kosong → null. */
function optText(value: unknown): string | null {
    const t = String(value ?? '').trim();
    return t === '' ? null : t;
}

/** Angka opsional ≥ 0; kosong → null; tidak valid → error. */
function optNumber(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) throw errValidate(PAKET_PR_MSG.CHECK_FAILED);
    return n;
}

/** Tulis jejak audit entitas paket. */
async function audit(knex: Knex, ctx: Ctx, tenantId: string, id: string, action: string, before?: unknown, after?: unknown): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) return;
    await writeAudit(knex, { tenantId, entity: 'paket', id, action, before: before ?? null, after: after ?? null, userId: ctx.userId });
}

/** Catat riwayat status paket. */
async function writePaketHistory(trx: Knex, tenantId: string, paketId: string, dari: string | null, ke: string, userId: string, catatan?: string | null): Promise<void> {
    await trx('paket_status_history').insert({ paket_id: paketId, status_dari: dari, status_ke: ke, user_id: userId, catatan: catatan ?? null });
}

/** Catat riwayat status ProcReq (transisi lewat matriks terpusat). */
async function moveProcReq(trx: Knex, tenantId: string, procReqId: string, dari: string, ke: string, userId: string, catatan: string): Promise<void> {
    assertTransition(dari, ke);
    await trx('proc_req').where({ proc_req_id: procReqId, instansi_id: tenantId }).update({ proc_req_status: ke, updated_by: userId, updated_at: trx.fn.now() });
    await trx('proc_req_status_history').insert({ instansi_id: tenantId, proc_req_id: procReqId, status_dari: dari, status_ke: ke, user_id: userId, catatan });
}

/** Kode paket berikutnya PKT-{tahun}-{urut}: angka akhir tertinggi + 1 (dikunci per instansi+tahun). */
async function nextPaketKode(trx: Knex, instansiId: string, tahun: number): Promise<string> {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`paket_kode:${instansiId}:${tahun}`]);
    const res = (await trx.raw(
        `SELECT COALESCE(MAX(CAST(substring(paket_kode FROM '[0-9]+$') AS integer)), 0) AS maks
           FROM paket
          WHERE instansi_id = ? AND paket_kode LIKE ? AND paket_kode ~ '[0-9]+$'`,
        [instansiId, `PKT-${tahun}-%`],
    )) as { rows: { maks: number | string }[] };
    return formatPaketKode(tahun, Number(res.rows[0]?.maks ?? 0) + 1);
}

/** Apakah paket sudah punya kontrak (dibatasi tabel kontrak bila ada). */
async function paketAdaKontrak(knex: Knex, tenantId: string, paketId: string): Promise<boolean> {
    if (!(await knex.schema.hasTable('contract'))) return false;
    const row = await knex('contract').where({ instansi_id: tenantId, paket_id: paketId }).first('paket_id');
    return Boolean(row);
}

/** Header paket instansi atau 422. */
async function fetchPaket(knex: Knex, instansiId: string, id: string): Promise<Record<string, unknown>> {
    const row = await knex('paket').where({ paket_id: id, instansi_id: instansiId }).first();
    if (!row) throw errValidate(PAKET_PR_MSG.NOT_FOUND);
    return row as Record<string, unknown>;
}

/** Notifikasi non-kritis; gagal diam. */
async function notifySafe(knex: Knex, userId: string, judul: string, pesan: string, paketId: string): Promise<void> {
    if (!userId) return;
    try {
        if (!(await knex.schema.hasTable('fw_notifikasi'))) return;
        await eprocNotify(knex, { user_id: userId, jenis: 'info', judul, pesan, module_id: 'paket', entity_type: 'paket', entity_id: paketId });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

// ============================================================
// PICKLIST
// ============================================================

/**
 * @deprecated Pembentukan dari ProcReq terpisah dihapus (tabel proc_req* / paket_proc_req sudah di-drop).
 * Selalu mengembalikan array kosong.
 */
export async function paketProcReqPicklist(_knex: Knex, _ctx: Ctx, _params: Params) {
    return [];
}

/** Profil evaluasi aktif/draft tenant. */
export async function paketEvaluasiPicklist(knex: Knex, ctx: Ctx, params: Params = {}) {
    const { tenantId } = await scopeOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.evaluasiMetode))) return [];
    return knex(MD_TABLE.evaluasiMetode)
        .where({ instansi_id: tenantId })
        .whereIn('evaluasi_metode_status', ['aktif', 'draft'])
        .select('evaluasi_metode_id', 'evaluasi_metode_nama', 'evaluasi_metode_status')
        .orderBy('evaluasi_metode_nama', 'asc')
        .limit(200);
}

/** Picklist reuse dari service request/vendor/ProcReq. */
export const paketMetodePicklist = requestMetodePicklist;
export const paketJenisPengadaanPicklist = requestJenisPengadaanPicklist;
export const paketJenisKontrakPicklist = requestJenisKontrakPicklist;
export const paketVendorPicklist = requestVendorPicklist;
export const paketOrganisasiPicklist = requestOrganisasiPicklist;
export const paketKbliPicklist = vendorKbliPicklist;
export const paketUserPicklist = procReqUserPicklist;
export const paketTahapDefault = procReqTahapDefault;
export const paketPersyaratanDefault = procReqPersyaratanDefault;

// ============================================================
// BENTUK PAKET DARI PROCUREMENT REQUEST
// ============================================================

/** Anak-anak ProcReq yang disalin ke paket (dibaca sekali per ProcReq). */
type ProcReqBundle = {
    header: Record<string, unknown>;
    items: Record<string, unknown>[];
    tahap: Record<string, unknown>[];
    persyaratan: Record<string, unknown>[];
    dokumen: Record<string, unknown>[];
    tim: Record<string, unknown>[];
    vendors: Record<string, unknown>[];
};

/** Muat header + anak satu ProcReq (dikunci FOR UPDATE di header). */
async function loadProcReqBundle(trx: Knex, tenantId: string, id: string): Promise<ProcReqBundle> {
    const res = (await trx.raw('SELECT * FROM proc_req WHERE instansi_id = ? AND proc_req_id = ? FOR UPDATE', [tenantId, id])) as { rows: Record<string, unknown>[] };
    const header = res.rows[0];
    if (!header) throw errValidate(PAKET_PR_MSG.PROC_REQ_NOT_FOUND);
    return {
        header,
        items: await trx('proc_req_item').where({ proc_req_id: id }).orderBy('urutan', 'asc'),
        tahap: await trx('proc_req_tahap').where({ proc_req_id: id }).orderBy('urutan', 'asc'),
        persyaratan: await trx('proc_req_persyaratan').where({ proc_req_id: id }).orderBy('urutan', 'asc'),
        dokumen: await trx('proc_req_dokumen').where({ proc_req_id: id }).orderBy('created_at', 'asc'),
        tim: await trx('proc_req_tim').where({ proc_req_id: id }),
        vendors: await trx('proc_req_vendor').where({ proc_req_id: id }),
    };
}

/** Tulis semua anak paket dari kumpulan ProcReq (dipakai bentuk paket dan tender ulang). */
async function writePaketChildren(
    trx: Knex,
    ctx: Ctx,
    tenantId: string,
    paketId: string,
    bundles: ProcReqBundle[],
    metodeId: string,
): Promise<void> {
    // Item snapshot (urutan berlanjut antar ProcReq).
    let urut = 0;
    for (const b of bundles) {
        for (const it of b.items) {
            urut += 1;
            await trx('paket_item').insert({
                paket_id: paketId,
                proc_req_item_id: it.proc_req_item_id,
                nama: it.nama,
                spesifikasi: it.spesifikasi ?? null,
                qty: it.qty,
                satuan: it.satuan ?? null,
                harga_satuan: it.harga_satuan,
                subtotal: it.subtotal,
                urutan: urut,
                created_by: ctx.userId,
            });
        }
    }

    // Tahap: dari ProcReq pertama yang punya jadwal; kosong → default metode.
    const firstWithTahap = bundles.find((b) => b.tahap.length > 0);
    const mtCols = ['tahap_id', 'metode_tahap_urutan', 'metode_tahap_wajib'];
    const defaults = (await trx(MD_TABLE.metodeTahap)
        .where({ instansi_id: tenantId, metode_id: metodeId, metode_tahap_default: true })
        .orderBy('metode_tahap_urutan', 'asc')
        .select(mtCols)) as { tahap_id: string; metode_tahap_urutan: number; metode_tahap_wajib: boolean }[];
    const tahapRows = buildPaketTahapRows(
        (firstWithTahap?.tahap ?? []).map((t) => ({
            tahap_id: String(t.tahap_id),
            urutan: Number(t.urutan),
            mulai: t.mulai as string | Date | null,
            selesai: t.selesai as string | Date | null,
            keterangan: (t.keterangan as string | null) ?? null,
            wajib: Boolean(t.wajib),
        })),
        defaults.map((d) => ({ tahap_id: String(d.tahap_id), urutan: Number(d.metode_tahap_urutan), wajib: Boolean(d.metode_tahap_wajib) })),
    );
    for (const t of tahapRows) {
        await trx('paket_tahap').insert({
            paket_tahap_id: randomUUID(),
            paket_id: paketId,
            tahap_id: t.tahap_id,
            paket_tahap_urutan: t.urutan,
            paket_tahap_status: 'pending',
            paket_tahap_mulai: t.mulai,
            paket_tahap_selesai: t.selesai,
            paket_tahap_keterangan: t.keterangan,
            paket_tahap_wajib: t.wajib,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        });
    }

    // Persyaratan, tim, vendor (gabungan), dokumen (semua).
    const syarat = mergePersyaratan(
        bundles.map((b) => b.persyaratan.map((s) => ({ nama: String(s.nama), wajib: Boolean(s.wajib), dipilih: s.dipilih !== false, keterangan: (s.keterangan as string | null) ?? null }))),
    );
    let n = 0;
    for (const s of syarat) {
        n += 1;
        await trx('paket_persyaratan').insert({ paket_id: paketId, nama: s.nama, wajib: s.wajib, dipilih: s.dipilih, keterangan: s.keterangan, urutan: n, created_by: ctx.userId });
    }
    for (const t of mergeTim(bundles.map((b) => b.tim.map((x) => ({ user_id: String(x.user_id), peran: String(x.peran) }))))) {
        await trx('paket_tim').insert({ paket_id: paketId, user_id: t.user_id, peran: t.peran, created_by: ctx.userId });
    }
    const vendorIds = [...new Set(bundles.flatMap((b) => b.vendors.map((v) => String(v.vendor_id))))];
    for (const vid of vendorIds) {
        await trx('paket_vendor').insert({ paket_id: paketId, vendor_id: vid, created_by: ctx.userId });
    }
    for (const b of bundles) {
        for (const d of b.dokumen) {
            await trx('paket_dokumen').insert({
                paket_id: paketId,
                paket_dokumen_jenis: 'lainnya',
                paket_dokumen_label: d.jenis,
                paket_dokumen_nomor: d.nomor ?? null,
                paket_dokumen_nama: d.nama ?? d.jenis,
                paket_dokumen_tanggal: d.tanggal ?? null,
                paket_dokumen_url: d.url ?? null,
                paket_dokumen_publik: Boolean(d.publik),
                paket_dokumen_rahasia: false,
                created_by: ctx.userId,
                updated_by: ctx.userId,
            });
        }
    }
}

/**
 * @deprecated Pembentukan paket dari PR memakai modul `procurement-paket-edit` (tabel `paket` langsung).
 * Jalur "ProcReq disetujui → paket baru" dihapus setelah merge entitas.
 */
export async function paketInsertFromProcReq(_knex: Knex, _ctx: Ctx, _params: Params) {
    throw errValidate(
        'Bentuk atau ubah data pengadaan hanya tersedia di modul Paket Pengadaan (procurement-request).',
    );
}

/** @internal Legacy body — tidak dipanggil; disimpan sementara sampai paket-edit diarahkan ulang. */
async function _paketInsertFromProcReqLegacy(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    await assertTable(knex, 'paket_proc_req');
    await assertTable(knex, 'proc_req');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const ids = [...new Set((Array.isArray(params.proc_req_ids) ? params.proc_req_ids : []).map((v) => requireUuid(v, PAKET_PR_MSG.PROC_REQ_REQUIRED)))];
    if (ids.length === 0) throw errValidate(PAKET_PR_MSG.PROC_REQ_REQUIRED);

    const paketId = randomUUID();
    let kode = '';
    await knex.transaction(async (trx) => {
        const bundles: ProcReqBundle[] = [];
        for (const id of ids) {
            const b = await loadProcReqBundle(trx, tenantId, id);
            if (String(b.header.proc_req_status) !== 'disetujui') throw errValidate(PAKET_PR_MSG.PROC_REQ_STATUS);
            const dipakai = await trx('paket_proc_req').where({ proc_req_id: id, aktif: true }).first('paket_id');
            if (dipakai) throw errValidate(PAKET_PR_MSG.PROC_REQ_DIPAKAI);
            bundles.push(b);
        }
        const metodeId = assertSameMetode(bundles.map((b) => b.header.metode_id as string | null));
        const metode = (await trx(MD_TABLE.metode).where({ metode_id: metodeId, instansi_id: tenantId }).first()) as Record<string, unknown> | undefined;
        if (!metode) throw errValidate(PAKET_PR_MSG.METODE_REQUIRED);

        // Profil evaluasi: metode → jenis pengadaan → payload.
        const jenisId = parseOptionalUuid(params.jenis_pengadaan_id) ?? (bundles[0].header.jenis_pengadaan_id as string | null);
        const jenis = jenisId && (await trx.schema.hasTable(MD_TABLE.jenisPengadaan))
            ? ((await trx(MD_TABLE.jenisPengadaan).where({ jenis_pengadaan_id: jenisId }).first()) as Record<string, unknown> | undefined)
            : undefined;
        const evaluasiId =
            optText(metode.evaluasi_metode_id) ?? optText(jenis?.evaluasi_metode_id) ?? parseOptionalUuid(params.evaluasi_metode_id);

        const first = bundles[0].header;
        const tahun = Number(first.tahun_anggaran) > 0 ? Number(first.tahun_anggaran) : new Date().getFullYear();
        kode = await nextPaketKode(trx, instansiId, tahun);
        const hps = roundMoney2(bundles.reduce((a, b) => a + Number(b.header.hps ?? 0), 0));
        const pagu = bundles.every((b) => b.header.pagu != null) ? roundMoney2(bundles.reduce((a, b) => a + Number(b.header.pagu), 0)) : null;
        const kbli = mergeTextLists(bundles.map((b) => b.header.kbli as string[] | null));
        const now = trx.fn.now();

        const header: Record<string, unknown> = {
            paket_id: paketId,
            paket_kode: kode,
            metode_id: metodeId,
            evaluasi_metode_id: evaluasiId,
            paket_pic_user_id: optText(params.paket_pic_user_id),
            paket_judul: resolvePaketJudul(params.paket_judul, first.proc_req_judul),
            paket_deskripsi: optText(params.paket_deskripsi) ?? (first.proc_req_deskripsi as string | null) ?? null,
            paket_hps: hps,
            paket_pagu: pagu,
            paket_tkdn: first.tkdn ?? null,
            paket_status: 'draft',
            organisasi_id: first.organisasi_id ?? null,
            unit_id: first.unit_id ?? null,
            tahun_anggaran: tahun,
            jenis_pengadaan_id: jenisId,
            kategori: first.kategori ?? null,
            jenis_kontrak: first.jenis_kontrak ?? null,
            lokasi: first.lokasi ?? null,
            sumber_anggaran: first.sumber_anggaran ?? null,
            kode_anggaran: first.kode_anggaran ?? null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        };
        stampPaketWorkContext(header, work);
        await trx('paket').insert(header);
        await trx('paket_detail').insert({
            paket_id: paketId,
            paket_tanggal_mulai: (first.tgl_mulai as string | null) ?? null,
            paket_tanggal_selesai: (first.tgl_selesai as string | null) ?? null,
            paket_kbli: kbli,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        for (const b of bundles) {
            await trx('paket_proc_req').insert({ paket_id: paketId, proc_req_id: b.header.proc_req_id, aktif: true, created_by: ctx.userId });
            await moveProcReq(trx, tenantId, String(b.header.proc_req_id), 'disetujui', 'menjadi_paket', ctx.userId, `Menjadi paket ${kode}`);
        }
        await writePaketChildren(trx, ctx, tenantId, paketId, bundles, metodeId);
        await writePaketHistory(trx, tenantId, paketId, null, 'draft', ctx.userId, `Dibentuk dari ${ids.length} Procurement Request`);
    });

    await audit(knex, ctx, instansiId, paketId, 'insert', null, { paket_id: paketId, paket_kode: kode, proc_req_ids: ids });
    return { result: { ok: true, paket_id: paketId, paket_kode: kode }, message: 'Paket berhasil dibentuk.' };
}

// ============================================================
// UBAH / BATAL / TENDER ULANG
// ============================================================

/** Ubah paket draft: header, harga item, jadwal tahap (per id), persyaratan, dokumen, tim, vendor. Metode tetap terkunci. */
export async function paketUpdateDraft(_knex: Knex, _ctx: Ctx, _params: Params) {
    throw errValidate(
        'Ubah data pengadaan hanya tersedia di modul Paket Pengadaan (procurement-request), bukan di katalog tender.',
    );
}

/** @internal Legacy update draft — tidak dipanggil setelah edit dipusatkan ke procurement-paket-edit. */
export async function _paketUpdateDraftLegacy(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket_item');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const before = await fetchPaket(knex, instansiId, paketId);
    assertPaketEditable(before.paket_status);
    const judul = requireText(params.paket_judul, PAKET_PR_MSG.JUDUL_REQUIRED);

    const vendorIds = [...new Set((Array.isArray(params.vendor_ids) ? params.vendor_ids : []).map((v) => requireUuid(v)))];
    if (vendorIds.length > 0) {
        const aktif = await knex('vendor').where({ instansi_id: tenantId, vendor_status: 'active' }).whereIn('vendor_id', vendorIds).count({ c: '*' }).first();
        if (countNum(aktif as Record<string, unknown> | undefined) !== vendorIds.length) throw errValidate(PAKET_PR_MSG.VENDOR_TIDAK_AKTIF);
    }
    const itemsIn = (Array.isArray(params.items) ? params.items : []) as Record<string, unknown>[];
    const tahapIn = (Array.isArray(params.tahap) ? params.tahap : []) as Record<string, unknown>[];
    const syaratIn = (Array.isArray(params.persyaratan) ? params.persyaratan : []) as Record<string, unknown>[];
    const dokIn = (Array.isArray(params.dokumen) ? params.dokumen : []) as Record<string, unknown>[];
    const timIn = (Array.isArray(params.tim) ? params.tim : []) as Record<string, unknown>[];

    const patch: Record<string, unknown> = {
        paket_judul: judul,
        paket_deskripsi: optText(params.paket_deskripsi),
        paket_pic_user_id: optText(params.paket_pic_user_id),
        jenis_pengadaan_id: parseOptionalUuid(params.jenis_pengadaan_id),
        kategori: optText(params.kategori),
        jenis_kontrak: optText(params.jenis_kontrak),
        lokasi: optText(params.lokasi),
        sumber_anggaran: optText(params.sumber_anggaran),
        kode_anggaran: optText(params.kode_anggaran),
        paket_pagu: optNumber(params.paket_pagu),
        paket_tkdn: optNumber(params.paket_tkdn),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id) ?? before.evaluasi_metode_id,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    await knex.transaction(async (trx) => {
        // Harga/spesifikasi item (per id); HPS dihitung ulang dari subtotal.
        for (const it of itemsIn) {
            const id = optText(it.paket_item_id);
            if (!id) continue;
            const row = (await trx('paket_item').where({ paket_item_id: id, paket_id: paketId }).first()) as Record<string, unknown> | undefined;
            if (!row) continue;
            const harga = optNumber(it.harga_satuan) ?? Number(row.harga_satuan);
            await trx('paket_item').where({ paket_item_id: id }).update({
                spesifikasi: optText(it.spesifikasi),
                harga_satuan: harga,
                subtotal: computeItemSubtotal(row.qty, harga),
            });
        }
        const sum = (await trx('paket_item').where({ paket_id: paketId }).sum({ s: 'subtotal' }).first()) as Record<string, unknown> | undefined;
        patch.paket_hps = roundMoney2(Number(sum?.s ?? 0));
        await trx('paket').where({ paket_id: paketId, instansi_id: instansiId }).update(patch);

        await trx('paket_detail').where({ paket_id: paketId }).update({
            paket_tanggal_mulai: parseOptionalDate(params.tgl_mulai),
            paket_tanggal_selesai: parseOptionalDate(params.tgl_selesai),
            paket_kbli: mergeTextLists([Array.isArray(params.kbli) ? (params.kbli as string[]) : null]),
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        // Jadwal tahap: tanggal/keterangan per id (daftar tahap tidak berubah).
        for (const t of tahapIn) {
            const id = optText(t.paket_tahap_id);
            if (!id) continue;
            await trx('paket_tahap').where({ paket_tahap_id: id, paket_id: paketId }).update({
                paket_tahap_mulai: optText(t.mulai),
                paket_tahap_selesai: optText(t.selesai),
                paket_tahap_keterangan: optText(t.keterangan),
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
        }
        for (const table of ['paket_persyaratan', 'paket_dokumen', 'paket_tim', 'paket_vendor']) {
            // Dokumen resmi (jenis baku) dikelola lewat aksi dokumen; hanya baris 'lainnya' diganti dari form.
            if (table === 'paket_dokumen') await trx(table).where({ paket_id: paketId, paket_dokumen_jenis: 'lainnya' }).del();
            else await trx(table).where({ paket_id: paketId }).del();
        }
        let n = 0;
        for (const s of syaratIn) {
            const nama = optText(s.nama);
            if (!nama) continue;
            n += 1;
            await trx('paket_persyaratan').insert({ paket_id: paketId, nama, wajib: s.wajib === true, dipilih: s.dipilih !== false, keterangan: optText(s.keterangan), urutan: n, created_by: ctx.userId });
        }
        for (const d of dokIn) {
            const jenis = optText(d.jenis);
            if (!jenis) continue;
            await trx('paket_dokumen').insert({
                paket_id: paketId,
                paket_dokumen_jenis: 'lainnya',
                paket_dokumen_label: jenis,
                paket_dokumen_nomor: optText(d.nomor),
                paket_dokumen_nama: optText(d.nama) ?? jenis,
                paket_dokumen_tanggal: parseOptionalDate(d.tanggal),
                paket_dokumen_url: optText(d.url),
                paket_dokumen_publik: d.publik === true,
                paket_dokumen_rahasia: false,
                created_by: ctx.userId,
                updated_by: ctx.userId,
            });
        }
        for (const t of mergeTim([timIn.map((x) => ({ user_id: String(x.user_id ?? ''), peran: String(x.peran ?? '') }))])) {
            await trx('paket_tim').insert({ paket_id: paketId, user_id: t.user_id, peran: t.peran, created_by: ctx.userId });
        }
        for (const vid of vendorIds) {
            await trx('paket_vendor').insert({ paket_id: paketId, vendor_id: vid, created_by: ctx.userId });
        }
    });

    await audit(knex, ctx, instansiId, paketId, 'update', before, patch);
    return { result: { ok: true, paket_id: paketId }, message: 'Paket diperbarui.' };
}

/**
 * Legacy: lepas tautan paket_proc_req bila masih ada.
 * Setelah merge, alokasi PR di paket_item_source; tidak ada status menjadi_paket.
 */
async function releaseProcReqs(trx: Knex, _tenantId: string, paketId: string, _userId: string, _catatan: string): Promise<string[]> {
    if (!(await trx.schema.hasTable('paket_proc_req'))) {
        return [];
    }
    const links = (await trx('paket_proc_req').where({ paket_id: paketId, aktif: true }).select('proc_req_id')) as { proc_req_id: string }[];
    await trx('paket_proc_req').where({ paket_id: paketId, aktif: true }).update({ aktif: false });
    return links.map((l) => String(l.proc_req_id));
}

/** Batalkan paket (alasan wajib, sebelum kontrak): status dibatalkan, ProcReq dilepas, penyedia diundang diberi tahu. */
export async function paketCancel(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const alasan = requireText(params.alasan, PAKET_PR_MSG.ALASAN_BATAL);
    const before = await fetchPaket(knex, instansiId, paketId);
    assertPaketCancellable(before.paket_status, await paketAdaKontrak(knex, tenantId, paketId));

    await knex.transaction(async (trx) => {
        await trx('paket').where({ paket_id: paketId, instansi_id: instansiId }).update({
            paket_status: 'dibatalkan',
            paket_alasan_batal: alasan,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        await releaseProcReqs(trx, tenantId, paketId, ctx.userId, `Paket ${String(before.paket_kode ?? '')} dibatalkan`);
        await writePaketHistory(trx, tenantId, paketId, String(before.paket_status), 'dibatalkan', ctx.userId, alasan);
    });
    await audit(knex, ctx, instansiId, paketId, 'cancel', before, { paket_status: 'dibatalkan', alasan });

    // Penyedia diundang diberi tahu lewat PIC-nya (gagal diam).
    const pics = (await knex('paket_vendor as pv')
        .join('vendor_user as vu', 'vu.vendor_id', 'pv.vendor_id')
        .where('pv.paket_id', paketId)
        .select('vu.user_id')) as { user_id: string }[];
    for (const p of pics) {
        await notifySafe(knex, String(p.user_id), 'Pengadaan dibatalkan', `Paket "${String(before.paket_judul)}" dibatalkan. Alasan: ${alasan}`, paketId);
    }
    return { result: { ok: true, paket_id: paketId, paket_status: 'dibatalkan' }, message: 'Paket dibatalkan.' };
}

/** Tender ulang: salin paket menjadi draft baru (tanpa junction proc_req usang). */
export async function paketRetender(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const oldId = requireUuid(params.paket_id);
    const alasan = optText(params.alasan);
    const before = await fetchPaket(knex, instansiId, oldId);
    assertPaketRetenderable(before.paket_status, await paketAdaKontrak(knex, tenantId, oldId));

    const newId = randomUUID();
    let kode = '';
    await knex.transaction(async (trx) => {
        const tahun = Number(before.tahun_anggaran) > 0 ? Number(before.tahun_anggaran) : new Date().getFullYear();
        kode = await nextPaketKode(trx, instansiId, tahun);
        const now = trx.fn.now();
        const detail = (await trx('paket_detail').where({ paket_id: oldId }).first()) as Record<string, unknown> | undefined;

        const { paket_id: _omitId, created_at: _c, updated_at: _u, instansi_id: _t, ...headerRest } = before as Record<string, unknown>;
        await trx('paket').insert({
            ...headerRest,
            paket_id: newId,
            paket_kode: kode,
            paket_status: 'draft',
            paket_parent_id: oldId,
            paket_tender_ke: Number(before.paket_tender_ke ?? 1) + 1,
            paket_alasan_batal: null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
        await trx('paket_detail').insert({
            paket_id: newId,
            paket_kbli: detail?.paket_kbli ?? null,
            paket_tanggal_mulai: null,
            paket_tanggal_selesai: null,
            paket_tanggal_publish: null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });

        // Salin anak dari paket lama (item + sumber, tahap, syarat, dokumen, tim, vendor).
        await copyPaketChildren(trx, ctx, tenantId, oldId, newId);

        await trx('paket').where({ paket_id: oldId, instansi_id: instansiId }).update({
            paket_status: 'tender_ulang',
            paket_alasan_batal: alasan,
            updated_by: ctx.userId,
            updated_at: now,
        });
        await writePaketHistory(trx, tenantId, oldId, String(before.paket_status), 'tender_ulang', ctx.userId, alasan);
        await writePaketHistory(trx, tenantId, newId, null, 'draft', ctx.userId, `Tender ulang dari ${String(before.paket_kode ?? '')}`);
    });
    await audit(knex, ctx, instansiId, oldId, 'retender', before, { paket_status: 'tender_ulang', paket_baru: newId });
    return { result: { ok: true, paket_id: newId, paket_kode: kode, paket_lama_id: oldId }, message: 'Paket baru untuk tender ulang dibuat.' };
}

/** Salin baris anak paket (item+source, tahap, persyaratan, dokumen, tim, vendor) ke paket baru. */
async function copyPaketChildren(
    trx: Knex,
    ctx: Ctx,
    tenantId: string,
    fromPaketId: string,
    toPaketId: string,
): Promise<void> {
    const items = (await trx('paket_item').where({ paket_id: fromPaketId }).orderBy('urutan', 'asc')) as Record<string, unknown>[];
    for (const it of items) {
        const oldItemId = String(it.paket_item_id);
        const newItemId = randomUUID();
        const { paket_item_id: _i, created_at: _c, updated_at: _u, instansi_id: _t, ...rest } = it;
        await trx('paket_item').insert({
            ...rest,
            paket_item_id: newItemId,
            paket_id: toPaketId,
            created_by: ctx.userId,
        });
        if (await trx.schema.hasTable('paket_item_source')) {
            const sources = (await trx('paket_item_source').where({ paket_item_id: oldItemId })) as Record<string, unknown>[];
            for (const s of sources) {
                const { paket_item_source_id: _sid, created_at: _sc, instansi_id: _st, ...sRest } = s;
                await trx('paket_item_source').insert({
                    ...sRest,
                    paket_item_source_id: randomUUID(),
                    paket_item_id: newItemId,
                    created_by: ctx.userId,
                });
            }
        }
    }
    for (const table of ['paket_tahap', 'paket_persyaratan', 'paket_dokumen', 'paket_tim', 'paket_vendor'] as const) {
        if (!(await trx.schema.hasTable(table))) continue;
        const rows = (await trx(table).where({ paket_id: fromPaketId })) as Record<string, unknown>[];
        for (const row of rows) {
            const pkName = `${table}_id`;
            const { [pkName]: _pk, created_at: _c, updated_at: _u, instansi_id: _t, ...rest } = row;
            await trx(table).insert({
                ...rest,
                [pkName]: randomUUID(),
                paket_id: toPaketId,
                created_by: ctx.userId,
                ...(Object.prototype.hasOwnProperty.call(row, 'updated_by') ? { updated_by: ctx.userId } : {}),
            });
        }
    }
}

// ============================================================
// DAFTAR + DETAIL TAMBAHAN
// ============================================================

/** Daftar paket: filter, urutan server, ringkasan kartu/tab metode (menggantikan list lama). */
export async function paketListPage(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? params.q ?? '').trim();
    const status = String(params.status ?? params.paket_status ?? '').trim();
    const tahunRaw = String(params.tahun ?? '').trim();
    let metodeRaw = String(params.metode_id ?? '').trim();
    /** Kunci metode by kode (modul scoped) — menimpa metode_id dari klien. */
    const metodeKodeLock = String(params.metode_kode ?? '').trim();
    if (metodeKodeLock) {
        /** MD `instansi_id` = baris instansi actor (GTN), bukan `config_tenant_id`. */
        metodeRaw = await resolveMetodeIdByKode(knex, instansiId, metodeKodeLock);
    }
    const unitRaw = String(params.organisasi_id ?? '').trim();
    const pengumuman = String(params.pengumuman ?? '').trim();
    const hasKode = await knex.schema.hasColumn('paket', 'paket_kode');
    const hasUnit = hasKode && (await knex.schema.hasTable(STR_TABLE.organisasi));

    let q = knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin('paket_detail as d', 'd.paket_id', 'p.paket_id')
        .where('p.instansi_id', instansiId);
    // Katalog Semua Pengadaan / Tender / …: hanya published ke atas (status_nomor ≥ 6).
    q = q.whereIn('p.paket_status', paketStatusesAtLeast(PAKET_STATUS_NOMOR_KATALOG_MIN));
    if (hasUnit) q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id');
    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) throw errValidate(PAKET_PR_MSG.CHECK_FAILED);
        q = q.whereRaw('COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int) = ?', [tahun]);
    }
    if (unitRaw !== '') q = q.andWhere('p.organisasi_id', requireUuid(unitRaw));
    if (pengumuman === 'sudah') q = q.whereNotNull('d.paket_tanggal_publish');
    if (pengumuman === 'belum') q = q.whereNull('d.paket_tanggal_publish');
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'm.metode_nama', 'm.metode_kode', ...(hasKode ? ['p.paket_kode'] : [])]);

    // Bila metode dikunci (modul scoped), batasi query sejak awal agar ringkasan status ikut terfilter.
    if (metodeRaw !== '' && metodeKodeLock) q = q.andWhere('p.metode_id', requireUuid(metodeRaw));

    // Tab metode (jumlah dengan semua filter kecuali metode), kartu status (semua filter kecuali status).
    const metodeCountsRaw = (await q.clone().clearSelect().clearOrder().groupBy('p.metode_id').select('p.metode_id').count({ c: '*' })) as Record<string, unknown>[];
    const metodeCounts: Record<string, number> = {};
    for (const r of metodeCountsRaw) metodeCounts[String(r.metode_id)] = countNum(r);

    if (metodeRaw !== '' && !metodeKodeLock) q = q.andWhere('p.metode_id', requireUuid(metodeRaw));
    const countsRaw = (await q.clone().clearSelect().clearOrder().groupBy('p.paket_status').select('p.paket_status').count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countsRaw) statusCounts[String(r.paket_status)] = countNum(r);
    const hpsRow = (await q.clone().clearSelect().clearOrder().sum({ s: 'p.paket_hps' }).first()) as Record<string, unknown> | undefined;

    if (status !== '') q = q.andWhere('p.paket_status', status);
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolvePaketSort(params.sort_field, params.sort_order, { hasMetode: true, hasUnit, hasDetail: true });
    let ordered = q.clone();
    ordered = sort ? ordered.orderBy(sort.column, sort.dir).orderBy('p.paket_id', 'asc') : ordered.orderBy('p.updated_at', 'desc');
    const cols: (string | Knex.Raw)[] = [
        'p.paket_id',
        'p.plan_item_id',
        'p.metode_id',
        'p.evaluasi_metode_id',
        'p.paket_judul',
        'p.paket_hps',
        'p.paket_status',
        'p.paket_pic_user_id',
        'p.created_at',
        'p.updated_at',
        'm.metode_nama',
        'm.metode_kode',
        'd.paket_tanggal_mulai',
        'd.paket_tanggal_selesai',
        'd.paket_tanggal_publish',
        // Tahap aktif: yang sedang berjalan, atau berikutnya yang menunggu.
        knex.raw(`(SELECT t.tahap_nama FROM paket_tahap pt JOIN md_tahap t ON t.tahap_id = pt.tahap_id
                    WHERE pt.paket_id = p.paket_id AND pt.paket_tahap_status IN ('ongoing', 'pending')
                    ORDER BY (pt.paket_tahap_status = 'ongoing') DESC, pt.paket_tahap_urutan ASC LIMIT 1) AS tahap_aktif`),
        // Progress pengadaan: jumlah tahap selesai/dilewati dan total tahap (untuk donut di daftar).
        knex.raw(`(SELECT COUNT(*)::int FROM paket_tahap pt WHERE pt.paket_id = p.paket_id) AS tahap_total`),
        knex.raw(`(SELECT COUNT(*)::int FROM paket_tahap pt
                    WHERE pt.paket_id = p.paket_id AND pt.paket_tahap_status IN ('closed', 'skipped')) AS tahap_selesai`),
    ];
    if (hasKode) {
        cols.push(
            'p.paket_kode',
            'p.paket_pagu',
            'p.tahun_anggaran',
            'p.paket_tender_ke',
            // Sumber PR: hitung request berbeda lewat paket_item_source → lingkup.
            knex.raw(`(SELECT COUNT(DISTINCT l.request_id)::int
                         FROM paket_item i
                         JOIN paket_item_source s ON s.paket_item_id = i.paket_item_id
                         JOIN request_lingkup_item li ON li.request_lingkup_item_id = s.request_lingkup_item_id
                         JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
                        WHERE i.paket_id = p.paket_id) AS jumlah_proc_req`),
        );
    }
    if (hasUnit) cols.push('org.organisasi_nama as unit_nama');
    const rows = await ordered.limit(limit).offset(offset).select(cols);

    const tahunRows = (await knex('paket as p')
        .where('p.instansi_id', instansiId)
        .distinct(knex.raw('COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int) AS tahun'))
        .orderBy('tahun', 'desc')) as Record<string, unknown>[];
    /** MD `instansi_id` = baris instansi actor (GTN), bukan `config_tenant_id`. */
    const metodeOpts = (await knex(MD_TABLE.metode).where({ instansi_id: instansiId }).orderBy('metode_nama', 'asc').select('metode_id', 'metode_nama')) as Record<string, unknown>[];
    const unitOpts = hasUnit
        ? ((await knex('paket as p')
              .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id')
              .where('p.instansi_id', instansiId)
              .distinct('org.organisasi_id', 'org.organisasi_nama')
              .orderBy('org.organisasi_nama', 'asc')) as Record<string, unknown>[])
        : [];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            metode_counts: metodeCounts,
            total_hps: Number(hpsRow?.s ?? 0),
            tahun_options: tahunRows.map((r) => Number(r.tahun)).filter((n) => Number.isFinite(n)),
            metode_options: metodeOpts,
            unit_options: unitOpts,
        },
    };
}

/** Data tambahan detail paket: item, ProcReq sumber, persyaratan, tim, vendor, riwayat, lineage, aktivitas, nama master. */
export async function paketExtras(knex: Knex, tenantId: string, paket: Record<string, unknown>) {
    const paketId = String(paket.paket_id);
    const instansiId = String(paket.instansi_id ?? '');
    const has = async (t: string) => knex.schema.hasTable(t);
    const itemRows = (await has('paket_item')) ? await knex('paket_item').where({ paket_id: paketId }).orderBy('urutan', 'asc') : [];
    // Sumber PR (Purchase Request) dari alokasi item — pengganti junction paket_proc_req.
    let procReqs: Record<string, unknown>[] = [];
    if ((await has('paket_item_source')) && (await has('request'))) {
        procReqs = (await knex('paket_item_source as s')
            .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
            .join('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .join('request as r', 'r.request_id', 'l.request_id')
            .where('i.paket_id', paketId)
            .groupBy('r.request_id', 'r.request_nomor', 'r.request_judul', 'r.request_status', 'r.request_hps')
            .select(
                'r.request_id as proc_req_id',
                'r.request_nomor as proc_req_nomor',
                'r.request_judul as proc_req_judul',
                'r.request_status as proc_req_status',
                knex.raw('r.request_hps AS hps'),
                knex.raw('true AS aktif'),
                knex.raw('NULL::text AS proc_req_pola'),
            )) as Record<string, unknown>[];
    }
    const persyaratan = (await has('paket_persyaratan')) ? await knex('paket_persyaratan').where({ paket_id: paketId }).orderBy('urutan', 'asc') : [];
    const tim = (await has('paket_tim'))
        ? await knex('paket_tim as t').leftJoin('fw_users as u', 'u.user_id', 't.user_id').where('t.paket_id', paketId).select('t.*', 'u.nama', 'u.username')
        : [];
    const vendors = (await has('paket_vendor'))
        ? await knex('paket_vendor as v').leftJoin('vendor as vd', 'vd.vendor_id', 'v.vendor_id').where('v.paket_id', paketId).select('v.*', 'vd.vendor_nama', 'vd.vendor_npwp')
        : [];
    const history = (await has('paket_status_history'))
        ? await knex('paket_status_history as h').leftJoin('fw_users as u', 'u.user_id', 'h.user_id').where('h.paket_id', paketId).orderBy('h.created_at', 'desc').limit(30).select('h.*', 'u.nama as aktor_nama')
        : [];
    const parent = paket.paket_parent_id
        ? await knex('paket').where({ paket_id: paket.paket_parent_id, instansi_id: instansiId }).first('paket_id', 'paket_kode', 'paket_judul', 'paket_status')
        : null;
    const children = (await knex.schema.hasColumn('paket', 'paket_parent_id'))
        ? await knex('paket').where({ paket_parent_id: paketId, instansi_id: instansiId }).select('paket_id', 'paket_kode', 'paket_judul', 'paket_status')
        : [];
    const org = paket.organisasi_id
        ? await knex(STR_TABLE.organisasi).where({ organisasi_id: paket.organisasi_id, instansi_id: tenantId }).first('organisasi_nama')
        : null;
    const jenis = paket.jenis_pengadaan_id && (await has(MD_TABLE.jenisPengadaan))
        ? await knex(MD_TABLE.jenisPengadaan).where({ jenis_pengadaan_id: paket.jenis_pengadaan_id }).first('jenis_pengadaan_nama')
        : null;

    // Aktivitas: audit entitas paket (10 terbaru) + nama pelaku.
    let aktivitas: Record<string, unknown>[] = [];
    if (await has('audit_log')) {
        const judulMap: Record<string, [string, string, string]> = {
            insert: ['Paket dibentuk', 'pi pi-plus', 'info'],
            update: ['Data paket diperbarui', 'pi pi-pencil', 'info'],
            publish: ['Paket diterbitkan', 'pi pi-megaphone', 'success'],
            cancel: ['Paket dibatalkan', 'pi pi-ban', 'danger'],
            retender: ['Tender ulang', 'pi pi-refresh', 'warn'],
        };
        const rows = (await knex('audit_log as a')
            .leftJoin('fw_users as u', 'u.user_id', 'a.audit_log_aktor_user_id')
            .where({ 'a.instansi_id': tenantId, 'a.audit_log_tipe_entitas': 'paket', 'a.audit_log_id_entitas': paketId })
            .orderBy('a.audit_log_waktu', 'desc')
            .limit(10)
            .select('a.audit_log_aksi', 'a.audit_log_waktu', 'u.nama as aktor_nama')) as Record<string, unknown>[];
        aktivitas = rows.map((r) => {
            const m = judulMap[String(r.audit_log_aksi)] ?? ['Aktivitas paket', 'pi pi-circle', 'info'];
            return { judul: m[0], ikon: m[1], nada: m[2], aksi: String(r.audit_log_aksi), aktor_nama: r.aktor_nama ? String(r.aktor_nama) : null, waktu: r.audit_log_waktu };
        });
    }
    return {
        items: itemRows,
        proc_reqs: procReqs,
        persyaratan,
        tim,
        vendors,
        history,
        parent,
        children,
        unit_nama: (org as { organisasi_nama?: string } | null)?.organisasi_nama ?? null,
        jenis_pengadaan_nama: (jenis as { jenis_pengadaan_nama?: string } | null)?.jenis_pengadaan_nama ?? null,
        aktivitas,
    };
}

/** Status turunan satu ProcReq terhadap paket (dipakai tampilan; tidak menyimpan apa pun). */
export function procReqAlokasiLabel(totalQty: unknown, alokasi: unknown): 'belum' | 'sebagian' | 'penuh' {
    return alokasiStatus(totalQty, alokasi);
}

/** Organisasi pembuat dari jabatan utama (dipakai bila payload tidak menyebut unit). */
export async function paketDefaultOrganisasi(knex: Knex, ctx: Ctx): Promise<string | null> {
    try {
        const struktur = await getStrukturUserContext(knex, { user_id: ctx.userId, flag: 'primary' });
        return struktur.organisasi_id ?? null;
    } catch {
        return null;
    }
}

/** Muat paket + detail + data tambahan untuk form ubah (tanpa registry tahap). */
export async function paketGetForEdit(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const paketId = requireUuid(params.paket_id);
    const paket = await fetchPaket(knex, instansiId, paketId);
    const detail = (await knex('paket_detail').where({ paket_id: paketId }).first()) ?? null;
    const tahapan = await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where({ 'pt.paket_id': paketId })
        .orderBy('pt.paket_tahap_urutan', 'asc')
        .select('pt.*', 't.tahap_kode', 't.tahap_nama');
    const dokumen = await knex('paket_dokumen').where({ paket_id: paketId }).orderBy('created_at', 'asc');
    return { ...paket, detail, tahapan, dokumen, ...(await paketExtras(knex, tenantId, paket)) };
}
