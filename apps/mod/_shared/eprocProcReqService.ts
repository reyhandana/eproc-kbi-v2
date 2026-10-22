import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { listMdItemPicklist } from './eprocMdItemService.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { PLAN_ITEM_STATUS_SIAP } from './eprocPlanApproval.js';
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
    assertProcReqSubmittable,
    assertTransition,
    formatProcReqNomor,
    missingForSubmit,
    parsePola,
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
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';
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

/** Nilai prioritas paket (kolom opsional `proc_req_prioritas`). */
const PRIORITAS_VALUES = new Set(['Rendah', 'Sedang', 'Tinggi']);

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(PROC_REQ_MSG.TENANT);
    }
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
        entity: 'proc_req',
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
    await knex('proc_req_status_history').insert({
        tenant_id: tenantId,
        proc_req_id: procReqId,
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

/** Ambil header ProcReq tenant atau 422. */
async function fetchProcReq(knex: Knex, tenantId: string, id: string): Promise<Record<string, unknown>> {
    const row = await knex('proc_req').where({ proc_req_id: id, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(PROC_REQ_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Nomor berikutnya PRQ-{tahun}-{urut}: angka akhir tertinggi + 1 (dikunci per tenant+tahun). */
async function nextProcReqNomor(trx: Knex, tenantId: string, tahun: number): Promise<string> {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`proc_req_nomor:${tenantId}:${tahun}`]);
    const res = (await trx.raw(
        `SELECT COALESCE(MAX(CAST(substring(proc_req_nomor FROM '[0-9]+$') AS integer)), 0) AS maks
           FROM proc_req
          WHERE tenant_id = ? AND proc_req_nomor LIKE ? AND proc_req_nomor ~ '[0-9]+$'`,
        [tenantId, `PRQ-${tahun}-%`],
    )) as { rows: { maks: number | string }[] };
    return formatProcReqNomor(tahun, Number(res.rows[0]?.maks ?? 0) + 1);
}

/** Jumlah alokasi aktif per sumber (item PR atau paket RUP), mengecualikan satu ProcReq (yang sedang disunting). */
async function alokasiAktif(
    knex: Knex,
    tenantId: string,
    kind: 'pr' | 'rup',
    ids: string[],
    excludeProcReqId: string | null,
): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (ids.length === 0) {
        return out;
    }
    const col = kind === 'pr' ? 's.request_lingkup_item_id' : 's.plan_item_id';
    let q = knex('proc_req_item_source as s')
        .join('proc_req_item as i', 'i.proc_req_item_id', 's.proc_req_item_id')
        .join('proc_req as p', 'p.proc_req_id', 'i.proc_req_id')
        .where('p.tenant_id', tenantId)
        .whereNotIn('p.proc_req_status', [...PROC_REQ_STATUS_LEPAS_ALOKASI])
        .whereIn(col, ids);
    if (excludeProcReqId) {
        q = q.andWhere('p.proc_req_id', '<>', excludeProcReqId);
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
    nama: string;
    spesifikasi: string | null;
    satuan: string | null;
    harga_satuan: number;
    sources: { request_lingkup_item_id: string | null; plan_item_id: string | null; qty_alokasi: number }[];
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
        const sources = (Array.isArray(r.sources) ? r.sources : []).map((s) => {
            const x = s as Record<string, unknown>;
            return {
                request_lingkup_item_id: parseOptionalUuid(x.request_lingkup_item_id),
                plan_item_id: parseOptionalUuid(x.plan_item_id),
                qty_alokasi: Number(x.qty_alokasi),
            };
        });
        return {
            item_id: parseOptionalUuid(r.item_id),
            nama,
            spesifikasi: optText(r.spesifikasi),
            satuan: optText(r.satuan),
            harga_satuan: harga,
            sources,
        };
    });
}

/**
 * Validasi sumber + alokasi di dalam transaksi: kunci baris sumber, cek status PR/RUP, aturan pola, dan sisa qty
 * (alokasi aktif ProcReq lain dikurangkan; ProcReq yang sedang disunting dikecualikan).
 */
async function validateAndLockSources(
    trx: Knex,
    tenantId: string,
    pola: ProcReqPola,
    items: ItemInput[],
    excludeProcReqId: string | null,
): Promise<void> {
    if (items.length === 0) {
        throw errValidate(PROC_REQ_MSG.ITEM_REQUIRED);
    }
    const prIds = new Set<string>();
    const rupIds = new Set<string>();
    let hasRupSource = false;
    for (const it of items) {
        if (it.sources.length === 0) {
            throw errValidate(PROC_REQ_MSG.SUMBER_REQUIRED);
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
              WHERE r.tenant_id = ? AND li.request_lingkup_item_id = ANY(?::uuid[])
              FOR UPDATE OF li`,
            [tenantId, [...prIds]],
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
               FROM plan_item WHERE tenant_id = ? AND plan_item_id = ANY(?::uuid[]) FOR UPDATE`,
            [tenantId, [...rupIds]],
        )) as { rows: { id: string; status: string; volume: string | number | null }[] };
        for (const r of res.rows) {
            if (String(r.status) !== PLAN_ITEM_STATUS_SIAP) throw errValidate(PROC_REQ_MSG.RUP_BELUM_SIAP);
            const vol = Number(r.volume);
            rupRows.set(String(r.id), { qty: Number.isFinite(vol) && vol > 0 ? vol : 1 });
        }
        for (const id of rupIds) {
            if (!rupRows.has(id)) throw errValidate(PROC_REQ_MSG.SUMBER_INVALID);
            // Paket RUP yang sudah dipakai Purchase Request (selain ditolak) tidak boleh dibentuk langsung.
            const used = await trx('request')
                .where({ tenant_id: tenantId, plan_item_id: id })
                .whereNot({ request_status: 'ditolak' })
                .first();
            if (used) throw errValidate(PROC_REQ_MSG.RUP_BELUM_SIAP);
        }
    }

    // Aturan bentuk sumber menurut pola.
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
    validateSumberByPola(pola, flat);

    // Sisa qty: total sumber − alokasi aktif ProcReq lain; jumlah dalam payload ini tidak boleh melebihinya.
    const lainPr = await alokasiAktif(trx, tenantId, 'pr', [...prIds], excludeProcReqId);
    const lainRup = await alokasiAktif(trx, tenantId, 'rup', [...rupIds], excludeProcReqId);
    const pakai = new Map<string, number>();
    for (const s of flat) {
        const key = s.request_lingkup_item_id ?? `rup:${s.plan_item_id}`;
        pakai.set(key, (pakai.get(key) ?? 0) + Number(s.qty_alokasi));
    }
    for (const [key, qty] of pakai) {
        if (key.startsWith('rup:')) {
            const id = key.slice(4);
            assertAlokasiWithinSisa(qty, sisaQty(rupRows.get(id)?.qty, lainRup.get(id)));
        } else {
            assertAlokasiWithinSisa(qty, sisaQty(prRows.get(key)?.qty, lainPr.get(key)));
        }
    }
}

/** Ringkasan buka modul. */
export async function dataList(knex: Knex, ctx: Ctx) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const row = await knex('proc_req').where({ tenant_id: tenantId }).count({ c: '*' }).first();
    return { total_proc_req: countNum(row as Record<string, unknown> | undefined) };
}

