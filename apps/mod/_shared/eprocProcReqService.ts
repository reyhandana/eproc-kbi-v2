import {
    resolveActorInstansiId,
    resolveRequestWorkContext,
    stampPaketWorkContext,
    type RequestWorkContext,
} from './eprocRequestWorkContext.js';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { listMdItemPicklist } from './eprocMdItemService.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { alasanUbahSaklar, pakaiPublikasiEfektif } from './eprocPengumumanGate.js';
import { isPlanItemSiap, PLAN_ITEM_STATUSES_SIAP } from './eprocPlanApproval.js';
import {
    loadProcReqAktivitas,
    loadProcReqApprovalTimeline,
    syncProcReqApproval,
} from './eprocProcReqApproval.js';
import {
    alokasiStatus,
    assertAlokasiWithinSisa,
    assertProcReqCancellable,
    assertProcReqDeletable,
    assertProcReqEditable,
    assertProcReqPublishable,
    assertProcReqSubmittable,
    assertTransition,
    formatProcReqNomor,
    isProcReqPublishedLocked,
    missingForSubmit,
    parsePola,
    parsePublishMode,
    PROC_REQ_ACTION_UPDATE_PUBLISHED,
    PROC_REQ_MSG,
    PROC_REQ_POLA,
    PROC_REQ_STATUS,
    PROC_REQ_STATUS_LEPAS_ALOKASI,
    PROC_REQ_TIPE_DOKUMEN,
    resolveProcReqSort,
    sisaQty,
    validateSumberByPola,
    type ProcReqPola,
    type SumberAlokasi,
} from './eprocProcReqHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { PAKET_HDR_SELECT, paketRowToProcReqApi } from './eprocProcReqPaketMap.js';
import {
    computeItemSubtotal,
    mapApprovalMatrixError,
    parseOptionalDate,
    parseOptionalUuid,
    requireText,
    requireUuid,
    roundMoney2,
} from './eprocRequestHelpers.js';
import {
    requestJenisKontrakPicklist,
    requestJenisPengadaanPicklist,
    requestMetodePicklist,
    requestOrganisasiPicklist,
} from './eprocRequestService.js';
import { getStrukturUserContext, STR_TABLE } from './eprocStruktur.js';
import { type EprocCtx } from './eprocTenant.js';
import { saveProcReqFile, validateProcReqUpload } from './procReqFileStorage.js';
import { vendorKbliPicklist } from './eprocVendorService.js';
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

/** Daftar kolom teks header ProcReq yang dikelola form (kunci payload = nama kolom). */
const HEADER_TEXT_COLS = [
    'proc_req_deskripsi',
    'kategori',
    'jenis_kontrak',
    'lokasi',
    'sumber_anggaran',
    'kode_anggaran',
    'hps_keterangan',
    'proc_req_catatan',
] as const;

/** Nilai prioritas paket (kolom opsional `paket_prioritas`). */
const PRIORITAS_VALUES = new Set(['Rendah', 'Sedang', 'Tinggi']);

/** `instansi_id` actor login (jabatan aktif). */
async function instansiOf(knex: Knex, ctx: { userId: string }, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(PROC_REQ_MSG.TENANT);
    }
}

/** Konteks jabatan aktif (instansi header paket + tenant MD). */
async function workOf(
    knex: Knex,
    ctx: { userId: string },
    params: Record<string, unknown> = {},
): Promise<RequestWorkContext> {
    return resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
}

/** Scope actor: `instansiId` = penempatan jabatan (paket, PR, organisasi, MD); `tenantId` = legacy config (flags). */
async function scopeOf(
    knex: Knex,
    ctx: { userId: string },
    params: Record<string, unknown> = {},
): Promise<{ work: RequestWorkContext; tenantId: string; instansiId: string }> {
    const work = await workOf(knex, ctx, params);
    return { work, tenantId: work.config_tenant_id, instansiId: work.instansi_id };
}

/**
 * Scope PR lewat organisasi.instansi_id (kolom request.instansi_id sudah dihapus skrip 386).
 * Query harus memakai alias `r` untuk request.
 */
function joinRequestAtTenant(knex: Knex, scopeInstansiId: string): Knex.QueryBuilder {
    return knex('request as r')
        .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
        .where({ 'org.instansi_id': scopeInstansiId });
}

/** True bila organisasi PR berada pada instansi actor (GTN / penempatan jabatan). */
async function requestBelongsToInstansi(
    knex: Knex,
    scopeInstansiId: string,
    organisasiId: unknown,
): Promise<boolean> {
    const oid = String(organisasiId ?? '').trim();
    if (!oid || !(await knex.schema.hasTable(STR_TABLE.organisasi))) return false;
    const hit = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: oid, instansi_id: scopeInstansiId })
        .first('organisasi_id');
    return Boolean(hit);
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(PROC_REQ_MSG.NOT_AVAILABLE);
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

/** Tingkat akses dokumen ProcReq (sinkron UI `dokumenAkses.js`). */
const PROC_REQ_DOKUMEN_AKSES = new Set(['internal', 'unit', 'vendor', 'publish']);

/** Normalisasi akses dokumen; fallback dari flag publik lama. */
function normalizeProcReqDokumenAkses(akses: unknown, publikLegacy?: unknown): string {
    const raw = String(akses ?? '').trim().toLowerCase();
    if (PROC_REQ_DOKUMEN_AKSES.has(raw)) return raw;
    if (publikLegacy === true || publikLegacy === 1 || publikLegacy === '1') return 'publish';
    return 'internal';
}

/** Angka opsional ≥ 0; kosong → null; tidak valid → error. */
function optNumber(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(PROC_REQ_MSG.CHECK_FAILED);
    }
    return n;
}

/** Daftar teks dari array / "a, b" (kosong → null). */
function textList(value: unknown): string[] | null {
    const arr = Array.isArray(value)
        ? value.map((x) => String(x).trim()).filter(Boolean)
        : typeof value === 'string'
          ? value.split(',').map((x) => x.trim()).filter(Boolean)
          : [];
    return arr.length ? arr : null;
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity: 'paket',
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Catat riwayat status ProcReq. */
async function writeHistory(
    knex: Knex,
    tenantId: string,
    procReqId: string,
    dari: string | null,
    ke: string,
    userId: string,
    catatan?: string | null,
): Promise<void> {
    await knex('paket_status_history').insert({
        paket_id: procReqId,
        status_dari: dari,
        status_ke: ke,
        user_id: userId,
        catatan: catatan ?? null,
    });
}

/** Ubah error unik Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    const code = (err as { code?: string })?.code;
    if (code === '23505') {
        throw errValidate(PROC_REQ_MSG.DUPLICATE);
    }
    if (code === '23514') {
        throw errValidate(PROC_REQ_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Ambil header paket (bentuk API proc_req_*) atau 422. */
async function fetchProcReq(knex: Knex, instansiId: string, id: string): Promise<Record<string, unknown>> {
    const cols = [...PAKET_HDR_SELECT];
    if (await knex.schema.hasColumn('paket', 'pakai_publikasi')) cols.push('pakai_publikasi');
    const row = await knex('paket as p').where({ 'p.paket_id': id, 'p.instansi_id': instansiId }).first(cols as unknown as string[]);
    if (!row) {
        throw errValidate(PROC_REQ_MSG.NOT_FOUND);
    }
    const api = (paketRowToProcReqApi(row as Record<string, unknown>) ?? row) as Record<string, unknown>;
    const detail = (await knex('paket_detail').where({ paket_id: id }).first(
        'paket_tanggal_mulai',
        'paket_tanggal_selesai',
        'paket_tanggal_publish',
    )) as Record<string, unknown> | undefined;
    if (detail) {
        api.tgl_mulai = detail.paket_tanggal_mulai ?? null;
        api.tgl_selesai = detail.paket_tanggal_selesai ?? null;
        api.tgl_publish = detail.paket_tanggal_publish ?? null;
    }
    return api;
}

/** Parse waktu pengumuman (ISO / Date); wajib. */
function parsePublishAt(value: unknown): Date {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value;
    }
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(PROC_REQ_MSG.JADWAL_REQUIRED);
    }
    const d = new Date(text);
    if (Number.isNaN(d.getTime())) {
        throw errValidate(PROC_REQ_MSG.JADWAL_REQUIRED);
    }
    return d;
}

/** Tulis/perbarui tanggal pengumuman di paket_detail. */
async function upsertPaketTanggalPublish(
    trx: Knex,
    tenantId: string,
    paketId: string,
    publishAt: Date | Knex.Raw,
    userId: string,
    setMulai: boolean,
): Promise<void> {
    const exists = await trx('paket_detail').where({ paket_id: paketId }).first('paket_id');
    const patch: Record<string, unknown> = {
        paket_tanggal_publish: publishAt,
        updated_by: userId,
        updated_at: trx.fn.now(),
    };
    if (setMulai) {
        patch.paket_tanggal_mulai = publishAt;
    }
    if (exists) {
        await trx('paket_detail').where({ paket_id: paketId }).update(patch);
        return;
    }
    await trx('paket_detail').insert({
        paket_id: paketId,
        created_by: userId,
        ...patch,
    });
}

/** Umumkan sekarang: status → published + tanggal publish/mulai. */
async function applyPublishNow(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    before: Record<string, unknown>,
): Promise<void> {
    assertTransition(before.proc_req_status, 'published');
    await knex.transaction(async (trx) => {
        const now = trx.fn.now();
        await trx('paket').where({ paket_id: id, instansi_id: tenantId }).update({
            paket_status: 'published',
            updated_by: ctx.userId,
            updated_at: now,
        });
        await upsertPaketTanggalPublish(trx, tenantId, id, now, ctx.userId, true);
        await writeHistory(trx, tenantId, id, String(before.proc_req_status), 'published', ctx.userId, 'Pengumuman langsung');
    });
    await audit(knex, ctx, tenantId, id, 'publish', before, { paket_status: 'published', mode: 'langsung' });
    try {
        await eprocNotify(knex, {
            user_id: String(before.created_by ?? ctx.userId),
            jenis: 'info',
            judul: 'Paket diumumkan',
            pesan: `Paket "${String(before.proc_req_judul ?? '')}" telah diumumkan.`,
            module_id: 'procurement-request',
            entity_type: 'paket',
            entity_id: id,
        });
    } catch {
        /* notifikasi non-kritis */
    }
}

/**
 * Bila disetujui + jadwal publish sudah lewat → naikkan ke published (lazy).
 * Dipakai di list/get agar jadwal tidak menunggu job terpisah.
 */
async function promoteScheduledIfDue(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    if (String(row.proc_req_status ?? '') !== 'disetujui') {
        return row;
    }
    const raw = row.tgl_publish;
    if (raw == null || String(raw).trim() === '') {
        return row;
    }
    const at = new Date(String(raw));
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now()) {
        return row;
    }
    const id = String(row.proc_req_id);
    await applyPublishNow(knex, ctx, tenantId, id, row);
    return { ...row, proc_req_status: 'published', tgl_publish: at.toISOString() };
}

/** Nomor berikutnya PRQ-{tahun}-{urut}: angka akhir tertinggi + 1 (dikunci per instansi+tahun). */
async function nextProcReqNomor(trx: Knex, instansiId: string, tahun: number): Promise<string> {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`paket_kode:${instansiId}:${tahun}`]);
    const res = (await trx.raw(
        `SELECT COALESCE(MAX(CAST(substring(paket_kode FROM '[0-9]+$') AS integer)), 0) AS maks
           FROM paket
          WHERE instansi_id = ? AND paket_kode LIKE ? AND paket_kode ~ '[0-9]+$'`,
        [instansiId, `PRQ-${tahun}-%`],
    )) as { rows: { maks: number | string }[] };
    return formatProcReqNomor(tahun, Number(res.rows[0]?.maks ?? 0) + 1);
}

/** Jumlah alokasi aktif per sumber (item PR atau paket RUP), mengecualikan satu ProcReq (yang sedang disunting). */
async function alokasiAktif(
    knex: Knex,
    instansiId: string,
    kind: 'pr' | 'rup',
    ids: string[],
    excludeProcReqId: string | null,
): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (ids.length === 0) {
        return out;
    }
    const col = kind === 'pr' ? 's.request_lingkup_item_id' : 's.plan_item_id';
    let q = knex('paket_item_source as s')
        .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
        .join('paket as p', 'p.paket_id', 'i.paket_id')
        .where('p.instansi_id', instansiId)
        .whereNotIn('p.paket_status', [...PROC_REQ_STATUS_LEPAS_ALOKASI])
        .whereIn(col, ids);
    if (excludeProcReqId) {
        q = q.andWhere('p.paket_id', '<>', excludeProcReqId);
    }
    const rows = (await q.groupBy(col).select(knex.raw(`${col} AS sumber_id`), knex.raw('SUM(s.qty_alokasi) AS q'))) as {
        sumber_id: string;
        q: string | number;
    }[];
    for (const r of rows) {
        out.set(String(r.sumber_id), Number(r.q));
    }
    return out;
}

/** Bentuk item masukan form: sumber alokasi + data item. */
type ItemInput = {
    item_id: string | null;
    /** Kunci klien (_key) untuk assignment ruang lingkup. */
    client_key: string | null;
    nama: string;
    spesifikasi: string | null;
    satuan: string | null;
    harga_satuan: number;
    /**
     * Qty langsung bila item tambahan pengadaan (tanpa sumber PR/RUP).
     * Diabaikan bila `sources` tidak kosong.
     */
    qty: number | null;
    sources: { request_lingkup_item_id: string | null; plan_item_id: string | null; qty_alokasi: number }[];
};

/** Satu ruang lingkup dari payload multi. */
type LingkupInput = {
    nama: string;
    jenis_pengadaan_id: string | null;
    jenis_kontrak: string | null;
    skema_pengikatan: 'po' | 'spk';
    item_keys: string[];
};

/** Baca daftar item dari payload (tiap item membawa sumber alokasi). */
function parseItems(raw: unknown): ItemInput[] {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((it) => {
        const r = it as Record<string, unknown>;
        const nama = String(r.nama ?? '').trim();
        if (nama === '') {
            throw errValidate(PROC_REQ_MSG.ITEM_NAMA);
        }
        const harga = Number(r.harga_satuan ?? 0);
        if (!Number.isFinite(harga) || harga < 0) {
            throw errValidate(PROC_REQ_MSG.ITEM_HARGA);
        }
        const sources = (Array.isArray(r.sources) ? r.sources : [])
            .map((s) => {
                const x = s as Record<string, unknown>;
                return {
                    request_lingkup_item_id: parseOptionalUuid(x.request_lingkup_item_id),
                    plan_item_id: parseOptionalUuid(x.plan_item_id),
                    qty_alokasi: Number(x.qty_alokasi),
                };
            })
            .filter((s) => s.request_lingkup_item_id || s.plan_item_id);
        const qtyRaw = Number(r.qty);
        const qty =
            sources.length === 0 && Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : null;
        if (sources.length === 0 && (qty == null || qty <= 0)) {
            throw errValidate(PROC_REQ_MSG.ITEM_QTY);
        }
        const clientKey = String(r._key ?? r.client_key ?? '').trim();
        return {
            item_id: parseOptionalUuid(r.item_id),
            client_key: clientKey || null,
            nama,
            spesifikasi: optText(r.spesifikasi),
            satuan: optText(r.satuan),
            harga_satuan: harga,
            qty,
            sources,
        };
    });
}