/** Daftar ProcReq paginasi: filter, urutan server, ringkasan untuk kartu. */
export async function procReqList(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahunRaw = String(params.tahun ?? '').trim();
    const polaRaw = String(params.pola ?? '').trim().toLowerCase();
    const metodeRaw = String(params.metode_id ?? '').trim();
    const statusRaw = String(params.status ?? params.proc_req_status ?? '').trim().toLowerCase();
    const hasMetode = await knex.schema.hasTable(MD_TABLE.metode);
    const hasOrg = await knex.schema.hasTable(STR_TABLE.organisasi);

    let q = knex('proc_req as p').where('p.tenant_id', tenantId);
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
        q = q.andWhere('p.proc_req_pola', polaRaw);
    }
    if (metodeRaw !== '') {
        q = q.andWhere('p.metode_id', requireUuid(metodeRaw));
    }
    q = applyKeywordIlike(q, keyword, ['p.proc_req_judul', 'p.proc_req_nomor', 'p.proc_req_deskripsi']);

    // Ringkasan kartu: hitungan per status + total HPS (tanpa filter status).
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('p.proc_req_status')
        .select('p.proc_req_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countsRaw) {
        statusCounts[String(r.proc_req_status)] = countNum(r);
    }
    const hpsRow = (await q.clone().clearSelect().clearOrder().sum({ s: 'p.hps' }).first()) as
        | Record<string, unknown>
        | undefined;

    if (statusRaw !== '') {
        if (!(PROC_REQ_STATUS as readonly string[]).includes(statusRaw)) {
            throw errValidate(PROC_REQ_MSG.CHECK_FAILED);
        }
        q = q.andWhere('p.proc_req_status', statusRaw);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveProcReqSort(params.sort_field, params.sort_order, hasMetode);
    let ordered = q.clone();
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('p.proc_req_id', 'asc')
        : ordered.orderBy('p.updated_at', 'desc');
    const cols: (string | Knex.Raw)[] = [
        'p.*',
        knex.raw('(SELECT COUNT(*)::int FROM proc_req_item i WHERE i.proc_req_id = p.proc_req_id) AS jumlah_item'),
        // Sumber ringkas: nomor PR berbeda (maks. 3) atau kode paket RUP.
        knex.raw(`(SELECT string_agg(DISTINCT COALESCE(r.request_nomor, 'PR'), ', ')
                     FROM proc_req_item i
                     JOIN proc_req_item_source s ON s.proc_req_item_id = i.proc_req_item_id
                     JOIN request_lingkup_item li ON li.request_lingkup_item_id = s.request_lingkup_item_id
                     JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
                     JOIN request r ON r.request_id = l.request_id
                    WHERE i.proc_req_id = p.proc_req_id) AS sumber_pr`),
        knex.raw(`(SELECT string_agg(DISTINCT COALESCE(pi.plan_item_kode, pi.plan_item_nama), ', ')
                     FROM proc_req_item i
                     JOIN proc_req_item_source s ON s.proc_req_item_id = i.proc_req_item_id
                     JOIN plan_item pi ON pi.plan_item_id = s.plan_item_id
                    WHERE i.proc_req_id = p.proc_req_id) AS sumber_rup`),
    ];
    if (hasMetode) cols.push('m.metode_nama');
    if (hasOrg) cols.push('org.organisasi_nama as unit_nama');
    const rows = (await ordered.limit(limit).offset(offset).select(cols)) as Record<string, unknown>[];

    const synced: Record<string, unknown>[] = [];
    for (const row of rows) {
        synced.push(await syncProcReqApproval(knex, ctx as unknown as EprocCtx, tenantId, row));
    }

    const tahunRows = (await knex('proc_req as p')
        .where('p.tenant_id', tenantId)
        .distinct(knex.raw('COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int) AS tahun'))
        .orderBy('tahun', 'desc')) as Record<string, unknown>[];
    const metodeOpts = hasMetode
        ? ((await knex('proc_req as p')
              .join(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
              .where('p.tenant_id', tenantId)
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

/** Detail ProcReq + item/sumber + anak + timeline approval + aktivitas. */
export async function procReqGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.proc_req_id);
    let row = await fetchProcReq(knex, tenantId, id);
    row = await syncProcReqApproval(knex, ctx as unknown as EprocCtx, tenantId, row);

    const metode = row.metode_id
        ? await knex(MD_TABLE.metode).where({ metode_id: row.metode_id, tenant_id: tenantId }).first('metode_nama', 'metode_kode')
        : null;
    const jenis = row.jenis_pengadaan_id && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan))
        ? await knex(MD_TABLE.jenisPengadaan)
              .where({ jenis_pengadaan_id: row.jenis_pengadaan_id, tenant_id: tenantId })
              .first('jenis_pengadaan_nama')
        : null;
    const org = row.organisasi_id
        ? await knex(STR_TABLE.organisasi).where({ organisasi_id: row.organisasi_id, tenant_id: tenantId }).first('organisasi_nama')
        : null;

    // Item + sumber (PR: nomor/judul PR + total & sisa; RUP: kode/nama paket).
    const items = (await knex('proc_req_item').where({ proc_req_id: id }).orderBy('urutan', 'asc')) as Record<string, unknown>[];
    const itemIds = items.map((i) => String(i.proc_req_item_id));
    const sources = itemIds.length
        ? ((await knex('proc_req_item_source as s')
              .leftJoin('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
              .leftJoin('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
              .leftJoin('request as r', 'r.request_id', 'l.request_id')
              .leftJoin('plan_item as pi', 'pi.plan_item_id', 's.plan_item_id')
              .whereIn('s.proc_req_item_id', itemIds)
              .select(
                  's.*',
                  'li.request_lingkup_item_nama as sumber_item_nama',
                  'li.request_lingkup_item_qty as sumber_item_qty',
                  'r.request_id',
                  'r.request_nomor',
                  'r.request_judul',
                  'pi.plan_item_kode',
                  'pi.plan_item_nama',
              )) as Record<string, unknown>[])
        : [];
    const itemsOut = items.map((it) => ({
        ...it,
        sources: sources.filter((s) => String(s.proc_req_item_id) === String(it.proc_req_item_id)),
    }));

    const tahap = (await knex('proc_req_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.proc_req_id', id)
        .orderBy('t.urutan', 'asc')
        .select('t.*', 'mt.tahap_nama', 'mt.tahap_kode')) as Record<string, unknown>[];
    const persyaratan = await knex('proc_req_persyaratan').where({ proc_req_id: id }).orderBy('urutan', 'asc');
    const dokumen = await knex('proc_req_dokumen').where({ proc_req_id: id }).orderBy('created_at', 'asc');
    const tim = await knex('proc_req_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where('t.proc_req_id', id)
        .select('t.*', 'u.nama', 'u.username');
    const vendors = await knex('proc_req_vendor as v')
        .leftJoin('vendor as vd', 'vd.vendor_id', 'v.vendor_id')
        .where('v.proc_req_id', id)
        .select('v.*', 'vd.vendor_nama', 'vd.vendor_npwp');
    const history = await knex('proc_req_status_history').where({ proc_req_id: id }).orderBy('created_at', 'desc').limit(20);

    const approval = await loadProcReqApprovalTimeline(knex, tenantId, id);
    const aktivitas = await loadProcReqAktivitas(knex, tenantId, id, approval.steps);
    return {
        ...row,
        metode_nama: (metode as { metode_nama?: string } | null)?.metode_nama ?? null,
        jenis_pengadaan_nama: (jenis as { jenis_pengadaan_nama?: string } | null)?.jenis_pengadaan_nama ?? null,
        unit_nama: (org as { organisasi_nama?: string } | null)?.organisasi_nama ?? null,
        items: itemsOut,
        tahap,
        persyaratan,
        dokumen,
        tim,
        vendors,
        history,
        approval,
        aktivitas,
    };
}

/** Isi organisasi_id + kode unit dari payload atau jabatan utama pembuat. */
async function resolveOrganisasi(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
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
        .where({ organisasi_id: orgId, tenant_id: tenantId })
        .first('organisasi_id', 'organisasi_kode');
    if (!org) {
        throw errValidate('Unit kerja tidak ditemukan.');
    }
    return { organisasi_id: String(org.organisasi_id), unit_id: org.organisasi_kode != null ? String(org.organisasi_kode) : null };
}

/** Simpan ProcReq (insert/update): header + item/sumber + anak, satu transaksi. */
async function saveProcReq(knex: Knex, ctx: Ctx, params: Params, mode: 'insert' | 'update') {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const existing = mode === 'update' ? await fetchProcReq(knex, tenantId, requireUuid(params.proc_req_id)) : null;
    if (existing) {
        assertProcReqEditable(existing.proc_req_status);
    }
    const pola = existing ? (existing.proc_req_pola as ProcReqPola) : parsePola(params.proc_req_pola);
    if (existing && params.proc_req_pola !== undefined && parsePola(params.proc_req_pola) !== pola) {
        throw errValidate(PROC_REQ_MSG.POLA_LOCKED);
    }
    const judul = requireText(params.proc_req_judul, PROC_REQ_MSG.JUDUL_REQUIRED);
    const items = parseItems(params.items);

    const metodeId = parseOptionalUuid(params.metode_id);
    if (metodeId && !(await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first())) {
        throw errValidate(PROC_REQ_MSG.METODE_REQUIRED);
    }
    const org = await resolveOrganisasi(knex, ctx, tenantId, params);
    const tahun = Number.isInteger(Number(params.tahun_anggaran)) && Number(params.tahun_anggaran) > 0
        ? Number(params.tahun_anggaran)
        : new Date().getFullYear();

    // Anak ringan: dibaca dulu agar kesalahan payload muncul sebelum transaksi.
    const tahapIn = (Array.isArray(params.tahap) ? params.tahap : []) as Record<string, unknown>[];
    const syaratIn = (Array.isArray(params.persyaratan) ? params.persyaratan : []) as Record<string, unknown>[];
    const dokIn = (Array.isArray(params.dokumen) ? params.dokumen : []) as Record<string, unknown>[];
    const timIn = (Array.isArray(params.tim) ? params.tim : []) as Record<string, unknown>[];
    const vendorIds = [...new Set((Array.isArray(params.vendor_ids) ? params.vendor_ids : []).map((v) => requireUuid(v)))];
    if (vendorIds.length > 0) {
        const aktif = await knex('vendor').where({ tenant_id: tenantId, vendor_status: 'active' }).whereIn('vendor_id', vendorIds).count({ c: '*' }).first();
        if (countNum(aktif as Record<string, unknown> | undefined) !== vendorIds.length) {
            throw errValidate(PROC_REQ_MSG.VENDOR_TIDAK_AKTIF);
        }
    }

    const procReqId = existing ? String(existing.proc_req_id) : randomUUID();
    const header: Record<string, unknown> = {
        proc_req_judul: judul,
        proc_req_pola: pola,
        organisasi_id: org.organisasi_id,
        unit_id: org.unit_id,
        tahun_anggaran: tahun,
        metode_id: metodeId,
        jenis_pengadaan_id: parseOptionalUuid(params.jenis_pengadaan_id),
        pagu: optNumber(params.pagu),
        tkdn: optNumber(params.tkdn),
        kbli: textList(params.kbli),
        klasifikasi_usaha: textList(params.klasifikasi_usaha),
        tgl_mulai: parseOptionalDate(params.tgl_mulai),
        tgl_selesai: parseOptionalDate(params.tgl_selesai),
        tgl_publish: parseOptionalDate(params.tgl_publish),
        aanwijzing_batas: optText(params.aanwijzing_batas),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    for (const col of HEADER_TEXT_COLS) {
        header[col] = optText(params[col]);
    }
    // Prioritas opsional — hanya bila kolom sudah ada (skrip 215).
    if (await knex.schema.hasColumn('proc_req', 'proc_req_prioritas')) {
        const rawPri = String(params.proc_req_prioritas ?? '').trim();
        header.proc_req_prioritas = rawPri && PRIORITAS_VALUES.has(rawPri) ? rawPri : null;
    }

    try {
        await knex.transaction(async (trx) => {
            await validateAndLockSources(trx, tenantId, pola, items, existing ? procReqId : null);

            // Hitung qty/subtotal item dari alokasi (qty item = jumlah alokasi sumbernya).
            const itemRows = items.map((it, idx) => {
                const qty = it.sources.reduce((a, s) => a + Number(s.qty_alokasi), 0);
                return { it, idx, qty, subtotal: computeItemSubtotal(qty, it.harga_satuan) };
            });
            header.hps = roundMoney2(itemRows.reduce((a, r) => a + r.subtotal, 0));

            if (existing) {
                await trx('proc_req').where({ proc_req_id: procReqId, tenant_id: tenantId }).update(header);
                // Ganti isi anak utuh (item+sumber lewat CASCADE).
                await trx('proc_req_item').where({ proc_req_id: procReqId }).del();
                for (const t of ['proc_req_tahap', 'proc_req_persyaratan', 'proc_req_dokumen', 'proc_req_tim', 'proc_req_vendor']) {
                    await trx(t).where({ proc_req_id: procReqId }).del();
                }
            } else {
                const nomor = await nextProcReqNomor(trx, tenantId, tahun);
                await trx('proc_req').insert({
                    ...header,
                    proc_req_id: procReqId,
                    tenant_id: tenantId,
                    proc_req_nomor: nomor,
                    proc_req_status: 'draft',
                    created_by: ctx.userId,
                    created_at: trx.fn.now(),
                });
                await writeHistory(trx, tenantId, procReqId, null, 'draft', ctx.userId);
            }

            const hasProcMdItemCol = await trx.schema.hasColumn('proc_req_item', 'item_id');
            for (const r of itemRows) {
                const itemId = randomUUID();
                const procItemRow: Record<string, unknown> = {
                    proc_req_item_id: itemId,
                    tenant_id: tenantId,
                    proc_req_id: procReqId,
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
                if (hasProcMdItemCol) {
                    procItemRow.item_id = r.it.item_id;
                }
                await trx('proc_req_item').insert(procItemRow);
                for (const s of r.it.sources) {
                    await trx('proc_req_item_source').insert({
                        tenant_id: tenantId,
                        proc_req_item_id: itemId,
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
                await trx('proc_req_tahap').insert({
                    tenant_id: tenantId,
                    proc_req_id: procReqId,
                    tahap_id: requireUuid(t.tahap_id),
                    urutan: urut,
                    mulai: optText(t.mulai),
                    selesai: optText(t.selesai),
                    keterangan: optText(t.keterangan),
                    wajib: t.wajib === true,
                    created_by: ctx.userId,
                });
            }
            urut = 0;
            for (const s of syaratIn) {
                const nama = optText(s.nama);
                if (!nama) continue;
                urut += 1;
                await trx('proc_req_persyaratan').insert({
                    tenant_id: tenantId,
                    proc_req_id: procReqId,
                    nama,
                    wajib: s.wajib === true,
                    dipilih: s.dipilih !== false,
                    keterangan: optText(s.keterangan),
                    urutan: urut,
                    created_by: ctx.userId,
                });
            }
            const hasAksesCol = await trx.schema.hasColumn('proc_req_dokumen', 'akses');
            for (const d of dokIn) {
                const jenisDok = optText(d.jenis);
                const urlDok = optText(d.url);
                if (!jenisDok || !urlDok) continue;
                const akses = normalizeProcReqDokumenAkses(d.akses, d.publik);
                const rowDok: Record<string, unknown> = {
                    tenant_id: tenantId,
                    proc_req_id: procReqId,
                    jenis: jenisDok,
                    nomor: optText(d.nomor),
                    nama: optText(d.nama),
                    tanggal: parseOptionalDate(d.tanggal),
                    url: urlDok,
                    publik: akses === 'vendor' || akses === 'publish',
                    created_by: ctx.userId,
                };
                if (hasAksesCol) rowDok.akses = akses;
                await trx('proc_req_dokumen').insert(rowDok);
            }
            const seenTim = new Set<string>();
            for (const t of timIn) {
                const uid = optText(t.user_id);
                const peran = String(t.peran ?? '') === 'user' ? 'user' : 'pengadaan';
                if (!uid || seenTim.has(`${uid}:${peran}`)) continue;
                seenTim.add(`${uid}:${peran}`);
                await trx('proc_req_tim').insert({ tenant_id: tenantId, proc_req_id: procReqId, user_id: uid, peran, created_by: ctx.userId });
            }
            for (const vid of vendorIds) {
                await trx('proc_req_vendor').insert({ tenant_id: tenantId, proc_req_id: procReqId, vendor_id: vid, created_by: ctx.userId });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, procReqId, mode, existing, { ...header, items: items.length });
    const saved = await fetchProcReq(knex, tenantId, procReqId);
    return {
        result: { ok: true, proc_req_id: procReqId, proc_req_nomor: saved.proc_req_nomor },
        message: mode === 'insert' ? 'Draft Procurement Request dibuat.' : 'Procurement Request diperbarui.',
    };
}

/** Buat draft ProcReq. */
export function procReqInsert(knex: Knex, ctx: Ctx, params: Params) {
    return saveProcReq(knex, ctx, params, 'insert');
}

/** Ubah ProcReq draft/dikembalikan. */
export function procReqUpdate(knex: Knex, ctx: Ctx, params: Params) {
    return saveProcReq(knex, ctx, params, 'update');
}

/** Ajukan persetujuan: cek kelengkapan + validasi ulang sumber → startApproval → status pending. */
export async function procReqSubmit(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.proc_req_id);
    const row = await fetchProcReq(knex, tenantId, id);
    assertProcReqSubmittable(row.proc_req_status);
    assertTransition(row.proc_req_status, 'pending');

    const countOf = async (table: string): Promise<number> =>
        countNum((await knex(table).where({ proc_req_id: id }).count({ c: '*' }).first()) as Record<string, unknown> | undefined);
    const itemCount = await countOf('proc_req_item');
    const missing = missingForSubmit({
        judul: row.proc_req_judul,
        metodeId: row.metode_id,
        itemCount,
        hps: row.hps,
        jumlahVendor: await countOf('proc_req_vendor'),
        jumlahTahap: await countOf('proc_req_tahap'),
    });
    if (missing.length > 0) {
        throw errValidate(`${PROC_REQ_MSG.SUBMIT_INCOMPLETE}: ${missing.join(', ')}.`);
    }

    try {
        await knex.transaction(async (trx) => {
            // Validasi ulang alokasi (PR/RUP mungkin berubah sejak draft disimpan).
            const itemRows = (await trx('proc_req_item').where({ proc_req_id: id }).orderBy('urutan', 'asc')) as Record<string, unknown>[];
            const srcRows = (await trx('proc_req_item_source').whereIn('proc_req_item_id', itemRows.map((i) => String(i.proc_req_item_id)))) as Record<string, unknown>[];
            const items: ItemInput[] = itemRows.map((i) => ({
                item_id: parseOptionalUuid(i.item_id),
                nama: String(i.nama),
                spesifikasi: i.spesifikasi != null ? String(i.spesifikasi) : null,
                satuan: i.satuan != null ? String(i.satuan) : null,
                harga_satuan: Number(i.harga_satuan),
                sources: srcRows
                    .filter((s) => String(s.proc_req_item_id) === String(i.proc_req_item_id))
                    .map((s) => ({
                        request_lingkup_item_id: (s.request_lingkup_item_id as string | null) ?? null,
                        plan_item_id: (s.plan_item_id as string | null) ?? null,
                        qty_alokasi: Number(s.qty_alokasi),
                    })),
            }));
            await validateAndLockSources(trx, tenantId, row.proc_req_pola as ProcReqPola, items, id);

            await startApproval(trx, ctx as unknown as EprocCtx, {
                tipeDokumen: PROC_REQ_TIPE_DOKUMEN,
                dokumenId: id,
                nilai: Number(row.hps),
                snapshot: {
                    proc_req_id: id,
                    proc_req_nomor: row.proc_req_nomor ?? null,
                    proc_req_judul: row.proc_req_judul,
                    proc_req_pola: row.proc_req_pola,
                    hps: Number(row.hps),
                    unit_id: row.unit_id ?? null,
                },
            });
            await trx('proc_req').where({ proc_req_id: id, tenant_id: tenantId }).update({
                proc_req_status: 'pending',
                updated_by: ctx.userId,
                updated_at: trx.fn.now(),
            });
            await writeHistory(trx, tenantId, id, String(row.proc_req_status), 'pending', ctx.userId);
        });
    } catch (err) {
        const msg = String((err as { message?: string })?.message ?? err ?? '');
        if (msg.includes('matrix approval tidak ditemukan') || msg.includes('level approval tidak ditemukan')) {
            throw errValidate('Alur persetujuan Procurement Request belum diatur. Hubungi administrator.');
        }
        try {
            mapApprovalMatrixError(err);
        } catch (mapped) {
            throw mapped;
        }
    }
    await audit(knex, ctx, tenantId, id, 'submit', row, { proc_req_status: 'pending' });
    return { result: { ok: true, proc_req_id: id, proc_req_status: 'pending' }, message: 'Procurement Request diajukan untuk persetujuan.' };
}

/** Hapus ProcReq (draft/dikembalikan/ditolak); anak ikut terhapus lewat CASCADE. */
export async function procReqDelete(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.proc_req_id);
    const row = await fetchProcReq(knex, tenantId, id);
    assertProcReqDeletable(row.proc_req_status);
    await knex('proc_req').where({ proc_req_id: id, tenant_id: tenantId }).del();
    await audit(knex, ctx, tenantId, id, 'delete', row, null);
    return { result: { ok: true }, message: 'Procurement Request dihapus.' };
}

/** Batalkan ProcReq disetujui (alasan wajib); alokasi sumber dilepas karena status dibatalkan. */
export async function procReqCancel(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.proc_req_id);
    const alasan = requireText(params.alasan, PROC_REQ_MSG.ALASAN_BATAL);
    const row = await fetchProcReq(knex, tenantId, id);
    assertProcReqCancellable(row.proc_req_status);
    assertTransition(row.proc_req_status, 'dibatalkan');
    await knex.transaction(async (trx) => {
        await trx('proc_req').where({ proc_req_id: id, tenant_id: tenantId }).update({
            proc_req_status: 'dibatalkan',
            proc_req_catatan: alasan,
            updated_by: ctx.userId,
            updated_at: trx.fn.now(),
        });
        await writeHistory(trx, tenantId, id, String(row.proc_req_status), 'dibatalkan', ctx.userId, alasan);
    });
    await audit(knex, ctx, tenantId, id, 'cancel', row, { proc_req_status: 'dibatalkan', alasan });
    return { result: { ok: true, proc_req_status: 'dibatalkan' }, message: 'Procurement Request dibatalkan.' };
}

// ============================================================
// PICKLIST (modul daftar & form)
// ============================================================

/** PR disetujui + total qty, alokasi aktif, dan sisa (status turunan) untuk pola B/C. */
export async function procReqRequestPicklist(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    const excludeId = parseOptionalUuid(params.exclude_proc_req_id);
    let q = knex('request as r').where({ 'r.tenant_id': tenantId, 'r.request_status': 'disetujui' });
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
            'r.unit_id',
            'r.metode_id',
            'r.jenis_pengadaan_id',
            ...(await knex.schema.hasColumn('request', 'organisasi_id') ? ['r.organisasi_id'] : []),
        )) as Record<string, unknown>[];
    if (rows.length === 0) {
        return [];
    }
    const ids = rows.map((r) => String(r.request_id));
    const items = (await knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .whereIn('l.request_id', ids)
        .select('li.request_lingkup_item_id as id', 'li.request_lingkup_item_qty as qty', 'l.request_id')) as Record<string, unknown>[];
    const alok = await alokasiAktif(knex, tenantId, 'pr', items.map((i) => String(i.id)), excludeId);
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
async function loadRequestHeaderForProc(knex: Knex, tenantId: string, requestId: string) {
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
        'unit_id',
        'request_status',
    ];
    if (hasOrgCol) cols.push('organisasi_id');
    const r = (await knex('request').where({ request_id: requestId, tenant_id: tenantId }).first(cols)) as Record<string, unknown> | undefined;
    if (!r || String(r.request_status) !== 'disetujui') {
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
    const unitKode = r.unit_id != null ? String(r.unit_id).trim() : '';
    if (!organisasiId && unitKode && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
        const orgByKode = await knex(STR_TABLE.organisasi)
            .where({ tenant_id: tenantId, organisasi_kode: unitKode })
            .first('organisasi_id');
        if (orgByKode?.organisasi_id) organisasiId = String(orgByKode.organisasi_id);
    }
    return {
        request_id: String(r.request_id),
        request_nomor: r.request_nomor != null ? String(r.request_nomor) : '',
        proc_req_judul: r.request_judul != null ? String(r.request_judul) : '',
        proc_req_deskripsi: r.request_deskripsi != null ? String(r.request_deskripsi) : '',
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
    const tenantId = tenantOf(ctx);
    const requestId = requireUuid(params.request_id);
    const excludeId = parseOptionalUuid(params.exclude_proc_req_id);
    const header = await loadRequestHeaderForProc(knex, tenantId, requestId);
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
    const alok = await alokasiAktif(knex, tenantId, 'pr', items.map((i) => String(i.request_lingkup_item_id)), excludeId);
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
        const dokRows = await knex('request_dokumen')
            .where({ request_id: requestId, tenant_id: tenantId })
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
    const tenantId = tenantOf(ctx);
    const excludeId = parseOptionalUuid(params.exclude_proc_req_id);
    const keyword = String(params.keyword ?? '').trim();
    const unitFilter = String(params.unit_id ?? '').trim();
    const namaFilter = String(params.nama_item ?? '').trim();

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
        'r.unit_id',
        'r.request_status',
    ];
    if (hasMdItemCol) itemSelect.push('li.item_id');
    if (hasSpesCol) itemSelect.push('li.request_lingkup_item_spesifikasi as spesifikasi');
    if (hasOrgCol) itemSelect.push('r.organisasi_id');

    let q = knex('request_lingkup_item as li')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .join('request as r', 'r.request_id', 'l.request_id')
        .where({ 'r.tenant_id': tenantId, 'r.request_status': 'disetujui' });

    if (unitFilter) {
        q = q.andWhere('r.unit_id', unitFilter);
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
                .orWhereILike('r.unit_id', like);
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
        tenantId,
        'pr',
        rows.map((r) => String(r.request_lingkup_item_id)),
        excludeId,
    );

    // Nama unit dari organisasi bila ada.
    const orgIds = [...new Set(rows.map((r) => (r.organisasi_id != null ? String(r.organisasi_id) : '')).filter(Boolean))];
    const orgMap = new Map<string, string>();
    if (orgIds.length && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
        const orgs = (await knex(STR_TABLE.organisasi)
            .where({ tenant_id: tenantId })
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
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    const excludeId = parseOptionalUuid(params.exclude_proc_req_id);
    let q = knex('plan_item as pi').where({ 'pi.tenant_id': tenantId, 'pi.plan_item_status': PLAN_ITEM_STATUS_SIAP });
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
              ((await knex('request').where({ tenant_id: tenantId }).whereIn('plan_item_id', ids).whereNot({ request_status: 'ditolak' }).select('plan_item_id')) as { plan_item_id: string }[]).map((r) => String(r.plan_item_id)),
          )
        : new Set<string>();
    const alok = await alokasiAktif(knex, tenantId, 'rup', ids, excludeId);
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
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('fw_users as u').where('u.active', 1).whereRaw("(u.meta::jsonb ->> 'tenant_id') = ?", [tenantId]);
    q = applyKeywordIlike(q, keyword, ['u.nama', 'u.username']);
    return q.orderBy('u.nama', 'asc').limit(50).select('u.user_id', 'u.nama', 'u.username');
}

/** Tahapan default menurut metode: urutan, wajib, default, dan jadwal mulai/selesai dari `default_day`. */
export async function procReqTahapDefault(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const metodeId = requireUuid(params.metode_id, PROC_REQ_MSG.METODE_REQUIRED);
    const rows = (await knex(`${MD_TABLE.metodeTahap} as mt`)
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'mt.tahap_id')
        .where({ 'mt.tenant_id': tenantId, 'mt.metode_id': metodeId, 'mt.metode_tahap_default': true })
        .orderBy('mt.metode_tahap_urutan', 'asc')
        .select('t.tahap_id', 't.tahap_kode', 't.tahap_nama', 't.default_day', 'mt.metode_tahap_urutan as urutan', 'mt.metode_tahap_wajib as wajib')) as Record<string, unknown>[];
    return rows;
}

/** Unggah berkas dokumen ProcReq (simpan ke storage publik). */
export async function procReqFileUpload(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req');
    const tenantId = tenantOf(ctx);
    const procReqId = requireUuid(params.proc_req_id);
    const row = await fetchProcReq(knex, tenantId, procReqId);
    assertProcReqEditable(row.proc_req_status);

    const info = validateProcReqUpload(params.file_name, params.file);
    const url = await saveProcReqFile(procReqId, info.ext, params.file as Buffer);
    return {
        result: { ok: true, url, nama: String(params.file_name ?? ''), ukuran: (params.file as Buffer).length },
        message: 'Berkas diunggah.',
    };
}

/** Tambah baris dokumen pengadaan (URL dari unggah). */
export async function procReqDokumenInsert(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req_dokumen');
    const tenantId = tenantOf(ctx);
    const procReqId = requireUuid(params.proc_req_id);
    const header = await fetchProcReq(knex, tenantId, procReqId);
    assertProcReqEditable(header.proc_req_status);

    const jenis = requireText(params.jenis, PROC_REQ_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params.url, PROC_REQ_MSG.DOKUMEN_REQUIRED);
    const id = randomUUID();
    const akses = normalizeProcReqDokumenAkses(params.akses, params.publik);
    const row: Record<string, unknown> = {
        proc_req_dokumen_id: id,
        tenant_id: tenantId,
        proc_req_id: procReqId,
        jenis,
        nomor: optText(params.nomor),
        nama: optText(params.nama),
        tanggal: parseOptionalDate(params.tanggal),
        url,
        publik: akses === 'vendor' || akses === 'publish',
        created_by: ctx.userId,
    };
    if (await knex.schema.hasColumn('proc_req_dokumen', 'akses')) {
        row.akses = akses;
    }
    await knex('proc_req_dokumen').insert(row);
    await audit(knex, ctx, tenantId, procReqId, 'dokumen_insert', null, row);

    return {
        result: { ok: true, proc_req_dokumen_id: id },
        message: 'Dokumen pengadaan ditambahkan.',
    };
}

/** Hapus dokumen pengadaan. */
export async function procReqDokumenDelete(knex: Knex, ctx: Ctx, params: Params) {
    await assertTable(knex, 'proc_req_dokumen');
    const tenantId = tenantOf(ctx);
    const procReqId = requireUuid(params.proc_req_id);
    const header = await fetchProcReq(knex, tenantId, procReqId);
    assertProcReqEditable(header.proc_req_status);

    const dokumenId = requireUuid(params.proc_req_dokumen_id);
    const before = await knex('proc_req_dokumen')
        .where({ proc_req_dokumen_id: dokumenId, proc_req_id: procReqId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(PROC_REQ_MSG.NOT_FOUND);
    }
    await knex('proc_req_dokumen').where({ proc_req_dokumen_id: dokumenId }).del();
    await audit(knex, ctx, tenantId, procReqId, 'dokumen_delete', before, null);

    return {
        result: { ok: true },
        message: 'Dokumen pengadaan dihapus.',
    };
}

/** Persyaratan default menurut metode (dari master dokumen metode). */
export async function procReqPersyaratanDefault(knex: Knex, ctx: Ctx, params: Params) {
    const tenantId = tenantOf(ctx);
    const metodeId = requireUuid(params.metode_id, PROC_REQ_MSG.METODE_REQUIRED);
    return knex(MD_TABLE.dokumenMetode)
        .where({ tenant_id: tenantId, metode_id: metodeId })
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
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('vendor').where({ tenant_id: tenantId, vendor_status: 'active' });
    q = applyKeywordIlike(q, keyword, ['vendor_nama', 'vendor_npwp', 'vendor_email', 'vendor_kode']);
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
        if (await knex.schema.hasColumn('vendor', c)) available.push(c);
    }
    return q.clone().orderBy('vendor_nama', 'asc').limit(100).select(available);
}

/** Picklist master item aktif untuk baris item ProcReq. */
export async function procReqItemPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    return listMdItemPicklist(knex, tenantId, params);
}