/** Baca payload lingkup (mode multi). */
function parseLingkupList(raw: unknown): LingkupInput[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((row, idx) => {
        const r = row as Record<string, unknown>;
        const nama = String(r.nama ?? r.paket_lingkup_nama ?? '').trim();
        const skemaRaw = String(r.skema_pengikatan ?? 'po').trim().toLowerCase();
        const skema = skemaRaw === 'spk' ? 'spk' : 'po';
        const itemKeys = Array.isArray(r.item_keys)
            ? [...new Set(r.item_keys.map((k) => String(k).trim()).filter(Boolean))]
            : [];
        if (!nama) {
            throw errValidate(`Nama ruang lingkup #${idx + 1} wajib diisi.`);
        }
        return {
            nama,
            jenis_pengadaan_id: parseOptionalUuid(r.jenis_pengadaan_id),
            jenis_kontrak: optText(r.jenis_kontrak),
            skema_pengikatan: skema,
            item_keys: itemKeys,
        };
    });
}

/**
 * Validasi sumber + alokasi di dalam transaksi: kunci baris sumber, cek status PR/RUP, aturan pola, dan sisa qty
 * (alokasi aktif ProcReq lain dikurangkan; ProcReq yang sedang disunting dikecualikan).
 */
async function validateAndLockSources(
    trx: Knex,
    instansiId: string,
    pola: ProcReqPola,
    items: ItemInput[],
    excludeProcReqId: string | null,
): Promise<void> {
    const scopeInstansiId = String(instansiId ?? '').trim();
    if (!scopeInstansiId) {
        throw errValidate(PROC_REQ_MSG.TENANT);
    }
    if (items.length === 0) {
        throw errValidate(PROC_REQ_MSG.ITEM_REQUIRED);
    }
    const prIds = new Set<string>();
    const rupIds = new Set<string>();
    let hasRupSource = false;
    for (const it of items) {
        // Item tambahan pengadaan: tanpa sumber PR/RUP, qty langsung di header item.
        if (it.sources.length === 0) {
            if (it.qty == null || !(Number(it.qty) > 0)) {
                throw errValidate(PROC_REQ_MSG.ITEM_QTY);
            }
            continue;
        }
        for (const s of it.sources) {
            if (s.request_lingkup_item_id) prIds.add(s.request_lingkup_item_id);
            if (s.plan_item_id) {
                rupIds.add(s.plan_item_id);
                hasRupSource = true;
            }
        }
    }
    if (hasRupSource && !excludeProcReqId) {
        throw errValidate(PROC_REQ_MSG.SUMBER_INVALID);
    }

    // Kunci + ambil item PR (qty total, PR induk, status PR).
    const prRows = new Map<string, { qty: number; request_id: string; status: string }>();
    if (prIds.size > 0) {
        const res = (await trx.raw(
            `SELECT li.request_lingkup_item_id AS id, li.request_lingkup_item_qty AS qty, l.request_id, r.request_status AS status
               FROM request_lingkup_item li
               JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
               JOIN request r ON r.request_id = l.request_id
               JOIN organisasi o ON o.organisasi_id = r.organisasi_id
              WHERE o.instansi_id = ? AND li.request_lingkup_item_id = ANY(?::uuid[])
              FOR UPDATE OF li`,
            [scopeInstansiId, [...prIds]],
        )) as { rows: { id: string; qty: string | number; request_id: string; status: string }[] };
        for (const r of res.rows) {
            prRows.set(String(r.id), { qty: Number(r.qty), request_id: String(r.request_id), status: String(r.status) });
        }
    }
    for (const id of prIds) {
        const row = prRows.get(id);
        if (!row) throw errValidate(PROC_REQ_MSG.SUMBER_INVALID);
        if (row.status !== 'disetujui') throw errValidate(PROC_REQ_MSG.PR_BELUM_SETUJU);
    }

    // Kunci + ambil paket RUP (siap, volume sebagai total qty).
    const rupRows = new Map<string, { qty: number }>();
    if (rupIds.size > 0) {
        const res = (await trx.raw(
            `SELECT plan_item_id AS id, plan_item_status AS status, plan_item_volume AS volume
               FROM plan_item WHERE plan_item_id = ANY(?::uuid[]) FOR UPDATE`,
            [[...rupIds]],
        )) as { rows: { id: string; status: string; volume: string | number | null }[] };
        for (const r of res.rows) {
            if (!isPlanItemSiap(r.status)) throw errValidate(PROC_REQ_MSG.RUP_BELUM_SIAP);
            const vol = Number(r.volume);
            rupRows.set(String(r.id), { qty: Number.isFinite(vol) && vol > 0 ? vol : 1 });
        }
        for (const id of rupIds) {
            if (!rupRows.has(id)) throw errValidate(PROC_REQ_MSG.SUMBER_INVALID);
            // Paket RUP yang sudah dipakai Purchase Request (selain ditolak) tidak boleh dibentuk langsung.
            const used = await trx('request')
                .where({ plan_item_id: id })
                .whereNot({ request_status: 'ditolak' })
                .first();
            if (used) throw errValidate(PROC_REQ_MSG.RUP_BELUM_SIAP);
        }
    }

    // Aturan bentuk sumber menurut pola (hanya item ber-sumber PR/RUP; item tambahan diabaikan).
    const flat: SumberAlokasi[] = [];
    for (const it of items) {
        for (const s of it.sources) {
            flat.push({
                request_lingkup_item_id: s.request_lingkup_item_id,
                plan_item_id: s.plan_item_id,
                request_id: s.request_lingkup_item_id ? prRows.get(s.request_lingkup_item_id)?.request_id : null,
                qty_alokasi: s.qty_alokasi,
            });
        }
    }
    if (flat.length > 0) {
        validateSumberByPola(pola, flat);
    }

    // RUP: alokasi tidak boleh melebihi sisa volume.
    // PR: boleh mengadakan lebih dari diminta; status "penuh/tertutup" = alokasi ≥ qty PR (boleh lebih).
    const lainRup = await alokasiAktif(trx, instansiId, 'rup', [...rupIds], excludeProcReqId);
    const pakai = new Map<string, number>();
    for (const s of flat) {
        const key = s.request_lingkup_item_id ?? `rup:${s.plan_item_id}`;
        pakai.set(key, (pakai.get(key) ?? 0) + Number(s.qty_alokasi));
    }
    for (const [key, qty] of pakai) {
        if (!key.startsWith('rup:')) continue;
        const id = key.slice(4);
        assertAlokasiWithinSisa(qty, sisaQty(rupRows.get(id)?.qty, lainRup.get(id)));
    }
}

/** Ringkasan buka modul. */
export async function dataList(knex: Knex, ctx: Ctx) {
    await assertTable(knex, 'paket');
    const { tenantId, instansiId } = await scopeOf(knex, ctx, {});
    const row = await knex('paket').where({ instansi_id: instansiId }).count({ c: '*' }).first();
    return { total_proc_req: countNum(row as Record<string, unknown> | undefined) };
}

/** Daftar ProcReq paginasi: filter, urutan server, ringkasan untuk kartu. */
export async function procReqList(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahunRaw = String(params.tahun ?? '').trim();
    const polaRaw = String(params.pola ?? '').trim().toLowerCase();
    const metodeRaw = String(params.metode_id ?? '').trim();
    const statusRaw = String(params.status ?? params.proc_req_status ?? '').trim().toLowerCase();
    const hasMetode = await knex.schema.hasTable(MD_TABLE.metode);
    const hasOrg = await knex.schema.hasTable(STR_TABLE.organisasi);

    let q = knex('paket as p')
        .leftJoin('paket_detail as d', 'd.paket_id', 'p.paket_id')
        .where('p.instansi_id', instansiId);
    if (hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id');
    }
    if (hasOrg) {
        q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id');
    }
    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) {
            throw errValidate(PROC_REQ_MSG.CHECK_FAILED);
        }
        q = q.whereRaw('COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int) = ?', [tahun]);
    }
    if (polaRaw !== '') {
        if (!(PROC_REQ_POLA as readonly string[]).includes(polaRaw)) {
            throw errValidate(PROC_REQ_MSG.POLA_INVALID);
        }
        q = q.andWhere('p.paket_pola', polaRaw);
    }
    if (metodeRaw !== '') {
        q = q.andWhere('p.metode_id', requireUuid(metodeRaw));
    }
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode', 'p.paket_deskripsi']);

    // Ringkasan kartu: hitungan per status + total HPS (tanpa filter status).
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('p.paket_status')
        .select('p.paket_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countsRaw) {
        statusCounts[String(r.paket_status)] = countNum(r);
    }
    const hpsRow = (await q.clone().clearSelect().clearOrder().sum({ s: 'p.paket_hps' }).first()) as
        | Record<string, unknown>
        | undefined;

    if (statusRaw !== '') {
        if (!(PROC_REQ_STATUS as readonly string[]).includes(statusRaw)) {
            throw errValidate(PROC_REQ_MSG.CHECK_FAILED);
        }
        q = q.andWhere('p.paket_status', statusRaw);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveProcReqSort(params.sort_field, params.sort_order, hasMetode);
    let ordered = q.clone();
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('p.paket_id', 'asc')
        : ordered.orderBy('p.updated_at', 'desc');
    const cols: (string | Knex.Raw)[] = [
        'p.*',
        'd.paket_tanggal_publish as tgl_publish',
        'd.paket_tanggal_mulai as tgl_mulai',
        'd.paket_tanggal_selesai as tgl_selesai',
        knex.raw('(SELECT COUNT(*)::int FROM paket_item i WHERE i.paket_id = p.paket_id) AS jumlah_item'),
        // Sumber ringkas: nomor PR berbeda (maks. 3) atau kode paket RUP.
        knex.raw(`(SELECT string_agg(DISTINCT COALESCE(r.request_nomor, 'PR'), ', ')
                     FROM paket_item i
                     JOIN paket_item_source s ON s.paket_item_id = i.paket_item_id
                     JOIN request_lingkup_item li ON li.request_lingkup_item_id = s.request_lingkup_item_id
                     JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
                     JOIN request r ON r.request_id = l.request_id
                    WHERE i.paket_id = p.paket_id) AS sumber_pr`),
        knex.raw(`(SELECT string_agg(DISTINCT COALESCE(pi.plan_item_kode, pi.plan_item_nama), ', ')
                     FROM paket_item i
                     JOIN paket_item_source s ON s.paket_item_id = i.paket_item_id
                     JOIN plan_item pi ON pi.plan_item_id = s.plan_item_id
                    WHERE i.paket_id = p.paket_id) AS sumber_rup`),
    ];
    if (hasMetode) cols.push('m.metode_nama');
    if (hasOrg) cols.push('org.organisasi_nama as unit_nama');
    const rows = (await ordered.limit(limit).offset(offset).select(cols)) as Record<string, unknown>[];

    const synced: Record<string, unknown>[] = [];
    for (const row of rows) {
        const apiRow = (paketRowToProcReqApi(row) ?? row) as Record<string, unknown>;
        const afterDue = await promoteScheduledIfDue(knex, ctx, instansiId, apiRow);
        synced.push(await syncProcReqApproval(knex, ctx as unknown as EprocCtx, instansiId, afterDue));
    }

    const tahunRows = (await knex('paket as p')
        .where('p.instansi_id', instansiId)
        .distinct(knex.raw('COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int) AS tahun'))
        .orderBy('tahun', 'desc')) as Record<string, unknown>[];
    const metodeOpts = hasMetode
        ? ((await knex('paket as p')
              .join(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
              .where('p.instansi_id', instansiId)
              .distinct('m.metode_id', 'm.metode_nama')
              .orderBy('m.metode_nama', 'asc')) as Record<string, unknown>[])
        : [];

    return {
        ...listResponse(synced, total, page, limit),
        summary: {
            status_counts: statusCounts,
            total_hps: Number(hpsRow?.s ?? 0),
            tahun_options: tahunRows.map((r) => Number(r.tahun)).filter((n) => Number.isFinite(n)),
            metode_options: metodeOpts,
        },
    };
}

/** Satu tahap paket untuk menghitung posisi penyedia. */
type TahapVendor = { kode: string; nama: string; status: string };

/** Jejak keikutsertaan penyedia pada paket, dikelompokkan menurut tahap. */
type BuktiVendor = {
    apply: Set<string>;
    kualifikasi: Map<string, string>;
    hadir: Set<string>;
    beauty: Set<string>;
    bidding: Set<string>;
    evaluasi: Set<string>;
    negosiasi: Set<string>;
    lelang: Set<string>;
    pemenang: Set<string>;
    sanggah: Set<string>;
    kontrak: Set<string>;
    po: Set<string>;
    pemeriksaan: Set<string>;
};

/** Ambil id penyedia dari query; gagal diam-diam bila tabel belum ada. */
async function vendorIdSet(query: Promise<Record<string, unknown>[]>): Promise<Set<string>> {
    try {
        const rows = await query;
        return new Set(rows.map((r) => String(r.vendor_id ?? '')).filter(Boolean));
    } catch {
        return new Set();
    }
}

/** Kumpulkan bukti penyedia sudah masuk suatu tahap pada paket ini. */
async function kumpulkanBuktiVendor(knex: Knex, paketId: string): Promise<BuktiVendor> {
    const bukti: BuktiVendor = {
        apply: new Set(),
        kualifikasi: new Map(),
        hadir: new Set(),
        beauty: new Set(),
        bidding: new Set(),
        evaluasi: new Set(),
        negosiasi: new Set(),
        lelang: new Set(),
        pemenang: new Set(),
        sanggah: new Set(),
        kontrak: new Set(),
        po: new Set(),
        pemeriksaan: new Set(),
    };
    if (await knex.schema.hasTable('paket_apply')) {
        bukti.apply = await vendorIdSet(
            knex('paket_apply').where({ paket_id: paketId, paket_apply_status: 'diajukan' }).select('vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if ((await knex.schema.hasTable('kualifikasi_peserta')) && (await knex.schema.hasTable('kualifikasi'))) {
        try {
            const rows = (await knex('kualifikasi_peserta as kp')
                .join('kualifikasi as k', 'k.kualifikasi_id', 'kp.kualifikasi_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'k.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .select('kp.vendor_id', 'kp.kualifikasi_peserta_hasil')) as Record<string, unknown>[];
            for (const r of rows) {
                const id = String(r.vendor_id ?? '');
                if (id) bukti.kualifikasi.set(id, String(r.kualifikasi_peserta_hasil ?? 'menunggu'));
            }
        } catch {
            /* tabel kualifikasi belum selaras */
        }
    }
    if ((await knex.schema.hasTable('aanwijzing_presensi')) && (await knex.schema.hasTable('aanwijzing'))) {
        bukti.hadir = await vendorIdSet(
            knex('aanwijzing_presensi as p')
                .join('aanwijzing as a', 'a.aanwijzing_id', 'p.aanwijzing_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .where('p.aanwijzing_presensi_status', 'hadir')
                .select('p.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if (await knex.schema.hasTable('beauty_contest_sesi')) {
        bukti.beauty = await vendorIdSet(
            knex('beauty_contest_sesi as s')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 's.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .select('s.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if ((await knex.schema.hasTable('bidding_submission')) && (await knex.schema.hasTable('bidding_ronde'))) {
        bukti.bidding = await vendorIdSet(
            knex('bidding_submission as s')
                .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .whereNotNull('s.bidding_submission_dikirim_pada')
                .select('s.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if (await knex.schema.hasTable('bidding_ronde_peserta')) {
        const ikut = await vendorIdSet(
            knex('bidding_ronde_peserta as p')
                .join('bidding_ronde as r', 'r.bidding_ronde_id', 'p.bidding_ronde_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .where('p.bidding_ronde_peserta_status', 'included')
                .select('p.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
        for (const id of ikut) bukti.bidding.add(id);
    }
    if (await knex.schema.hasTable('penawaran_pemeriksaan')) {
        bukti.pemeriksaan = await vendorIdSet(
            knex('penawaran_pemeriksaan as p')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'p.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .select('p.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        bukti.evaluasi = await vendorIdSet(
            knex('evaluasi_hasil').where({ paket_id: paketId }).select('vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if (await knex.schema.hasTable('negosiasi')) {
        bukti.negosiasi = await vendorIdSet(
            knex('negosiasi').where({ paket_id: paketId }).select('vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if ((await knex.schema.hasTable('lelang_bid')) && (await knex.schema.hasTable('lelang'))) {
        bukti.lelang = await vendorIdSet(
            knex('lelang_bid as b')
                .join('lelang as l', 'l.lelang_id', 'b.lelang_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'l.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .select('b.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if (await knex.schema.hasTable('penetapan')) {
        try {
            let q = knex('penetapan').where({ paket_id: paketId }).whereNotNull('vendor_id_pemenang');
            if (await knex.schema.hasColumn('penetapan', 'penetapan_batal_pada')) q = q.whereNull('penetapan_batal_pada');
            const rows = (await q.select('vendor_id_pemenang')) as Record<string, unknown>[];
            bukti.pemenang = new Set(rows.map((r) => String(r.vendor_id_pemenang ?? '')).filter(Boolean));
        } catch {
            /* penetapan belum selaras */
        }
    }
    if (await knex.schema.hasTable('sanggah')) {
        bukti.sanggah = await vendorIdSet(
            knex('sanggah').where({ paket_id: paketId }).select('vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if (await knex.schema.hasTable('contract')) {
        bukti.kontrak = await vendorIdSet(
            knex('contract').where({ paket_id: paketId }).whereNotNull('vendor_id').select('vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    if ((await knex.schema.hasTable('po_spk')) && (await knex.schema.hasTable('contract')) && (await knex.schema.hasColumn('po_spk', 'contract_id'))) {
        bukti.po = await vendorIdSet(
            knex('po_spk as po')
                .join('contract as c', 'c.contract_id', 'po.contract_id')
                .where('c.paket_id', paketId)
                .whereNotNull('c.vendor_id')
                .select('c.vendor_id') as unknown as Promise<Record<string, unknown>[]>,
        );
    }
    return bukti;
}

/** Apakah penyedia punya jejak pada kode tahap ini. */
function vendorPunyaBukti(kode: string, vendorId: string, diundang: boolean, bukti: BuktiVendor): boolean {
    const ada = (set: Set<string>) => set.has(vendorId);
    if (kode === 'pengumuman') return diundang || ada(bukti.apply);
    if (kode === 'kualifikasi') return bukti.kualifikasi.has(vendorId);
    if (kode === 'aanwijzing') return ada(bukti.hadir);
    if (kode === 'beauty_contest') return ada(bukti.beauty);
    if (kode === 'bidding' || kode === 'penawaran_harga') return ada(bukti.bidding) || ada(bukti.pemeriksaan);
    if (kode === 'evaluasi') return ada(bukti.evaluasi);
    if (kode === 'klarifikasi_negosiasi') return ada(bukti.negosiasi);
    if (kode === 'reverse_auction') return ada(bukti.lelang);
    if (kode === 'penetapan_pemenang') return ada(bukti.pemenang);
    if (kode === 'masa_sanggah') return ada(bukti.sanggah) || ada(bukti.pemenang);
    if (kode === 'kontrak') return ada(bukti.kontrak);
    if (kode === 'po_spk') return ada(bukti.po);
    return false;
}

/** Isi nama tahap terjauh dan batang langkah pada tiap baris peserta. */
async function isiTahapVendor(knex: Knex, paketId: string, rows: Record<string, unknown>[]): Promise<void> {
    const tahap = (await knex('paket_tahap as pt')
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
        .where('pt.paket_id', paketId)
        .orderBy('pt.paket_tahap_urutan', 'asc')
        .select('t.tahap_kode', 't.tahap_nama', 'pt.paket_tahap_status')) as Record<string, unknown>[];
    const urut: TahapVendor[] = tahap.map((t) => ({
        kode: String(t.tahap_kode ?? ''),
        nama: String(t.tahap_nama ?? 'Tahap'),
        status: String(t.paket_tahap_status ?? 'pending'),
    }));
    const bukti = urut.length ? await kumpulkanBuktiVendor(knex, paketId) : null;
    for (const row of rows) {
        const vendorId = String(row.vendor_id ?? '');
        const diundang = row.diundang === true;
        const langkah = urut.map((s) => ({
            nama: s.nama,
            kode: s.kode,
            keadaan: s.status === 'skipped' ? 'lewati' : 'nanti',
        }));
        let indeks = -1;
        let gugur = false;
        let berhenti = false;
        if (bukti) {
            const sudahDaftar = bukti.apply.has(vendorId) || bukti.bidding.has(vendorId) || bukti.kualifikasi.get(vendorId) === 'lolos';
            for (let i = 0; i < urut.length; i += 1) {
                const s = urut[i];
                if (s.status === 'skipped' || berhenti) continue;
                const adaBukti = vendorPunyaBukti(s.kode, vendorId, diundang, bukti);
                const dibuka = s.status === 'ongoing' || s.status === 'closed';
                const bolehIkut = s.kode === 'pengumuman' ? diundang || bukti.apply.has(vendorId) : sudahDaftar;
                // Tahap yang sudah dibuka dihitung ikut bila penyedia masih aktif, meski belum ada jejak khusus.
                if (!(adaBukti || (dibuka && bolehIkut))) continue;
                indeks = i;
                if (s.kode === 'kualifikasi' && bukti.kualifikasi.get(vendorId) === 'gugur') {
                    gugur = true;
                    berhenti = true;
                }
            }
        }
        if (indeks >= 0) {
            for (let i = 0; i < indeks; i += 1) {
                if (langkah[i].keadaan !== 'lewati') langkah[i].keadaan = 'lewat';
            }
            langkah[indeks].keadaan = gugur ? 'gugur' : 'sekarang';
        }
        row.tahap_nama = indeks >= 0 ? urut[indeks].nama : null;
        row.tahap_gugur = gugur;
        row.tahap_langkah = langkah;
    }
}

/**
 * Daftar peserta paket untuk tab Vendor: gabungan penyedia diundang (`paket_vendor` ∪ `tender_undangan`)
 * dan penyedia yang sudah mengirim penawaran awal (`bidding_submission`, apply terbuka).
 * `diundang` = ada undangan; `mendaftar` = sudah mengirim submission proposal awal.
 */
async function loadPaketVendorPeserta(
    knex: Knex,
    paketId: string,
    paketVendors: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
    const byVendor = new Map<string, Record<string, unknown>>();
    /** Ambil/buat baris peserta per vendor_id. */
    const ensure = (vendorId: string): Record<string, unknown> => {
        let r = byVendor.get(vendorId);
        if (!r) {
            r = { vendor_id: vendorId, diundang: false, diundang_pada: null, mendaftar: false, mendaftar_pada: null };
            byVendor.set(vendorId, r);
        }
        return r;
    };

    // Undangan dari daftar penyedia paket (tanggal = saat ditambahkan).
    for (const v of paketVendors) {
        const vid = String(v.vendor_id ?? '');
        if (!vid) continue;
        const r = ensure(vid);
        r.diundang = true;
        r.diundang_pada = r.diundang_pada ?? v.created_at ?? null;
    }

    // Undangan resmi tahap undangan (tanggal diundang lebih akurat → menimpa).
    if (await knex.schema.hasTable('tender_undangan')) {
        const rows = (await knex('tender_undangan')
            .where({ paket_id: paketId })
            .select('vendor_id', 'tender_undangan_diundang_pada')) as Record<string, unknown>[];
        for (const u of rows) {
            const vid = String(u.vendor_id ?? '');
            if (!vid) continue;
            const r = ensure(vid);
            r.diundang = true;
            r.diundang_pada = u.tender_undangan_diundang_pada ?? r.diundang_pada;
        }
    }

    // Mendaftar = sudah mengirim submission (proposal awal); ambil waktu kirim paling awal.
    if ((await knex.schema.hasTable('bidding_submission')) && (await knex.schema.hasTable('bidding_ronde'))) {
        const subs = (await knex('bidding_submission as s')
            .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
            .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
            .where('pt.paket_id', paketId)
            .whereNotNull('s.bidding_submission_dikirim_pada')
            .groupBy('s.vendor_id')
            .select('s.vendor_id')
            .min({ pada: 's.bidding_submission_dikirim_pada' })) as Record<string, unknown>[];
        for (const s of subs) {
            const vid = String(s.vendor_id ?? '');
            if (!vid) continue;
            const r = ensure(vid);
            r.mendaftar = true;
            r.mendaftar_pada = s.pada ?? null;
        }
    }

    const ids = [...byVendor.keys()];
    if (!ids.length) return [];
    const profil = (await knex('vendor').whereIn('vendor_id', ids).select('vendor_id', 'vendor_nama', 'vendor_npwp')) as Record<
        string,
        unknown
    >[];
    for (const p of profil) {
        const r = byVendor.get(String(p.vendor_id));
        if (r) {
            r.vendor_nama = p.vendor_nama;
            r.vendor_npwp = p.vendor_npwp;
        }
    }
    // Urut: diundang dulu (tanggal undangan), lalu nama.
    const rows = [...byVendor.values()].sort((a, b) => {
        if (a.diundang !== b.diundang) return a.diundang ? -1 : 1;
        return String(a.vendor_nama ?? '').localeCompare(String(b.vendor_nama ?? ''), 'id');
    });
    await isiTahapVendor(knex, paketId, rows);
    await isiNilaiVendor(knex, paketId, rows);
    return rows;
}

/** Nilai kualifikasi dan evaluasi pada baris peserta. */
async function isiNilaiVendor(knex: Knex, paketId: string, rows: Record<string, unknown>[]): Promise<void> {
    const byId = new Map(rows.map((row) => [String(row.vendor_id ?? ''), row]));
    if ((await knex.schema.hasTable('kualifikasi_peserta')) && (await knex.schema.hasTable('kualifikasi'))) {
        try {
            const list = (await knex('kualifikasi_peserta as kp')
                .join('kualifikasi as k', 'k.kualifikasi_id', 'kp.kualifikasi_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'k.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .select(
                    'kp.vendor_id',
                    'kp.kualifikasi_peserta_hasil',
                    'kp.kualifikasi_peserta_alasan',
                    'kp.kualifikasi_peserta_skor',
                    'kp.kualifikasi_peserta_diputuskan_pada',
                )) as Record<string, unknown>[];
            list.sort((a, b) => String(a.kualifikasi_peserta_diputuskan_pada ?? '').localeCompare(String(b.kualifikasi_peserta_diputuskan_pada ?? '')));
            for (const item of list) {
                const row = byId.get(String(item.vendor_id ?? ''));
                if (!row) continue;
                row.kualifikasi_hasil = String(item.kualifikasi_peserta_hasil ?? 'menunggu');
                row.kualifikasi_alasan = item.kualifikasi_peserta_alasan != null ? String(item.kualifikasi_peserta_alasan) : null;
                row.kualifikasi_skor = numOrNull(item.kualifikasi_peserta_skor);
            }
        } catch {
            /* kualifikasi belum selaras */
        }
    }
    if (await knex.schema.hasTable('evaluasi_hasil')) {
        try {
            const list = (await knex('evaluasi_hasil')
                .where({ paket_id: paketId })
                .select('vendor_id', 'evaluasi_hasil_nilai_akhir', 'evaluasi_hasil_rank')) as Record<string, unknown>[];
            for (const item of list) {
                const row = byId.get(String(item.vendor_id ?? ''));
                if (!row) continue;
                row.evaluasi_nilai = numOrNull(item.evaluasi_hasil_nilai_akhir);
                row.evaluasi_rank = numOrNull(item.evaluasi_hasil_rank);
            }
        } catch {
            /* evaluasi belum selaras */
        }
    }
}

/** Gabungkan hitungan menjadi kalimat singkat. */
function gabungHitung(bagian: string[]): string | null {
    const isi = bagian.map((s) => s.trim()).filter(Boolean);
    return isi.length ? isi.join(' · ') : null;
}

/** Ubah nilai numerik DB (string/numeric) menjadi number; null bila kosong/tidak valid. */
function numOrNull(v: unknown): number | null {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** Hasil dan catatan tiap tahap: kualifikasi, kehadiran, penawaran, evaluasi, sanggah, penetapan, tarik pengumuman. */
async function isiHasilTahap(knex: Knex, paketId: string, tahap: Record<string, unknown>[]): Promise<void> {
    /** Tahap dengan kode master tertentu. */
    const byKode = (kode: string) => tahap.find((t) => String(t.tahap_kode ?? '') === kode);
    for (const row of tahap) {
        const ket = String(row.paket_tahap_keterangan ?? row.keterangan ?? '').trim();
        row.hasil = null;
        row.catatan_riwayat = ket || (String(row.paket_tahap_status ?? '') === 'skipped' ? 'Tahap dilewati' : null);
        row.ringkasan_baris = [];
    }
    /** Tambah satu baris rincian pada dialog ringkasan tahap. */
    const tambahBaris = (target: Record<string, unknown> | undefined, nama: string, nilai: string, keterangan: string) => {
        if (!target) return;
        const list = target.ringkasan_baris as { nama: string; nilai: string; keterangan: string }[];
        list.push({ nama: nama || '—', nilai, keterangan });
    };
    /** Query yang gagal tidak boleh menggagalkan detail. */
    const aman = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
        try {
            return await fn();
        } catch {
            return fallback;
        }
    };

    if (await knex.schema.hasTable('paket_pengumuman')) {
        const peng = await aman(
            async () =>
                (await knex('paket_pengumuman')
                    .where({ paket_id: paketId })
                    .orderBy('updated_at', 'desc')
                    .first('paket_tahap_id', 'pengumuman_status', 'pengumuman_revisi', 'pengumuman_ditarik_alasan')) as
                    | Record<string, unknown>
                    | undefined,
            undefined,
        );
        const target =
            (peng ? tahap.find((t) => String(t.paket_tahap_id) === String(peng.paket_tahap_id ?? '')) : null) ?? byKode('pengumuman');
        if (target && peng) {
            const status = String(peng.pengumuman_status ?? '');
            const revisi = Number(peng.pengumuman_revisi ?? 0);
            const label = status === 'ditarik' ? 'Ditarik' : status === 'diterbitkan' ? 'Tayang' : status === 'draf' ? 'Draf' : '';
            target.hasil = gabungHitung([label, revisi > 0 ? `revisi ${revisi}` : '']);
            if (status === 'ditarik') {
                const alasan = String(peng.pengumuman_ditarik_alasan ?? '').trim();
                target.catatan_riwayat = alasan || target.catatan_riwayat;
            }
        }
    }

    if ((await knex.schema.hasTable('kualifikasi_peserta')) && (await knex.schema.hasTable('kualifikasi'))) {
        const rows = await aman(
            async () =>
                (await knex('kualifikasi_peserta as kp')
                    .join('kualifikasi as k', 'k.kualifikasi_id', 'kp.kualifikasi_id')
                    .join('paket_tahap as pt', 'pt.paket_tahap_id', 'k.paket_tahap_id')
                    .where('pt.paket_id', paketId)
                    .leftJoin('vendor as v', 'v.vendor_id', 'kp.vendor_id')
                    .select(
                        'pt.paket_tahap_id',
                        'v.vendor_nama',
                        'kp.kualifikasi_peserta_hasil',
                        'kp.kualifikasi_peserta_skor',
                        'kp.kualifikasi_peserta_alasan',
                    )) as Record<string, unknown>[],
            [],
        );
        const ember = new Map<string, Record<string, number>>();
        for (const row of rows) {
            const id = String(row.paket_tahap_id ?? '');
            const hasil = String(row.kualifikasi_peserta_hasil ?? 'menunggu');
            const hit = ember.get(id) ?? {};
            hit[hasil] = (hit[hasil] ?? 0) + 1;
            ember.set(id, hit);
            const label = hasil === 'lolos' ? 'Lolos' : hasil === 'gugur' ? 'Gugur' : 'Menunggu';
            const skor = row.kualifikasi_peserta_skor != null && row.kualifikasi_peserta_skor !== '' ? String(row.kualifikasi_peserta_skor) : '';
            tambahBaris(
                tahap.find((t) => String(t.paket_tahap_id) === id),
                String(row.vendor_nama ?? ''),
                label,
                skor ? `Skor ${skor}${row.kualifikasi_peserta_alasan ? ` · ${row.kualifikasi_peserta_alasan}` : ''}` : String(row.kualifikasi_peserta_alasan ?? ''),
            );
        }
        for (const [id, hit] of ember) {
            const target = tahap.find((t) => String(t.paket_tahap_id) === id);
            if (!target) continue;
            target.hasil = gabungHitung([
                hit.lolos ? `${hit.lolos} lolos` : '',
                hit.gugur ? `${hit.gugur} gugur` : '',
                hit.menunggu ? `${hit.menunggu} menunggu` : '',
            ]);
        }
    }

    if ((await knex.schema.hasTable('aanwijzing_presensi')) && (await knex.schema.hasTable('aanwijzing'))) {
        const rows = await aman(
            async () =>
                (await knex('aanwijzing_presensi as p')
                    .join('aanwijzing as a', 'a.aanwijzing_id', 'p.aanwijzing_id')
                    .join('paket_tahap as pt', 'pt.paket_tahap_id', 'a.paket_tahap_id')
                    .leftJoin('vendor as v', 'v.vendor_id', 'p.vendor_id')
                    .where('pt.paket_id', paketId)
                    .select('pt.paket_tahap_id', 'v.vendor_nama', 'p.aanwijzing_presensi_hadir')) as Record<string, unknown>[],
            [],
        );
        const ember = new Map<string, { hadir: number; total: number }>();
        for (const row of rows) {
            const id = String(row.paket_tahap_id ?? '');
            const hit = ember.get(id) ?? { hadir: 0, total: 0 };
            hit.total += 1;
            const hadir = row.aanwijzing_presensi_hadir === true || row.aanwijzing_presensi_hadir === 1;
            if (hadir) hit.hadir += 1;
            ember.set(id, hit);
            tambahBaris(tahap.find((t) => String(t.paket_tahap_id) === id), String(row.vendor_nama ?? ''), hadir ? 'Hadir' : 'Tidak hadir', '');
        }
        for (const [id, hit] of ember) {
            const target = tahap.find((t) => String(t.paket_tahap_id) === id);
            if (target) target.hasil = `${hit.hadir} hadir dari ${hit.total}`;
        }
    }

    if ((await knex.schema.hasTable('bidding_ronde')) && (await knex.schema.hasTable('paket_tahap'))) {
        const rondes = await aman(
            async () =>
                (await knex('bidding_ronde as r')
                    .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                    .where('pt.paket_id', paketId)
                    .groupBy('pt.paket_tahap_id')
                    .select('pt.paket_tahap_id')
                    .count({ n: '*' })) as Record<string, unknown>[],
            [],
        );
        const kirim = await aman(
            async () =>
                (await knex.schema.hasTable('bidding_submission'))
                    ? ((await knex('bidding_submission as s')
                          .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
                          .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                          .where('pt.paket_id', paketId)
                          .whereNotNull('s.bidding_submission_dikirim_pada')
                          .groupBy('pt.paket_tahap_id')
                          .select('pt.paket_tahap_id')
                          .countDistinct({ n: 's.vendor_id' })) as Record<string, unknown>[])
                    : [],
            [],
        );
        const byTahap = new Map<string, { ronde: number; kirim: number }>();
        for (const row of rondes) byTahap.set(String(row.paket_tahap_id), { ronde: Number(row.n ?? 0), kirim: 0 });
        for (const row of kirim) {
            const id = String(row.paket_tahap_id);
            const hit = byTahap.get(id) ?? { ronde: 0, kirim: 0 };
            hit.kirim = Number(row.n ?? 0);
            byTahap.set(id, hit);
        }
        for (const [id, hit] of byTahap) {
            const target = tahap.find((t) => String(t.paket_tahap_id) === id);
            if (!target || (!hit.ronde && !hit.kirim)) continue;
            target.hasil = gabungHitung([hit.ronde ? `${hit.ronde} ronde` : '', hit.kirim ? `${hit.kirim} penawaran` : '']);
        }
        const penawaran = await aman(
            async () =>
                (await knex.schema.hasTable('bidding_submission'))
                    ? ((await knex('bidding_submission as s')
                          .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
                          .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                          .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
                          .where('pt.paket_id', paketId)
                          .whereNotNull('s.bidding_submission_dikirim_pada')
                          .orderBy('r.bidding_ronde_urutan', 'asc')
                          .select('pt.paket_tahap_id', 'v.vendor_nama', 'r.bidding_ronde_label', 's.bidding_submission_harga')) as Record<
                          string,
                          unknown
                      >[])
                    : [],
            [],
        );
        for (const row of penawaran) {
            const harga = row.bidding_submission_harga != null && row.bidding_submission_harga !== '' ? String(row.bidding_submission_harga) : '';
            tambahBaris(
                tahap.find((t) => String(t.paket_tahap_id) === String(row.paket_tahap_id)),
                String(row.vendor_nama ?? ''),
                String(row.bidding_ronde_label ?? 'Penawaran'),
                harga,
            );
        }
    }

    const evaluasi = byKode('evaluasi');
    if (evaluasi && (await knex.schema.hasTable('evaluasi_hasil'))) {
        const list = await aman(
            async () =>
                (await knex('evaluasi_hasil as e')
                    .leftJoin('vendor as v', 'v.vendor_id', 'e.vendor_id')
                    .where('e.paket_id', paketId)
                    .orderBy('e.evaluasi_hasil_rank', 'asc')
                    .select('v.vendor_nama', 'e.evaluasi_hasil_nilai_akhir', 'e.evaluasi_hasil_rank')) as Record<string, unknown>[],
            [],
        );
        if (list.length) evaluasi.hasil = `${list.length} penyedia dinilai`;
        for (const row of list) {
            const rank = row.evaluasi_hasil_rank != null && row.evaluasi_hasil_rank !== '' ? `Peringkat ${row.evaluasi_hasil_rank}` : '';
            tambahBaris(evaluasi, String(row.vendor_nama ?? ''), row.evaluasi_hasil_nilai_akhir != null ? String(row.evaluasi_hasil_nilai_akhir) : '', rank);
        }
    }

    const negosiasi = byKode('klarifikasi_negosiasi');
    if (negosiasi && (await knex.schema.hasTable('negosiasi'))) {
        const list = await aman(
            async () =>
                (await knex('negosiasi as n')
                    .leftJoin('vendor as v', 'v.vendor_id', 'n.vendor_id')
                    .where('n.paket_id', paketId)
                    .orderBy('n.negosiasi_ronde', 'asc')
                    .select('v.vendor_nama', 'n.negosiasi_ronde', 'n.negosiasi_harga_akhir')) as Record<string, unknown>[],
            [],
        );
        if (list.length) negosiasi.hasil = `${list.length} putaran negosiasi`;
        for (const row of list) {
            tambahBaris(
                negosiasi,
                String(row.vendor_nama ?? ''),
                row.negosiasi_ronde != null ? `Putaran ${row.negosiasi_ronde}` : '',
                row.negosiasi_harga_akhir != null ? String(row.negosiasi_harga_akhir) : '',
            );
        }
    }

    const sanggah = byKode('masa_sanggah');
    if (sanggah && (await knex.schema.hasTable('sanggah'))) {
        const list = await aman(
            async () =>
                (await knex('sanggah as s')
                    .leftJoin('vendor as v', 'v.vendor_id', 's.vendor_id')
                    .where('s.paket_id', paketId)
                    .select('v.vendor_nama', 's.sanggah_status', 's.sanggah_alasan')) as Record<string, unknown>[],
            [],
        );
        if (list.length) sanggah.hasil = `${list.length} sanggah`;
        for (const row of list) {
            tambahBaris(sanggah, String(row.vendor_nama ?? ''), String(row.sanggah_status ?? ''), String(row.sanggah_alasan ?? ''));
        }
    }

    const penetapanTahap = byKode('penetapan_pemenang');
    if (penetapanTahap && (await knex.schema.hasTable('penetapan'))) {
        const row = await aman(async () => {
            let q = knex('penetapan as p')
                .leftJoin('vendor as v', 'v.vendor_id', 'p.vendor_id_pemenang')
                .where('p.paket_id', paketId)
                .whereNotNull('p.vendor_id_pemenang');
            if (await knex.schema.hasColumn('penetapan', 'penetapan_batal_pada')) q = q.whereNull('p.penetapan_batal_pada');
            return (await q.orderBy('p.created_at', 'desc').first('v.vendor_nama')) as Record<string, unknown> | undefined;
        }, undefined);
        const nama = String(row?.vendor_nama ?? '').trim();
        if (nama) {
            penetapanTahap.hasil = `Pemenang ${nama}`;
            tambahBaris(penetapanTahap, nama, 'Pemenang', '');
        }
    }

    const kontrakTahap = byKode('kontrak');
    if (kontrakTahap && (await knex.schema.hasTable('contract'))) {
        const row = await aman(
            async () =>
                (await knex('contract').where({ paket_id: paketId }).orderBy('created_at', 'desc').first('contract_nomor', 'contract_status')) as
                    | Record<string, unknown>
                    | undefined,
            undefined,
        );
        const nomor = String(row?.contract_nomor ?? '').trim();
        if (nomor) kontrakTahap.hasil = nomor;
        else if (row) kontrakTahap.hasil = 'Kontrak tercatat';
        if (row) tambahBaris(kontrakTahap, nomor || 'Kontrak', String(row.contract_status ?? ''), '');
    }
}

/**
 * Ringkasan hasil pengadaan. Tampil saat paket selesai, atau lebih awal bila penetapan, kontrak, atau evaluasi sudah ada.
 * Mengumpulkan pemenang, nilai akhir vs HPS, kontrak/PO, peringkat evaluasi, statistik peserta, dan durasi.
 */
async function loadPaketSummaryPengadaan(
    knex: Knex,
    paketId: string,
    paket: Record<string, unknown>,
    peserta: Record<string, unknown>[],
    tahap: Record<string, unknown>[],
): Promise<Record<string, unknown> | null> {
    const paketSelesai = String(paket.proc_req_status ?? paket.paket_status ?? '') === 'selesai';

    /** Jalankan query opsional; tabel/kolom bermasalah tidak boleh menggagalkan detail paket. */
    const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
        try {
            return await fn();
        } catch {
            return fallback;
        }
    };

    // Penetapan pemenang terbaru yang tidak dibatalkan.
    const penetapan = await safe(
        async () =>
            (await knex('penetapan as p')
                .leftJoin('vendor as v', 'v.vendor_id', 'p.vendor_id_pemenang')
                .where('p.paket_id', paketId)
                .whereNull('p.penetapan_batal_pada')
                .orderBy('p.created_at', 'desc')
                .first('p.*', 'v.vendor_nama', 'v.vendor_npwp')) as Record<string, unknown> | undefined,
        undefined,
    );
    const pemenangId = penetapan?.vendor_id_pemenang ? String(penetapan.vendor_id_pemenang) : null;

    // Kontrak terbaru paket (+ PO/SPK di bawahnya).
    const kontrak = await safe(
        async () =>
            (await knex('contract as k')
                .leftJoin('vendor as v', 'v.vendor_id', 'k.vendor_id')
                .where('k.paket_id', paketId)
                .orderBy('k.created_at', 'desc')
                .first('k.*', 'v.vendor_nama')) as Record<string, unknown> | undefined,
        undefined,
    );
    const po = kontrak
        ? await safe(
              async () =>
                  (await knex('po_spk')
                      .where({ contract_id: kontrak.contract_id })
                      .count({ jumlah: '*' })
                      .sum({ nominal: 'po_spk_nominal' })
                      .first()) as Record<string, unknown> | undefined,
              undefined,
          )
        : undefined;

    // Harga akhir hasil negosiasi pemenang (ronde terakhir).
    const negosiasi = pemenangId
        ? await safe(
              async () =>
                  (await knex('negosiasi')
                      .where({ paket_id: paketId, vendor_id: pemenangId })
                      .orderBy('negosiasi_ronde', 'desc')
                      .first('negosiasi_harga_akhir', 'negosiasi_ronde')) as Record<string, unknown> | undefined,
              undefined,
          )
        : undefined;

    // Peringkat evaluasi (10 teratas).
    const evaluasi = await safe(
        async () =>
            (await knex('evaluasi_hasil as e')
                .leftJoin('vendor as v', 'v.vendor_id', 'e.vendor_id')
                .where('e.paket_id', paketId)
                .orderBy('e.evaluasi_hasil_rank', 'asc')
                .limit(10)
                .select('e.vendor_id', 'v.vendor_nama', 'e.evaluasi_hasil_nilai_akhir', 'e.evaluasi_hasil_rank')) as Record<
                string,
                unknown
            >[],
        [],
    );

    // Jumlah penyedia yang benar-benar mengirim penawaran + jumlah sanggah.
    const menawar = await safe(
        async () => {
            const r = (await knex('bidding_submission as s')
                .join('bidding_ronde as r', 'r.bidding_ronde_id', 's.bidding_ronde_id')
                .join('paket_tahap as pt', 'pt.paket_tahap_id', 'r.paket_tahap_id')
                .where('pt.paket_id', paketId)
                .whereNotNull('s.bidding_submission_dikirim_pada')
                .countDistinct({ n: 's.vendor_id' })
                .first()) as Record<string, unknown> | undefined;
            return Number(r?.n ?? 0);
        },
        0,
    );
    const sanggah = await safe(
        async () => Number(((await knex('sanggah').where({ paket_id: paketId }).count({ n: '*' }).first()) as Record<string, unknown>)?.n ?? 0),
        0,
    );

    // Tanggal mulai (publish / dibuat) dan selesai dari riwayat status.
    const hist = await safe(
        async () =>
            (await knex('paket_status_history')
                .where({ paket_id: paketId })
                .whereIn('status_ke', ['published', 'selesai'])
                .orderBy('created_at', 'asc')
                .select('status_ke', 'created_at')) as Record<string, unknown>[],
        [],
    );
    const mulai = (hist.find((h) => h.status_ke === 'published')?.created_at ?? paket.created_at ?? null) as unknown;
    const selesaiRows = hist.filter((h) => h.status_ke === 'selesai');
    const selesai = (selesaiRows[selesaiRows.length - 1]?.created_at ?? paket.updated_at ?? null) as unknown;
    let durasiHari: number | null = null;
    if (mulai && selesai) {
        const d = Math.round((new Date(selesai as string).getTime() - new Date(mulai as string).getTime()) / 86_400_000);
        durasiHari = Number.isFinite(d) ? Math.max(0, d) : null;
    }

    // Nilai akhir: kontrak > harga akhir negosiasi; hemat = HPS - nilai akhir.
    const hps = numOrNull(paket.hps ?? paket.paket_hps);
    const nilaiAkhir = numOrNull(kontrak?.contract_nilai) ?? numOrNull(negosiasi?.negosiasi_harga_akhir);
    const hemat = hps != null && nilaiAkhir != null ? hps - nilaiAkhir : null;
    const hematPersen = hemat != null && hps ? Math.round((hemat / hps) * 1000) / 10 : null;
    if (!paketSelesai && !penetapan && !kontrak && evaluasi.length === 0) return null;

    return {
        sementara: !paketSelesai,
        selesai_pada: selesai,
        mulai_pada: mulai,
        durasi_hari: durasiHari,
        hps,
        nilai_akhir: nilaiAkhir,
        hemat,
        hemat_persen: hematPersen,
        pemenang: penetapan
            ? {
                  vendor_id: pemenangId,
                  vendor_nama: penetapan.vendor_nama ?? null,
                  vendor_npwp: penetapan.vendor_npwp ?? null,
                  tanggal: penetapan.penetapan_tanggal ?? null,
                  penetap_nama: penetapan.penetap_nama ?? null,
                  penetap_jabatan: penetapan.penetap_jabatan ?? null,
                  catatan: penetapan.penetapan_catatan ?? null,
              }
            : null,
        kontrak: kontrak
            ? {
                  nomor: kontrak.contract_nomor ?? null,
                  nilai: numOrNull(kontrak.contract_nilai),
                  mulai: kontrak.contract_mulai ?? null,
                  selesai: kontrak.contract_selesai ?? null,
                  status: kontrak.contract_status ?? null,
                  vendor_nama: kontrak.vendor_nama ?? null,
                  po_jumlah: Number(po?.jumlah ?? 0),
                  po_nominal: numOrNull(po?.nominal),
              }
            : null,
        evaluasi: evaluasi.map((e) => ({
            vendor_id: e.vendor_id,
            vendor_nama: e.vendor_nama ?? null,
            nilai_akhir: numOrNull(e.evaluasi_hasil_nilai_akhir),
            rank: numOrNull(e.evaluasi_hasil_rank),
            pemenang: pemenangId != null && String(e.vendor_id) === pemenangId,
        })),
        statistik: {
            diundang: peserta.filter((p) => p.diundang).length,
            mendaftar: peserta.filter((p) => p.mendaftar).length,
            menawar,
            sanggah,
            tahap_total: tahap.length,
            tahap_selesai: tahap.filter((t) => ['closed', 'skipped'].includes(String(t.paket_tahap_status ?? ''))).length,
        },
    };
}

/** Detail ProcReq + item/sumber + anak + timeline approval + aktivitas. */
export async function procReqGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const id = requireUuid(params.proc_req_id);
    let row = await fetchProcReq(knex, instansiId, id);
    row = await promoteScheduledIfDue(knex, ctx, instansiId, row);
    row = await syncProcReqApproval(knex, ctx as unknown as EprocCtx, instansiId, row);

    const metode = row.metode_id
        ? await knex(MD_TABLE.metode).where({ metode_id: row.metode_id, instansi_id: instansiId }).first('metode_nama', 'metode_kode')
        : null;
    const jenis = row.jenis_pengadaan_id && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan))
        ? await knex(MD_TABLE.jenisPengadaan)
              .where({ jenis_pengadaan_id: row.jenis_pengadaan_id, instansi_id: instansiId })
              .first('jenis_pengadaan_nama')
        : null;
    const org = row.organisasi_id
        ? await knex(STR_TABLE.organisasi).where({ organisasi_id: row.organisasi_id, instansi_id: instansiId }).first('organisasi_nama')
        : null;

    // Item + sumber (PR: nomor/judul PR + total & sisa; RUP: kode/nama paket).
    const items = (await knex('paket_item').where({ paket_id: id }).orderBy('urutan', 'asc')) as Record<string, unknown>[];
    const itemIds = items.map((i) => String(i.paket_item_id));
    const sources = itemIds.length
        ? ((await knex('paket_item_source as s')
              .leftJoin('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
              .leftJoin('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
              .leftJoin('request as r', 'r.request_id', 'l.request_id')
              .leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
              .leftJoin('plan_item as pi', 'pi.plan_item_id', 's.plan_item_id')
              .whereIn('s.paket_item_id', itemIds)
              .select(
                  's.*',
                  'li.request_lingkup_item_nama as sumber_item_nama',
                  'li.request_lingkup_item_qty as sumber_item_qty',
                  'r.request_id',
                  'r.request_nomor',
                  'r.request_judul',
                  'org.organisasi_nama as unit_nama',
                  'pi.plan_item_kode',
                  'pi.plan_item_nama',
              )) as Record<string, unknown>[])
        : [];
    const itemsOut = items.map((it) => {
        const idItem = String(it.paket_item_id);
        return {
            ...it,
            proc_req_item_id: idItem,
            proc_req_id: id,
            sources: sources
                .filter((s) => String(s.paket_item_id) === idItem)
                .map((s) => ({ ...s, proc_req_item_id: idItem })),
        };
    });

    const tahapRaw = (await knex('paket_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.paket_id', id)
        .orderBy('t.paket_tahap_urutan', 'asc')
        .select('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown>[];
    const tahap = tahapRaw.map((t) => ({
        ...t,
        urutan: t.paket_tahap_urutan,
        mulai: t.paket_tahap_mulai,
        selesai: t.paket_tahap_selesai,
        keterangan: t.paket_tahap_keterangan,
        wajib: t.paket_tahap_wajib,
        proc_req_id: id,
    }));
    await isiHasilTahap(knex, id, tahap as Record<string, unknown>[]);
    const persyaratan = await knex('paket_persyaratan').where({ paket_id: id }).orderBy('urutan', 'asc');
    const dokumenRaw = (await knex('paket_dokumen').where({ paket_id: id }).orderBy('created_at', 'asc')) as Record<
        string,
        unknown
    >[];
    const dokumen = dokumenRaw.map((d) => ({
        ...d,
        proc_req_dokumen_id: d.paket_dokumen_id,
        proc_req_id: id,
        jenis: d.paket_dokumen_label || d.paket_dokumen_jenis,
        nomor: d.paket_dokumen_nomor,
        nama: d.paket_dokumen_nama,
        versi: d.paket_dokumen_versi ?? 1,
        tanggal: d.paket_dokumen_tanggal,
        url: d.paket_dokumen_url,
        publik: d.paket_dokumen_publik,
        akses: d.paket_dokumen_akses,
    }));
    // Tim + jabatan utama (user_jabatan is_primary) untuk tampilan profil.
    const timRaw = (await knex('paket_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where('t.paket_id', id)
        .orderByRaw(`CASE WHEN t.peran = 'pengadaan' THEN 0 ELSE 1 END`)
        .orderBy('u.nama', 'asc')
        .select('t.*', 'u.nama', 'u.username')) as Record<string, unknown>[];
    const timUserIds = [...new Set(timRaw.map((r) => String(r.user_id ?? '')).filter(Boolean))];
    /** jabatan utama per user_id. */
    const jabatanByUser = new Map<string, { jabatan: string | null; organisasi_nama: string | null }>();
    if (timUserIds.length > 0 && (await knex.schema.hasTable(STR_TABLE.userJabatan))) {
        const jabRows = (await knex(`${STR_TABLE.userJabatan} as uj`)
            .innerJoin(`${STR_TABLE.jabatan} as j`, 'j.jabatan_id', 'uj.jabatan_id')
            .leftJoin(`${STR_TABLE.organisasi} as o`, 'o.organisasi_id', 'uj.organisasi_id')
            .whereIn('uj.user_id', timUserIds)
            .where('uj.active', 1)
            .where('j.active', 1)
            .orderBy('uj.is_primary', 'desc')
            .orderBy('uj.user_jabatan_id', 'desc')
            .select(
                'uj.user_id',
                'uj.is_primary',
                knex.raw('COALESCE(uj.jabatan_nama, j.jabatan_nama) AS jabatan'),
                knex.raw('COALESCE(uj.organisasi_nama, o.organisasi_nama) AS organisasi_nama'),
            )) as Record<string, unknown>[];
        for (const jr of jabRows) {
            const uid = String(jr.user_id ?? '');
            if (!uid || jabatanByUser.has(uid)) continue;
            jabatanByUser.set(uid, {
                jabatan: jr.jabatan != null ? String(jr.jabatan) : null,
                organisasi_nama: jr.organisasi_nama != null ? String(jr.organisasi_nama) : null,
            });
        }
    }
    const tim = timRaw.map((r) => {
        const uid = String(r.user_id ?? '');
        const j = jabatanByUser.get(uid);
        return {
            ...r,
            proc_req_tim_id: r.paket_tim_id,
            pic_utama: String(r.peran ?? '') === 'pengadaan',
            jabatan: j?.jabatan ?? null,
            organisasi_nama: j?.organisasi_nama ?? null,
        };
    });
    const vendors = await knex('paket_vendor as v')
        .leftJoin('vendor as vd', 'vd.vendor_id', 'v.vendor_id')
        .where('v.paket_id', id)
        .select('v.*', 'vd.vendor_nama', 'vd.vendor_npwp');
    const peserta = await loadPaketVendorPeserta(knex, id, vendors as Record<string, unknown>[]);
    const history = await knex('paket_status_history').where({ paket_id: id }).orderBy('created_at', 'desc').limit(20);
    const summaryPengadaan = await loadPaketSummaryPengadaan(knex, id, row as Record<string, unknown>, peserta, tahap as Record<string, unknown>[]);

    const approval = await loadProcReqApprovalTimeline(knex, instansiId, id);
    const aktivitas = await loadProcReqAktivitas(knex, instansiId, id, approval.steps);

    /** Ruang lingkup + assignment item (mode multi). */
    let lingkup: Record<string, unknown>[] = [];
    if (await knex.schema.hasTable('paket_lingkup')) {
        const lingkupRows = (await knex('paket_lingkup')
            .where({ paket_id: id })
            .orderBy('urutan', 'asc')) as Record<string, unknown>[];
        /** Nama jenis pengadaan per id (label detail). */
        const jenisNamaById = new Map<string, string>();
        const jenisIds = [
            ...new Set(
                lingkupRows
                    .map((L) => (L.jenis_pengadaan_id != null ? String(L.jenis_pengadaan_id) : ''))
                    .filter(Boolean),
            ),
        ];
        if (jenisIds.length && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan))) {
            const jn = (await knex(MD_TABLE.jenisPengadaan)
                .whereIn('jenis_pengadaan_id', jenisIds)
                .select('jenis_pengadaan_id', 'jenis_pengadaan_nama')) as Record<string, unknown>[];
            for (const j of jn) {
                jenisNamaById.set(String(j.jenis_pengadaan_id), String(j.jenis_pengadaan_nama ?? ''));
            }
        }
        lingkup = lingkupRows.map((L) => {
            const lid = String(L.paket_lingkup_id);
            const jid = L.jenis_pengadaan_id != null ? String(L.jenis_pengadaan_id) : '';
            const itemKeys = items
                .filter((it) => String(it.paket_lingkup_id ?? '') === lid)
                .map((it) => String(it.paket_item_id));
            return {
                paket_lingkup_id: lid,
                nama: L.paket_lingkup_nama ?? '',
                jenis_pengadaan_id: L.jenis_pengadaan_id ?? null,
                jenis_pengadaan_nama: jid ? (jenisNamaById.get(jid) || null) : null,
                jenis_kontrak: L.jenis_kontrak ?? null,
                skema_pengikatan: L.skema_pengikatan === 'spk' ? 'spk' : 'po',
                urutan: L.urutan,
                item_keys: itemKeys,
                item_count: itemKeys.length,
            };
        });
    }

    return {
        ...row,
        metode_nama: (metode as { metode_nama?: string } | null)?.metode_nama ?? null,
        metode_kode: (metode as { metode_kode?: string } | null)?.metode_kode ?? null,
        pakai_publikasi: row.pakai_publikasi === true,
        jenis_pengadaan_nama: (jenis as { jenis_pengadaan_nama?: string } | null)?.jenis_pengadaan_nama ?? null,
        unit_nama: (org as { organisasi_nama?: string } | null)?.organisasi_nama ?? null,
        items: itemsOut,
        lingkup,
        tahap,
        persyaratan,
        dokumen,
        tim,
        vendors,
        peserta,
        summary_pengadaan: summaryPengadaan,
        history,
        approval,
        aktivitas,
    };
}

/** Isi organisasi_id + kode unit dari payload atau jabatan utama pembuat. */
async function resolveOrganisasi(
    knex: Knex,
    ctx: Ctx,
    scopeInstansiId: string,
    params: Params,
): Promise<{ organisasi_id: string | null; unit_id: string | null }> {
    let orgId = parseOptionalUuid(params.organisasi_id);
    if (!orgId) {
        try {
            const struktur = await getStrukturUserContext(knex, { user_id: ctx.userId, flag: 'primary' });
            orgId = struktur.organisasi_id ?? null;
        } catch {
            orgId = null;
        }
    }
    if (!orgId) {
        return { organisasi_id: null, unit_id: null };
    }
    const org = await knex(STR_TABLE.organisasi)
        .where({ organisasi_id: orgId, instansi_id: scopeInstansiId })
        .first('organisasi_id', 'organisasi_kode');
    if (!org) {
        throw errValidate('Unit kerja tidak ditemukan.');
    }
    return { organisasi_id: String(org.organisasi_id), unit_id: org.organisasi_kode != null ? String(org.organisasi_kode) : null };
}

/**
 * Izinkan ubah: user (draft/revisi/disetujui) atau superadmin + `proc_req_update_published` (pasca-publish).
 */
async function assertMayEditProcReq(ctx: Ctx, status: unknown): Promise<void> {
    if (isProcReqPublishedLocked(status)) {
        await ctx.authorize(ctx.moduleId, PROC_REQ_ACTION_UPDATE_PUBLISHED);
        return;
    }
    assertProcReqEditable(status);
}

/** Simpan paket (ex-ProcReq): header + item/sumber + anak, satu transaksi. */
async function saveProcReq(knex: Knex, ctx: Ctx, params: Params, mode: 'insert' | 'update') {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const existing = mode === 'update' ? await fetchProcReq(knex, instansiId, requireUuid(params.proc_req_id)) : null;
    if (existing) {
        await assertMayEditProcReq(ctx, existing.proc_req_status);
    }
    const pola = existing ? parsePola(existing.proc_req_pola) : parsePola(params.proc_req_pola);
    if (existing && params.proc_req_pola !== undefined && parsePola(params.proc_req_pola) !== pola) {
        throw errValidate(PROC_REQ_MSG.POLA_LOCKED);
    }
    const judul = requireText(params.proc_req_judul, PROC_REQ_MSG.JUDUL_REQUIRED);
    const items = parseItems(params.items);

    const metodeId = parseOptionalUuid(params.metode_id);
    const metodeRow = metodeId
        ? ((await knex(MD_TABLE.metode).where({ metode_id: metodeId, instansi_id: instansiId }).first('metode_kode')) as
              | { metode_kode?: string }
              | undefined)
        : undefined;
    if (metodeId && !metodeRow) {
        throw errValidate(PROC_REQ_MSG.METODE_REQUIRED);
    }
    const metodeKode = String(metodeRow?.metode_kode ?? '');
    const nilaiKlien = params.pakai_publikasi === true || params.pakai_publikasi === 'true' || params.pakai_publikasi === 1;
    const pakai = pakaiPublikasiEfektif(metodeKode, nilaiKlien);
    if (existing && (await knex.schema.hasColumn('paket', 'pakai_publikasi'))) {
        const tahapPeng = (await knex('paket_tahap as t')
            .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
            .where('t.paket_id', String(existing.proc_req_id))
            .whereRaw(`LOWER(COALESCE(mt.tahap_kode, '')) = 'pengumuman'`)
            .first('t.paket_tahap_status')) as { paket_tahap_status?: string } | undefined;
        const peng = (await knex('paket_pengumuman').where({ paket_id: String(existing.proc_req_id) }).first('pengumuman_status', 'pengumuman_diterbitkan_pada')) as
            | { pengumuman_status?: string; pengumuman_diterbitkan_pada?: unknown }
            | undefined;
        const alasan = alasanUbahSaklar({
            metodeKode,
            nilaiLama: existing.pakai_publikasi === true,
            nilaiBaru: nilaiKlien,
            tahapStatus: tahapPeng?.paket_tahap_status ?? null,
            pengumumanStatus: peng?.pengumuman_status ?? null,
            diterbitkanPada: peng?.pengumuman_diterbitkan_pada ?? null,
        });
        if (alasan) throw errValidate(alasan);
    }
    const org = await resolveOrganisasi(knex, ctx, instansiId, params);
    const tahun =
        Number.isInteger(Number(params.tahun_anggaran)) && Number(params.tahun_anggaran) > 0
            ? Number(params.tahun_anggaran)
            : new Date().getFullYear();

    const tahapIn = (Array.isArray(params.tahap) ? params.tahap : []) as Record<string, unknown>[];
    const syaratIn = (Array.isArray(params.persyaratan) ? params.persyaratan : []) as Record<string, unknown>[];
    const dokIn = (Array.isArray(params.dokumen) ? params.dokumen : []) as Record<string, unknown>[];
    const timIn = (Array.isArray(params.tim) ? params.tim : []) as Record<string, unknown>[];
    const vendorIds = [...new Set((Array.isArray(params.vendor_ids) ? params.vendor_ids : []).map((v) => requireUuid(v)))];
    if (vendorIds.length > 0) {
        const aktif = await knex('vendor')
            .where({ instansi_id: instansiId, vendor_status: 'active' })
            .whereIn('vendor_id', vendorIds)
            .count({ c: '*' })
            .first();
        if (countNum(aktif as Record<string, unknown> | undefined) !== vendorIds.length) {
            throw errValidate(PROC_REQ_MSG.VENDOR_TIDAK_AKTIF);
        }
    }

    const procReqId = existing ? String(existing.proc_req_id) : randomUUID();
    const rawPri = String(params.proc_req_prioritas ?? '').trim();
    const header: Record<string, unknown> = {
        paket_judul: judul,
        paket_pola: pola,
        organisasi_id: org.organisasi_id,
        unit_id: org.unit_id,
        tahun_anggaran: tahun,
        metode_id: metodeId,
        jenis_pengadaan_id: parseOptionalUuid(params.jenis_pengadaan_id),
        paket_pagu: optNumber(params.pagu),
        paket_tkdn: optNumber(params.tkdn),
        klasifikasi_usaha: textList(params.klasifikasi_usaha),
        aanwijzing_batas: optText(params.aanwijzing_batas),
        paket_deskripsi: optText(params.proc_req_deskripsi),
        kategori: optText(params.kategori),
        jenis_kontrak: optText(params.jenis_kontrak),
        lokasi: optText(params.lokasi),
        sumber_anggaran: optText(params.sumber_anggaran),
        kode_anggaran: optText(params.kode_anggaran),
        paket_hps_keterangan: optText(params.hps_keterangan),
        paket_catatan: optText(params.proc_req_catatan),
        paket_prioritas: rawPri && PRIORITAS_VALUES.has(rawPri) ? rawPri : null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (await knex.schema.hasColumn('paket', 'pakai_publikasi')) {
        header.pakai_publikasi = pakai;
    }
    stampPaketWorkContext(header, work);
    // Struktur ruang lingkup (satu | multi) — kolom opsional skrip 280.
    const strukturLingkup =
        String(params.struktur_lingkup ?? '').trim().toLowerCase() === 'multi' ? 'multi' : 'satu';
    if (await knex.schema.hasColumn('paket', 'paket_struktur_lingkup')) {
        header.paket_struktur_lingkup = strukturLingkup;
    }
    const lingkupIn = strukturLingkup === 'multi' ? parseLingkupList(params.lingkup) : [];
    if (strukturLingkup === 'multi') {
        if (lingkupIn.length === 0) {
            throw errValidate('Minimal satu ruang lingkup wajib diisi.');
        }
        for (const [i, L] of lingkupIn.entries()) {
            if (!L.jenis_pengadaan_id) {
                throw errValidate(`Jenis pengadaan pada ruang lingkup #${i + 1} wajib dipilih.`);
            }
        }
        const seenKeys = new Set<string>();
        for (const L of lingkupIn) {
            for (const k of L.item_keys) {
                if (seenKeys.has(k)) {
                    throw errValidate('Satu item kebutuhan hanya boleh masuk ke satu ruang lingkup.');
                }
                seenKeys.add(k);
            }
        }
        // Sinkron header dari lingkup pertama agar list/detail lama tetap terisi.
        if (lingkupIn[0]?.jenis_pengadaan_id) {
            header.jenis_pengadaan_id = lingkupIn[0].jenis_pengadaan_id;
        }
        if (lingkupIn[0]?.jenis_kontrak) {
            header.jenis_kontrak = lingkupIn[0].jenis_kontrak;
        }
    }
    const detailPatch: Record<string, unknown> = {
        paket_tanggal_mulai: parseOptionalDate(params.tgl_mulai),
        paket_tanggal_selesai: parseOptionalDate(params.tgl_selesai),
        paket_tanggal_publish: parseOptionalDate(params.tgl_publish),
        paket_kbli: textList(params.kbli),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    try {
        await knex.transaction(async (trx) => {
            await validateAndLockSources(trx, instansiId, pola, items, existing ? procReqId : null);
            const itemRows = items.map((it, idx) => {
                const qty =
                    it.sources.length > 0
                        ? it.sources.reduce((a, s) => a + Number(s.qty_alokasi), 0)
                        : Number(it.qty ?? 0);
                return { it, idx, qty, subtotal: computeItemSubtotal(qty, it.harga_satuan) };
            });
            header.paket_hps = roundMoney2(itemRows.reduce((a, r) => a + r.subtotal, 0));

            if (existing) {
                await trx('paket').where({ paket_id: procReqId, instansi_id: instansiId }).update(header);
                const hasDetail = await trx('paket_detail').where({ paket_id: procReqId }).first();
                if (hasDetail) {
                    await trx('paket_detail').where({ paket_id: procReqId }).update(detailPatch);
                } else {
                    await trx('paket_detail').insert({
                        paket_id: procReqId,
                        ...detailPatch,
                        created_by: ctx.userId,
                    });
                }
                await trx('paket_item').where({ paket_id: procReqId }).del();
                if (await trx.schema.hasTable('paket_lingkup')) {
                    await trx('paket_lingkup').where({ paket_id: procReqId }).del();
                }
                for (const t of ['paket_tahap', 'paket_persyaratan', 'paket_dokumen', 'paket_tim', 'paket_vendor']) {
                    await trx(t).where({ paket_id: procReqId }).del();
                }
            } else {
                const nomor = await nextProcReqNomor(trx, instansiId, tahun);
                await trx('paket').insert({
                    ...header,
                    paket_id: procReqId,
                    paket_kode: nomor,
                    paket_status: 'draft',
                    paket_tender_ke: 1,
                    created_by: ctx.userId,
                    created_at: trx.fn.now(),
                });
                await trx('paket_detail').insert({
                    paket_id: procReqId,
                    ...detailPatch,
                    created_by: ctx.userId,
                    created_at: trx.fn.now(),
                });
                await writeHistory(trx, tenantId, procReqId, null, 'draft', ctx.userId);
            }

            /** client_key item → paket_lingkup_id (mode multi). */
            const keyToLingkupId = new Map<string, string>();
            const hasLingkupTable = await trx.schema.hasTable('paket_lingkup');
            if (strukturLingkup === 'multi' && hasLingkupTable) {
                let lu = 0;
                for (const L of lingkupIn) {
                    lu += 1;
                    const lingkupId = randomUUID();
                    await trx('paket_lingkup').insert({
                        paket_lingkup_id: lingkupId,
                        paket_id: procReqId,
                        paket_lingkup_nama: L.nama,
                        jenis_pengadaan_id: L.jenis_pengadaan_id,
                        jenis_kontrak: L.jenis_kontrak,
                        skema_pengikatan: L.skema_pengikatan,
                        urutan: lu,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                        created_at: trx.fn.now(),
                        updated_at: trx.fn.now(),
                    });
                    for (const k of L.item_keys) {
                        keyToLingkupId.set(k, lingkupId);
                    }
                }
            }

            const hasProcMdItemCol = await trx.schema.hasColumn('paket_item', 'item_id');
            const hasLingkupCol = await trx.schema.hasColumn('paket_item', 'paket_lingkup_id');
            for (const r of itemRows) {
                const itemId = randomUUID();
                const fallbackKey = `idx:${r.idx}`;
                const ckey = r.it.client_key || fallbackKey;
                const lingkupId = keyToLingkupId.get(ckey) ?? null;
                const procItemRow: Record<string, unknown> = {
                    paket_item_id: itemId,
                    paket_id: procReqId,
                    nama: r.it.nama,
                    spesifikasi: r.it.spesifikasi,
                    qty: r.qty,
                    satuan: r.it.satuan,
                    harga_satuan: r.it.harga_satuan,
                    subtotal: r.subtotal,
                    urutan: r.idx + 1,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                };
                if (hasProcMdItemCol) procItemRow.item_id = r.it.item_id;
                if (hasLingkupCol) procItemRow.paket_lingkup_id = lingkupId;
                await trx('paket_item').insert(procItemRow);
                for (const s of r.it.sources) {
                    await trx('paket_item_source').insert({
                        paket_item_id: itemId,
                        request_lingkup_item_id: s.request_lingkup_item_id,
                        plan_item_id: s.plan_item_id,
                        qty_alokasi: s.qty_alokasi,
                        nilai_alokasi: computeItemSubtotal(s.qty_alokasi, r.it.harga_satuan),
                        created_by: ctx.userId,
                    });
                }
            }
            let urut = 0;
            for (const t of tahapIn) {
                urut += 1;
                await trx('paket_tahap').insert({
                    paket_id: procReqId,
                    tahap_id: requireUuid(t.tahap_id),
                    paket_tahap_urutan: urut,
                    paket_tahap_status: 'pending',
                    paket_tahap_mulai: optText(t.mulai),
                    paket_tahap_selesai: optText(t.selesai),
                    paket_tahap_keterangan: optText(t.keterangan),
                    paket_tahap_wajib: t.wajib === true,
                    created_by: ctx.userId,
                });
            }
            urut = 0;
            for (const s of syaratIn) {
                const nama = optText(s.nama);
                if (!nama) continue;
                urut += 1;
                await trx('paket_persyaratan').insert({
                    paket_id: procReqId,
                    nama,
                    wajib: s.wajib === true,
                    dipilih: s.dipilih !== false,
                    keterangan: optText(s.keterangan),
                    urutan: urut,
                    created_by: ctx.userId,
                });
            }
            const hasAksesCol = await trx.schema.hasColumn('paket_dokumen', 'paket_dokumen_akses');
            for (const d of dokIn) {
                const jenisDok = optText(d.jenis);
                const urlDok = optText(d.url);
                if (!jenisDok || !urlDok) continue;
                const akses = normalizeProcReqDokumenAkses(d.akses, d.publik);
                const rowDok: Record<string, unknown> = {
                    paket_id: procReqId,
                    paket_dokumen_jenis: 'lainnya',
                    paket_dokumen_label: jenisDok,
                    paket_dokumen_versi: 1,
                    paket_dokumen_nomor: optText(d.nomor),
                    paket_dokumen_nama: optText(d.nama),
                    paket_dokumen_tanggal: parseOptionalDate(d.tanggal),
                    paket_dokumen_url: urlDok,
                    paket_dokumen_publik: akses === 'vendor' || akses === 'publish',
                    paket_dokumen_rahasia: false,
                    created_by: ctx.userId,
                };
                if (hasAksesCol) rowDok.paket_dokumen_akses = akses;
                await trx('paket_dokumen').insert(rowDok);
            }
            const seenTim = new Set<string>();
            for (const t of timIn) {
                const uid = optText(t.user_id);
                const peran = String(t.peran ?? '') === 'user' ? 'user' : 'pengadaan';
                if (!uid || seenTim.has(`${uid}:${peran}`)) continue;
                seenTim.add(`${uid}:${peran}`);
                await trx('paket_tim').insert({
                    paket_id: procReqId,
                    user_id: uid,
                    peran,
                    created_by: ctx.userId,
                });
            }
            for (const vid of vendorIds) {
                await trx('paket_vendor').insert({
                    paket_id: procReqId,
                    vendor_id: vid,
                    created_by: ctx.userId,
                });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, instansiId, procReqId, mode, existing, { ...header, items: items.length });
    const saved = await fetchProcReq(knex, instansiId, procReqId);
    return {
        result: { ok: true, proc_req_id: procReqId, proc_req_nomor: saved.proc_req_nomor },
        message: mode === 'insert' ? 'Draft paket pengadaan dibuat.' : 'Paket pengadaan diperbarui.',
    };
}

/** Buat draft ProcReq. */
export function procReqInsert(knex: Knex, ctx: Ctx, params: Params) {
    return saveProcReq(knex, ctx, params, 'insert');
}

/** Ubah paket (user: draft/revisi/disetujui; published+: butuh `proc_req_update_published`). */
export function procReqUpdate(knex: Knex, ctx: Ctx, params: Params) {
    return saveProcReq(knex, ctx, params, 'update');
}

/** Ajukan review: cek kelengkapan + validasi ulang sumber → startApproval → status pending. */
export async function procReqSubmit(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const id = requireUuid(params.proc_req_id);
    const row = await fetchProcReq(knex, instansiId, id);
    assertProcReqSubmittable(row.proc_req_status);
    assertTransition(row.proc_req_status, 'pending');

    const countOf = async (table: string): Promise<number> =>
        countNum((await knex(table).where({ paket_id: id }).count({ c: '*' }).first()) as Record<string, unknown> | undefined);
    const itemCount = await countOf('paket_item');
    const missing = missingForSubmit({
        judul: row.proc_req_judul,
        metodeId: row.metode_id,
        itemCount,
        hps: row.hps,
        jumlahVendor: await countOf('paket_vendor'),
        jumlahTahap: await countOf('paket_tahap'),
    });
    if (missing.length > 0) {
        throw errValidate(`${PROC_REQ_MSG.SUBMIT_INCOMPLETE}: ${missing.join(', ')}.`);
    }

    try {
        await knex.transaction(async (trx) => {
            // Validasi ulang alokasi (PR/RUP mungkin berubah sejak draft disimpan).
            const itemRows = (await trx('paket_item').where({ paket_id: id }).orderBy('urutan', 'asc')) as Record<string, unknown>[];
            const srcRows = (await trx('paket_item_source').whereIn('paket_item_id', itemRows.map((i) => String(i.paket_item_id)))) as Record<string, unknown>[];
            const items: ItemInput[] = itemRows.map((i) => {
                const sources = srcRows
                    .filter((s) => String(s.paket_item_id) === String(i.paket_item_id))
                    .map((s) => ({
                        request_lingkup_item_id: (s.request_lingkup_item_id as string | null) ?? null,
                        plan_item_id: (s.plan_item_id as string | null) ?? null,
                        qty_alokasi: Number(s.qty_alokasi),
                    }))
                    .filter((s) => s.request_lingkup_item_id || s.plan_item_id);
                const qtyRaw = Number(i.qty);
                const qty = sources.length === 0 && Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : null;
                const clientKey = String(i._key ?? i.client_key ?? '').trim();
                return {
                    item_id: parseOptionalUuid(i.item_id),
                    client_key: clientKey || null,
                    nama: String(i.nama),
                    spesifikasi: i.spesifikasi != null ? String(i.spesifikasi) : null,
                    satuan: i.satuan != null ? String(i.satuan) : null,
                    harga_satuan: Number(i.harga_satuan),
                    qty,
                    sources,
                };
            });
            await validateAndLockSources(trx, instansiId, parsePola(row.proc_req_pola), items, id);

            await startApproval(trx, ctx as unknown as EprocCtx, {
                tipeDokumen: PROC_REQ_TIPE_DOKUMEN,
                dokumenId: id,
                nilai: Number(row.hps),
                snapshot: {
                    paket_id: id,
                    paket_kode: row.proc_req_nomor ?? null,
                    paket_judul: row.proc_req_judul,
                    paket_pola: row.proc_req_pola,
                    hps: Number(row.hps),
                    unit_id: row.unit_id ?? null,
                },
            });
            await trx('paket').where({ paket_id: id, instansi_id: instansiId }).update({
                paket_status: 'pending',
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
            await writeHistory(trx, tenantId, id, String(row.proc_req_status), 'pending', ctx.userId);
        });
    } catch (err) {
        const msg = String((err as { message?: string })?.message ?? err ?? '');
        if (msg.includes('matrix approval tidak ditemukan') || msg.includes('level approval tidak ditemukan')) {
            throw errValidate('Alur review paket belum diatur. Hubungi administrator.');
        }
        try {
            mapApprovalMatrixError(err);
        } catch (mapped) {
            throw mapped;
        }
    }
    await audit(knex, ctx, instansiId, id, 'submit', row, { paket_status: 'pending' });
    return { result: { ok: true, proc_req_id: id, proc_req_status: 'pending' }, message: 'Paket diajukan untuk review.' };
}

/** Hapus ProcReq (draft/dikembalikan/ditolak); anak ikut terhapus lewat CASCADE. */
export async function procReqDelete(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const id = requireUuid(params.proc_req_id);
    const row = await fetchProcReq(knex, instansiId, id);
    assertProcReqDeletable(row.proc_req_status);
    await knex('paket').where({ paket_id: id, instansi_id: instansiId }).del();
    await audit(knex, ctx, instansiId, id, 'delete', row, null);
    return { result: { ok: true }, message: 'Procurement Request dihapus.' };
}

/** Batalkan ProcReq disetujui (alasan wajib); alokasi sumber dilepas karena status dibatalkan. */
export async function procReqCancel(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const id = requireUuid(params.proc_req_id);
    const alasan = requireText(params.alasan, PROC_REQ_MSG.ALASAN_BATAL);
    const row = await fetchProcReq(knex, instansiId, id);
    assertProcReqCancellable(row.proc_req_status);
    assertTransition(row.proc_req_status, 'dibatalkan');
    await knex.transaction(async (trx) => {
        await trx('paket').where({ paket_id: id, instansi_id: instansiId }).update({
            paket_status: 'dibatalkan',
            paket_catatan: alasan,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        await writeHistory(trx, tenantId, id, String(row.proc_req_status), 'dibatalkan', ctx.userId, alasan);
    });
    await audit(knex, ctx, instansiId, id, 'cancel', row, { paket_status: 'dibatalkan', alasan });
    return { result: { ok: true, paket_status: 'dibatalkan' }, message: 'Procurement Request dibatalkan.' };
}

/**
 * Umumkan paket disetujui.
 * - `mode=langsung`: status → published, tanggal publish = sekarang.
 * - `mode=terjadwal`: tetap disetujui; simpan `tgl_publish` masa depan; naik otomatis saat list/get setelah waktu tiba.
 */
export async function procReqPublish(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const id = requireUuid(params.proc_req_id);
    const mode = parsePublishMode(params.mode);
    const row = await fetchProcReq(knex, instansiId, id);
    assertProcReqPublishable(row.proc_req_status);

    if (mode === 'langsung') {
        await applyPublishNow(knex, ctx, instansiId, id, row);
        return {
            result: { ok: true, proc_req_id: id, proc_req_status: 'published', mode },
            message: 'Paket diumumkan.',
        };
    }

    const at = parsePublishAt(params.tgl_publish);
    if (at.getTime() <= Date.now()) {
        throw errValidate(PROC_REQ_MSG.JADWAL_PAST);
    }
    await knex.transaction(async (trx) => {
        await upsertPaketTanggalPublish(trx, tenantId, id, at, ctx.userId, false);
        await trx('paket').where({ paket_id: id, instansi_id: instansiId }).update({
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
    });
    await audit(knex, ctx, instansiId, id, 'publish_schedule', row, {
        mode: 'terjadwal',
        tgl_publish: at.toISOString(),
    });
    return {
        result: {
            ok: true,
            proc_req_id: id,
            proc_req_status: 'disetujui',
            mode,
            tgl_publish: at.toISOString(),
        },
        message: 'Pengumuman dijadwalkan.',
    };
}

// ============================================================
// PICKLIST (modul daftar & form)
// ============================================================

/** PR disetujui + total qty, alokasi aktif, dan sisa (status turunan) untuk pola B/C. */
export async function procReqRequestPicklist(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'request');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    const excludeId = parseOptionalUuid(params.exclude_paket_id ?? params.exclude_proc_req_id);
    if (!(await knex.schema.hasTable(STR_TABLE.organisasi))) {
        return [];
    }
    let q = joinRequestAtTenant(knex, instansiId).where({ 'r.request_status': 'disetujui' });
    q = applyKeywordIlike(q, keyword, ['r.request_judul', 'r.request_nomor']);
    const rows = (await q
        .orderBy('r.updated_at', 'desc')
        .limit(100)
        .select(
            'r.request_id',
            'r.request_nomor',
            'r.request_judul',
            'r.request_hps',
            'r.request_sumber_anggaran',
            'r.request_deskripsi',
            'r.request_kategori',
            'r.request_lokasi',
            'r.request_pagu',
            'r.request_tanggal',
            'r.metode_id',
            'r.jenis_pengadaan_id',
            ...(await knex.schema.hasColumn('request', 'organisasi_id') ? ['r.organisasi_id'] : []),
            'org.organisasi_kode as unit_id',
        )) as Record<string, unknown>[];
    if (rows.length === 0) {
        return [];
    }
    const ids = rows.map((r) => String(r.request_id));
    const items = (await knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .whereIn('l.request_id', ids)
        .select('li.request_lingkup_item_id as id', 'li.request_lingkup_item_qty as qty', 'l.request_id')) as Record<string, unknown>[];
    const alok = await alokasiAktif(knex, instansiId, 'pr', items.map((i) => String(i.id)), excludeId);
    // PR tanpa rincian item tidak berguna untuk dialokasikan, jadi disembunyikan.
    return rows
        .filter((r) => items.some((i) => String(i.request_id) === String(r.request_id)))
        .map((r) => {
        const mine = items.filter((i) => String(i.request_id) === String(r.request_id));
        const total = mine.reduce((a, i) => a + Number(i.qty ?? 0), 0);
        const dipakai = mine.reduce((a, i) => a + (alok.get(String(i.id)) ?? 0), 0);
        return { ...r, total_qty: total, alokasi_qty: dipakai, sisa_qty: sisaQty(total, dipakai), alokasi_status: alokasiStatus(total, dipakai) };
    });
}

/** Header PR untuk mengisi form ProcReq (field yang selaras dengan request-edit). */
async function loadRequestHeaderForProc(knex: Knex, scopeInstansiId: string, requestId: string) {
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const cols = [
        'request_id',
        'request_nomor',
        'request_judul',
        'request_deskripsi',
        'request_tanggal',
        'metode_id',
        'jenis_pengadaan_id',
        'request_kategori',
        'request_lokasi',
        'request_pagu',
        'request_hps',
        'request_sumber_anggaran',
        'request_status',
    ];
    if (hasOrgCol) cols.push('organisasi_id');
    const hasUnitIdCol = await knex.schema.hasColumn('request', 'unit_id');
    if (hasUnitIdCol) cols.push('unit_id');
    // request tidak punya instansi_id — scope lewat organisasi.instansi_id.
    const r = (await knex('request').where({ request_id: requestId }).first(cols)) as Record<string, unknown> | undefined;
    if (!r || String(r.request_status) !== 'disetujui') {
        throw errValidate(PROC_REQ_MSG.PR_BELUM_SETUJU);
    }
    if (hasOrgCol && !(await requestBelongsToInstansi(knex, scopeInstansiId, r.organisasi_id))) {
        throw errValidate(PROC_REQ_MSG.PR_BELUM_SETUJU);
    }
    const detail =
        (await knex.schema.hasTable('request_detail'))
            ? ((await knex('request_detail').where({ request_id: requestId }).first()) as Record<string, unknown> | undefined)
            : undefined;
    const tanggal = r.request_tanggal ? new Date(String(r.request_tanggal)) : null;
    const tahun =
        tanggal && !Number.isNaN(tanggal.getTime()) ? tanggal.getFullYear() : new Date().getFullYear();
    const paguRaw = r.request_pagu ?? r.request_hps;
    const pagu = paguRaw != null && paguRaw !== '' ? Number(paguRaw) : null;
    const tkdnRaw = detail?.request_tkdn;
    const tkdn =
        tkdnRaw != null && String(tkdnRaw).trim() !== '' && Number.isFinite(Number(tkdnRaw)) ? Number(tkdnRaw) : null;
    let organisasiId: string | null = hasOrgCol && r.organisasi_id ? String(r.organisasi_id) : null;
    let unitKode = hasUnitIdCol && r.unit_id != null ? String(r.unit_id).trim() : '';
    if (!unitKode && organisasiId && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
        const orgRow = await knex(STR_TABLE.organisasi)
            .where({ organisasi_id: organisasiId })
            .first('organisasi_kode');
        unitKode = orgRow?.organisasi_kode != null ? String(orgRow.organisasi_kode).trim() : '';
    }
    if (!organisasiId && unitKode && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
        const orgByKode = await knex(STR_TABLE.organisasi)
            .where({ instansi_id: scopeInstansiId, organisasi_kode: unitKode })
            .first('organisasi_id');
        if (orgByKode?.organisasi_id) organisasiId = String(orgByKode.organisasi_id);
    }
    const judul = r.request_judul != null ? String(r.request_judul) : '';
    const deskripsi = r.request_deskripsi != null ? String(r.request_deskripsi) : '';
    return {
        request_id: String(r.request_id),
        request_nomor: r.request_nomor != null ? String(r.request_nomor) : '',
        /** Nama kegiatan PR (sama nilai dengan paket_judul). */
        request_judul: judul,
        paket_judul: judul,
        request_deskripsi: deskripsi,
        paket_deskripsi: deskripsi,
        organisasi_id: organisasiId,
        unit_id: unitKode || null,
        tahun_anggaran: tahun,
        metode_id: r.metode_id ?? null,
        jenis_pengadaan_id: r.jenis_pengadaan_id ?? null,
        kategori: r.request_kategori != null ? String(r.request_kategori) : '',
        lokasi: r.request_lokasi != null ? String(r.request_lokasi) : '',
        pagu: Number.isFinite(pagu) ? pagu : null,
        sumber_anggaran: r.request_sumber_anggaran != null ? String(r.request_sumber_anggaran) : '',
        jenis_kontrak: detail?.request_jenis_kontrak != null ? String(detail.request_jenis_kontrak) : null,
        tkdn,
        tgl_mulai: detail?.request_tgl_mulai_pengadaan ?? null,
        tgl_selesai: detail?.request_tgl_selesai_pengadaan ?? null,
    };
}

/** Item satu PR disetujui + header untuk isian ProcReq; alokasi aktif dan sisa qty. */
export async function procReqRequestItems(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'request');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const requestId = requireUuid(params.request_id);
    const excludeId = parseOptionalUuid(params.exclude_paket_id ?? params.exclude_proc_req_id);
    const header = await loadRequestHeaderForProc(knex, instansiId, requestId);
    const hasMdItemCol = await knex.schema.hasColumn('request_lingkup_item', 'item_id');
    const hasSpesCol = await knex.schema.hasColumn('request_lingkup_item', 'request_lingkup_item_spesifikasi');
    const itemSelect: string[] = [
        'li.request_lingkup_item_id',
        'li.request_lingkup_item_nama as nama',
        'li.request_lingkup_item_qty as qty',
        'li.request_lingkup_item_satuan as satuan',
        'li.request_lingkup_item_harga_satuan as harga_satuan',
        'l.request_lingkup_nama',
    ];
    if (hasMdItemCol) itemSelect.push('li.item_id');
    if (hasSpesCol) itemSelect.push('li.request_lingkup_item_spesifikasi as spesifikasi');
    const items = (await knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .where('l.request_id', requestId)
        .orderBy('l.request_lingkup_urutan', 'asc')
        .orderBy('li.request_lingkup_item_urutan', 'asc')
        .select(itemSelect)) as Record<string, unknown>[];
    const alok = await alokasiAktif(knex, instansiId, 'pr', items.map((i) => String(i.request_lingkup_item_id)), excludeId);
    const mapped = items.map((i) => {
        const dipakai = alok.get(String(i.request_lingkup_item_id)) ?? 0;
        return {
            ...i,
            request_id: requestId,
            request_nomor: header.request_nomor,
            alokasi_qty: dipakai,
            sisa_qty: sisaQty(i.qty, dipakai),
        };
    });
    let dokumen: Record<string, unknown>[] = [];
    if (await knex.schema.hasTable('request_dokumen')) {
        // request_dokumen tanpa instansi_id (skrip 386).
        const dokRows = await knex('request_dokumen')
            .where({ request_id: requestId })
            .orderBy('created_at', 'asc');
        dokumen = dokRows.map((d) => ({
            request_dokumen_id: d.request_dokumen_id,
            jenis: d.request_dokumen_jenis,
            nomor: d.request_dokumen_nomor ?? '',
            nama: d.request_dokumen_nama ?? '',
            tanggal: d.request_dokumen_tanggal ?? null,
            url: d.request_dokumen_url ?? '',
            publik: Boolean(d.request_dokumen_publik),
        }));
    }
    return { header, items: mapped, dokumen };
}

/**
 * Katalog item PR disetujui yang masih punya sisa qty (untuk wizard Buat Paket).
 * Filter opsional: keyword, unit_id (kode), item nama exact.
 */
export async function procReqAvailableItems(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'request');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const excludeId = parseOptionalUuid(params.exclude_paket_id ?? params.exclude_proc_req_id);
    const keyword = String(params.keyword ?? '').trim();
    const unitFilter = String(params.unit_id ?? '').trim();
    const namaFilter = String(params.nama_item ?? '').trim();

    if (!(await knex.schema.hasTable(STR_TABLE.organisasi))) {
        return [];
    }

    const hasMdItemCol = await knex.schema.hasColumn('request_lingkup_item', 'item_id');
    const hasSpesCol = await knex.schema.hasColumn('request_lingkup_item', 'request_lingkup_item_spesifikasi');
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');

    const itemSelect: string[] = [
        'li.request_lingkup_item_id',
        'li.request_lingkup_item_nama as nama',
        'li.request_lingkup_item_qty as qty',
        'li.request_lingkup_item_satuan as satuan',
        'li.request_lingkup_item_harga_satuan as harga_satuan',
        'l.request_lingkup_nama',
        'r.request_id',
        'r.request_nomor',
        'r.request_judul',
        'r.request_status',
        'org.organisasi_kode as unit_id',
    ];
    if (hasMdItemCol) itemSelect.push('li.item_id');
    if (hasSpesCol) itemSelect.push('li.request_lingkup_item_spesifikasi as spesifikasi');
    if (hasOrgCol) itemSelect.push('r.organisasi_id');

    let q = knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .join('request as r', 'r.request_id', 'l.request_id')
        .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
        .where({ 'org.instansi_id': instansiId, 'r.request_status': 'disetujui' });

    if (unitFilter) {
        if (/^[0-9a-f-]{36}$/i.test(unitFilter) && hasOrgCol) {
            q = q.andWhere('r.organisasi_id', unitFilter);
        } else {
            q = q.andWhere('org.organisasi_kode', unitFilter);
        }
    }
    if (namaFilter) {
        q = q.andWhere('li.request_lingkup_item_nama', namaFilter);
    }
    if (keyword) {
        const like = `%${keyword.replace(/[%_]/g, '\\$&')}%`;
        q = q.andWhere(function () {
            this.whereILike('r.request_nomor', like)
                .orWhereILike('r.request_judul', like)
                .orWhereILike('li.request_lingkup_item_nama', like)
                .orWhereILike('org.organisasi_kode', like);
        });
    }

    const rows = (await q
        .orderBy('r.request_nomor', 'asc')
        .orderBy('li.request_lingkup_item_urutan', 'asc')
        .limit(500)
        .select(itemSelect)) as Record<string, unknown>[];

    if (rows.length === 0) {
        return [];
    }

    const alok = await alokasiAktif(
        knex,
        instansiId,
        'pr',
        rows.map((r) => String(r.request_lingkup_item_id)),
        excludeId,
    );

    // Nama unit dari organisasi bila ada.
    const orgIds = [...new Set(rows.map((r) => (r.organisasi_id != null ? String(r.organisasi_id) : '')).filter(Boolean))];
    const orgMap = new Map<string, string>();
    if (orgIds.length && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
        const orgs = (await knex(STR_TABLE.organisasi)
            .where({ instansi_id: instansiId })
            .whereIn('organisasi_id', orgIds)
            .select('organisasi_id', 'organisasi_nama')) as { organisasi_id: string; organisasi_nama: string }[];
        for (const o of orgs) orgMap.set(String(o.organisasi_id), String(o.organisasi_nama));
    }

    return rows
        .map((r) => {
            const dipakai = alok.get(String(r.request_lingkup_item_id)) ?? 0;
            const diminta = Number(r.qty ?? 0);
            const sisa = sisaQty(diminta, dipakai);
            const unitKode = r.unit_id != null ? String(r.unit_id) : '';
            const unitNama =
                (r.organisasi_id != null ? orgMap.get(String(r.organisasi_id)) : null) || unitKode || '—';
            return {
                request_lingkup_item_id: r.request_lingkup_item_id,
                request_id: r.request_id,
                request_nomor: r.request_nomor,
                request_judul: r.request_judul,
                unit_id: unitKode || null,
                unit_nama: unitNama,
                organisasi_id: r.organisasi_id ?? null,
                item_id: r.item_id ?? null,
                nama: r.nama,
                spesifikasi: r.spesifikasi ?? r.request_lingkup_nama ?? '',
                satuan: r.satuan ?? '',
                harga_satuan: Number(r.harga_satuan ?? 0),
                qty: diminta,
                alokasi_qty: dipakai,
                sisa_qty: sisa,
            };
        })
        .filter((r) => Number(r.sisa_qty) > 0);
}

/** Paket RUP disetujui yang belum dipakai PR/ProcReq lain (pola RUP langsung). */
export async function procReqPlanItemPicklist(knex: Knex, ctx: Ctx, params: Params) {
    if (!(await knex.schema.hasTable('plan_item'))) {
        return [];
    }
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    const excludeId = parseOptionalUuid(params.exclude_paket_id);
    let q = knex('plan_item as pi')
        .where({ 'pi.instansi_id': instansiId })
        .whereIn('pi.plan_item_status', [...PLAN_ITEM_STATUSES_SIAP]);
    q = applyKeywordIlike(q, keyword, ['pi.plan_item_nama', 'pi.plan_item_kode']);
    const rows = (await q
        .orderBy('pi.updated_at', 'desc')
        .limit(100)
        .select(
            'pi.plan_item_id',
            'pi.plan_item_kode',
            'pi.plan_item_nama',
            'pi.plan_item_pagu',
            'pi.plan_item_volume',
            'pi.plan_item_satuan',
            'pi.plan_item_unit',
            'pi.metode_id',
            'pi.jenis_pengadaan_id',
            'pi.plan_item_sumber_anggaran',
            'pi.plan_item_kode_anggaran',
            'pi.plan_item_lokasi',
        )) as Record<string, unknown>[];
    const ids = rows.map((r) => String(r.plan_item_id));
    const usedByPr = ids.length
        ? new Set(
              ((await knex('request as r')
                  .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
                  .where({ 'org.instansi_id': instansiId })
                  .whereIn('r.plan_item_id', ids)
                  .whereNot({ 'r.request_status': 'ditolak' })
                  .select('r.plan_item_id')) as { plan_item_id: string }[]).map((r) => String(r.plan_item_id)),
          )
        : new Set<string>();
    const alok = await alokasiAktif(knex, instansiId, 'rup', ids, excludeId);
    return rows
        .filter((r) => !usedByPr.has(String(r.plan_item_id)))
        .map((r) => {
            const total = Number(r.plan_item_volume) > 0 ? Number(r.plan_item_volume) : 1;
            return { ...r, total_qty: total, alokasi_qty: alok.get(String(r.plan_item_id)) ?? 0, sisa_qty: sisaQty(total, alok.get(String(r.plan_item_id))) };
        })
        .filter((r) => Number(r.sisa_qty) > 0);
}

/** Picklist anggota tim: pengguna aktif tenant (cari nama/username). */
export async function procReqUserPicklist(knex: Knex, ctx: Ctx, params: Params) {
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('fw_users as u').where('u.active', 1).whereRaw("(u.meta::jsonb ->> 'instansi_id') = ?", [tenantId]);
    q = applyKeywordIlike(q, keyword, ['u.nama', 'u.username']);
    return q.orderBy('u.nama', 'asc').limit(50).select('u.user_id', 'u.nama', 'u.username');
}

/** Tahapan default menurut metode: urutan, wajib, default, dan jadwal mulai/selesai dari `default_day`. */
export async function procReqTahapDefault(knex: Knex, ctx: Ctx, params: Params) {
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const metodeId = requireUuid(params.metode_id, PROC_REQ_MSG.METODE_REQUIRED);
    const rows = (await knex(`${MD_TABLE.metodeTahap} as mt`)
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'mt.tahap_id')
        .where({ 'mt.instansi_id': instansiId, 'mt.metode_id': metodeId, 'mt.metode_tahap_default': true })
        .orderBy('mt.metode_tahap_urutan', 'asc')
        .select('t.tahap_id', 't.tahap_kode', 't.tahap_nama', 't.default_day', 'mt.metode_tahap_urutan as urutan', 'mt.metode_tahap_wajib as wajib')) as Record<string, unknown>[];
    return rows;
}

/** Unggah berkas dokumen ProcReq (simpan ke storage publik). */
export async function procReqFileUpload(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const procReqId = requireUuid(params.proc_req_id);
    const row = await fetchProcReq(knex, instansiId, procReqId);
    await assertMayEditProcReq(ctx, row.proc_req_status);

    const info = validateProcReqUpload(params.file_name, params.file);
    const url = await saveProcReqFile(procReqId, info.ext, params.file as Buffer);
    return {
        result: { ok: true, url, nama: String(params.file_name ?? ''), ukuran: (params.file as Buffer).length },
        message: 'Berkas diunggah.',
    };
}

/** Tambah baris dokumen pengadaan (URL dari unggah). */
export async function procReqDokumenInsert(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket_dokumen');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const procReqId = requireUuid(params.proc_req_id);
    const header = await fetchProcReq(knex, instansiId, procReqId);
    await assertMayEditProcReq(ctx, header.proc_req_status);

    const jenis = requireText(params.jenis, PROC_REQ_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params.url, PROC_REQ_MSG.DOKUMEN_REQUIRED);
    const id = randomUUID();
    const akses = normalizeProcReqDokumenAkses(params.akses, params.publik);
    const row: Record<string, unknown> = {
        paket_dokumen_id: id,
        paket_id: procReqId,
        jenis,
        nomor: optText(params.nomor),
        nama: optText(params.nama),
        tanggal: parseOptionalDate(params.tanggal),
        url,
        publik: akses === 'vendor' || akses === 'publish',
        created_by: ctx.userId,
    };
    if (await knex.schema.hasColumn('paket_dokumen', 'akses')) {
        row.akses = akses;
    }
    await knex('paket_dokumen').insert(row);
    await audit(knex, ctx, instansiId, procReqId, 'dokumen_insert', null, row);

    return {
        result: { ok: true, paket_dokumen_id: id },
        message: 'Dokumen pengadaan ditambahkan.',
    };
}

/** Hapus dokumen pengadaan. */
export async function procReqDokumenDelete(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'paket_dokumen');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const procReqId = requireUuid(params.proc_req_id);
    const header = await fetchProcReq(knex, instansiId, procReqId);
    await assertMayEditProcReq(ctx, header.proc_req_status);

    const dokumenId = requireUuid(params.paket_dokumen_id);
    const before = await knex('paket_dokumen')
        .where({ paket_dokumen_id: dokumenId, paket_id: procReqId })
        .first();
    if (!before) {
        throw errValidate(PROC_REQ_MSG.NOT_FOUND);
    }
    await knex('paket_dokumen').where({ paket_dokumen_id: dokumenId }).del();
    await audit(knex, ctx, instansiId, procReqId, 'dokumen_delete', before, null);

    return {
        result: { ok: true },
        message: 'Dokumen pengadaan dihapus.',
    };
}

/** Persyaratan default menurut metode (dari master dokumen metode). */
export async function procReqPersyaratanDefault(knex: Knex, ctx: Ctx, params: Params) {
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const metodeId = requireUuid(params.metode_id, PROC_REQ_MSG.METODE_REQUIRED);
    return knex(MD_TABLE.dokumenMetode)
        .where({ instansi_id: instansiId, metode_id: metodeId })
        .orderBy('dokumen_metode_nama', 'asc')
        .select('dokumen_metode_nama as nama', 'dokumen_metode_wajib as wajib');
}

/** Picklist reuse dari service request/vendor (master metode, jenis, kontrak, unit, KBLI). */
export const procReqMetodePicklist = requestMetodePicklist;
export const procReqJenisPengadaanPicklist = requestJenisPengadaanPicklist;
export const procReqJenisKontrakPicklist = requestJenisKontrakPicklist;
export const procReqOrganisasiPicklist = requestOrganisasiPicklist;
export const procReqKbliPicklist = vendorKbliPicklist;

/** Picklist penyedia aktif + detail untuk tabel undangan di form Buat Paket. */
export async function procReqVendorPicklist(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'vendor');
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    const kbliCodes = Array.isArray(params.kbli)
        ? (params.kbli as unknown[]).map((x) => String(x).trim()).filter(Boolean)
        : String(params.kbli ?? '')
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean);
    let q = knex('vendor as v').where({ 'v.instansi_id': instansiId, 'v.vendor_status': 'active' });
    q = applyKeywordIlike(q, keyword, [
        'v.vendor_nama',
        'v.vendor_npwp',
        'v.vendor_email',
        'v.vendor_kode',
        'v.vendor_alamat',
        'v.vendor_jenis',
        'v.vendor_klasifikasi_usaha',
    ]);
    // Filter overlap KBLI di vendor_detail (bila diminta).
    if (kbliCodes.length > 0 && (await knex.schema.hasTable('vendor_detail'))) {
        q = q.whereExists(function existsKbli() {
            void this.select(knex.raw('1'))
                .from('vendor_detail as vd')
                .whereRaw('vd.vendor_id = v.vendor_id')
                .andWhere('vd.instansi_id', instansiId)
                .where(function overlap() {
                    for (const kode of kbliCodes) {
                        void this.orWhereRaw('? = ANY(vd.vendor_kbli)', [kode]);
                    }
                });
        });
    }
    const cols = [
        'vendor_id',
        'vendor_kode',
        'vendor_nama',
        'vendor_npwp',
        'vendor_status',
        'vendor_email',
        'vendor_telp',
        'vendor_wa',
        'vendor_alamat',
        'vendor_kabupaten',
        'vendor_provinsi',
        'vendor_kategori',
        'vendor_jenis',
        'vendor_klasifikasi_usaha',
    ];
    const available: string[] = [];
    for (const c of cols) {
        if (await knex.schema.hasColumn('vendor', c)) available.push(`v.${c}`);
    }
    return q.clone().orderBy('v.vendor_nama', 'asc').limit(100).select(available);
}

/** Picklist master item aktif untuk baris item ProcReq. */
export async function procReqItemPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { work, tenantId, instansiId } = await scopeOf(knex, ctx, params);
    return listMdItemPicklist(knex, instansiId, params);
}
