import {
    listUserJabatanForRequest,
    resolveOrganisasiOnActorHierarchy,
    resolveRequestWorkContext,
    type OrganisasiStamp,
    type RequestWorkContext,
} from './eprocRequestWorkContext.js';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { loadFlags } from './eprocFlags.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import {
    loadPlanAktivitas,
    loadPlanApprovalTimeline,
    PLAN_ITEM_STATUS_DIKIRIM,
    submitPlanItemForApproval,
    syncPlanItemApproval,
} from './eprocPlanApproval.js';
import { type EprocCtx } from './eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import {
    assertImportStub,
    assertItemCanDelete,
    assertItemCanSubmit,
    assertItemEditable,
    assertKirimComplete,
    assertPaguUnlocked,
    assertPlanMutateAllowed,
    assertPlanTipeMatchesFlag,
    PLAN_MSG,
    isPgCheckViolation,
    loadPlanBinding,
    mapApprovalMatrixError,
    PLAN_ITEM_STATUSES,
    PLAN_UNIT_LEVEL_SORT,
    applyPlanOrganisasiVisibility,
    resolvePlanSort,
    formatPlanKode,
    parseOptionalDate,
    parseOptionalKategori,
    parseOptionalText,
    parseOptionalUuid,
    parseOptionalVolume,
    PLAN_EDITABLE_STATUS,
    requirePagu,
    requireTahun,
    requireText,
    requireUuid,
    type PlanStatus,
} from './eprocPlanHelpers.js';

/** Context dispatcher modul (subset yang dipakai). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Scope visibilitas paket RUP: unit actor vs seluruh instansi (monitoring). */
export type PlanListScope = 'organisasi' | 'instansi';

/** Konteks jabatan aktif + tenant konfigurasi (bukan meta user). */
async function workOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<RequestWorkContext> {
    return resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
}

/** Tenant konfigurasi MD/audit dari penempatan jabatan. */
async function configTenantOf(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown> = {},
): Promise<string> {
    const work = await workOf(knex, ctx, params);
    return work.config_tenant_id;
}

/** Instansi actor untuk scope baris plan / plan_item / plan_rkap. */
function instansiIdOf(work: RequestWorkContext): string {
    const id = String(work.instansi_id ?? '').trim();
    if (id === '') {
        throw errValidate(PLAN_MSG.TENANT);
    }
    return id;
}

/** Daftar penempatan jabatan actor (action `user_jabatan_list`). */
export async function planUserJabatanList(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown> = {},
): Promise<Record<string, unknown>[]> {
    return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
}

/** Apakah header plan punya kolom jabatan (skrip 387). */
async function hasPlanWorkColumns(knex: Knex): Promise<boolean> {
    return knex.schema.hasColumn('plan', 'user_jabatan_id');
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(PLAN_MSG.NOT_AVAILABLE);
    }
}

/** Kolom form paket harus sudah dimigrasi. */
async function assertPaketSchema(knex: Knex): Promise<void> {
    await assertTable(knex, 'plan');
    await assertTable(knex, 'plan_item');
    if (!(await knex.schema.hasColumn('plan_item', 'plan_item_status'))) {
        throw errValidate(PLAN_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error CHECK/FK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    const code = (err as { code?: string })?.code;
    if (isPgCheckViolation(err) || code === '23503') {
        throw errValidate(PLAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Tulis jejak audit bila tabel tersedia (`instansiId` = `instansi.instansi_id`). */
async function audit(
    knex: Knex,
    ctx: Ctx,
    instansiId: string,
    entity: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId: instansiId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Ambil header plan milik instansi actor atau 422. */
async function fetchPlan(
    knex: Knex,
    instansiId: string,
    planId: string,
    work?: RequestWorkContext | null,
): Promise<Record<string, unknown>> {
    let q = knex('plan as r').where({ 'r.plan_id': planId, 'r.instansi_id': instansiId });
    if (work) {
        q = applyPlanOrganisasiVisibility(q, work);
    }
    const row = await q.first('r.*');
    if (!row) {
        throw errValidate(PLAN_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Flag join master (dicek dulu — jangan await QueryBuilder Knex). */
type PaketJoinFlags = { hasJenis: boolean; hasMetode: boolean };

/** Cek tabel master untuk label jenis/metode. */
async function paketJoinFlags(knex: Knex): Promise<PaketJoinFlags> {
    return {
        hasJenis: await knex.schema.hasTable(MD_TABLE.jenisPengadaan),
        hasMetode: await knex.schema.hasTable(MD_TABLE.metode),
    };
}

/** Ambil satu paket (item + tahun) atau 422. */
async function fetchPaket(
    knex: Knex,
    instansiId: string,
    itemId: string,
    work?: RequestWorkContext | null,
): Promise<Record<string, unknown>> {
    const join = await paketJoinFlags(knex);
    const row = await paketSelect(knex, instansiId, join, work)
        .where({ 'ri.plan_item_id': itemId })
        .first();
    if (!row) {
        throw errValidate(PLAN_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Query daftar/detail paket — sinkron; jangan di-await sebelum filter selesai. */
function paketSelect(
    knex: Knex,
    instansiId: string,
    join: PaketJoinFlags,
    work?: RequestWorkContext | null,
): Knex.QueryBuilder {
    let q: Knex.QueryBuilder = knex('plan_item as ri')
        .join('plan as r', 'r.plan_id', 'ri.plan_id')
        .where({ 'ri.instansi_id': instansiId });
    if (work) {
        q = applyPlanOrganisasiVisibility(q, work);
    }
    const cols: string[] = [
        'ri.*',
        'r.plan_tahun',
        'r.plan_tipe',
        'r.instansi_id as plan_instansi_id',
        'r.organisasi_id',
        'r.organisasi_kode',
        'r.organisasi_nama',
    ];
    if (join.hasJenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'ri.jenis_pengadaan_id');
        cols.push('jp.jenis_pengadaan_nama');
    }
    if (join.hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'ri.metode_id');
        cols.push('m.metode_nama');
    }
    return q.select(cols);
}

/** Pastikan status header lama boleh diedit (action item_* kompatibilitas). */
function assertEditableStatus(status: unknown, message: string = PLAN_MSG.STATUS_EDIT): void {
    const s = String(status ?? '') as PlanStatus;
    if (!(PLAN_EDITABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(message);
    }
}

/** Stempel organisasi header dari pilihan unit pengusul, atau dari jabatan login. */
function stampFromWorkOrPick(work: RequestWorkContext, pick: OrganisasiStamp | null): OrganisasiStamp {
    if (pick) {
        return pick;
    }
    return {
        instansi_id: instansiIdOf(work),
        organisasi_id: work.organisasi_id,
        organisasi_kode: String(work.organisasi_kode ?? '').trim(),
        organisasi_nama: work.organisasi_nama,
    };
}

/** True bila kolom plan.organisasi_kode sudah ada. */
async function hasOrganisasiKodeColumn(knex: Knex): Promise<boolean> {
    return knex.schema.hasColumn('plan', 'organisasi_kode');
}

/** Cari atau buat header per instansi + tahun + tipe; organisasi dari unit pengusul. */
async function ensureHeader(
    knex: Knex,
    ctx: Ctx,
    instansiId: string,
    planType: string,
    tahun: number,
    work?: RequestWorkContext | null,
    orgStamp?: OrganisasiStamp | null,
): Promise<Record<string, unknown>> {
    const stamp = orgStamp ?? (work ? stampFromWorkOrPick(work, null) : null);
    const orgId = String(stamp?.organisasi_id ?? '').trim();
    const existingQ = knex('plan').where({ instansi_id: instansiId, plan_tahun: tahun, plan_tipe: planType });
    if (orgId) {
        existingQ.andWhere({ organisasi_id: orgId });
    }
    const existing = await existingQ.orderBy('created_at', 'asc').first();
    if (existing) {
        const patch: Record<string, unknown> = {};
        if (stamp) {
            if (!existing.organisasi_id && stamp.organisasi_id) {
                patch.organisasi_id = stamp.organisasi_id;
            }
            if (stamp.organisasi_nama) {
                patch.organisasi_nama = stamp.organisasi_nama;
            }
            if ((await hasOrganisasiKodeColumn(knex)) && stamp.organisasi_kode) {
                patch.organisasi_kode = stamp.organisasi_kode;
            }
        }
        if (Object.keys(patch).length > 0) {
            await knex('plan').where({ plan_id: existing.plan_id }).update(patch);
            return { ...existing, ...patch };
        }
        return existing as Record<string, unknown>;
    }

    const planId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        plan_id: planId,
        instansi_id: instansiId,
        plan_tipe: planType,
        plan_tahun: tahun,
        plan_status: 'aktif',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (stamp) {
        row.organisasi_id = stamp.organisasi_id;
        row.organisasi_nama = stamp.organisasi_nama;
        if (await hasOrganisasiKodeColumn(knex)) {
            row.organisasi_kode = stamp.organisasi_kode || null;
        }
    }
    if (work && (await hasPlanWorkColumns(knex))) {
        row.user_jabatan_id = work.user_jabatan_id;
        row.user_id = work.user_id;
        row.jabatan_id = work.jabatan_id;
        row.jabatan_nama = work.jabatan_nama;
    }
    try {
        await knex('plan').insert(row);
    } catch (err) {
        reraiseDb(err);
    }
    return row;
}

/** Isi field form opsional dari payload. */
function applyFormFields(
    patch: Record<string, unknown>,
    params: Record<string, unknown>,
    keys: string[],
): void {
    for (const key of keys) {
        if (params[key] === undefined) {
            continue;
        }
        if (key === 'jenis_pengadaan_id' || key === 'metode_id') {
            patch[key] = parseOptionalUuid(params[key]);
            continue;
        }
        if (key === 'plan_item_volume') {
            patch[key] = parseOptionalVolume(params[key]);
            continue;
        }
        if (key.startsWith('plan_item_tgl_')) {
            patch[key] = parseOptionalDate(params[key]);
            continue;
        }
        patch[key] = parseOptionalText(params[key]);
    }
}

/** Nama kolom form selain nama/pagu/status. */
const FORM_OPTIONAL_KEYS = [
    'plan_item_unit',
    'jenis_pengadaan_id',
    'plan_item_lokasi',
    'plan_item_uraian',
    'plan_item_latar_belakang',
    'plan_item_tujuan',
    'plan_item_ruang_lingkup',
    'plan_item_volume',
    'plan_item_satuan',
    'plan_item_sumber_anggaran',
    'plan_item_kode_anggaran',
    'metode_id',
    'plan_item_jenis_kontrak',
    'plan_item_tgl_mulai_pengadaan',
    'plan_item_tgl_selesai_pengadaan',
    'plan_item_tgl_target_kontrak',
    'plan_item_tgl_mulai_pelaksanaan',
    'plan_item_tgl_selesai',
    'plan_item_pic',
    'plan_item_unit_kerja',
    'plan_item_catatan',
];

/** Ringkasan buka modul + meta plan. */
export async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    const planBinding = await loadPlanBinding(knex, configTenantId);

    let total = 0;
    if (await knex.schema.hasTable('plan_item')) {
        const countRow = await paketSelect(knex, instansiId, await paketJoinFlags(knex), work)
            .clearSelect()
            .count({ c: '*' })
            .first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        total_plan: total,
        plan_enabled: flags.plan_type !== 'none',
    };
}

/** Cache ada-tidaknya kolom plan_item_kode (skrip 130). */
let kodeColumnCache: boolean | null = null;

/** Apakah plan_item sudah punya kolom plan_item_kode. */
async function hasKodeColumn(knex: Knex | Knex.Transaction): Promise<boolean> {
    if (kodeColumnCache === null) {
        kodeColumnCache = await knex.schema.hasColumn('plan_item', 'plan_item_kode');
    }
    return kodeColumnCache;
}

/** Daftar paket paginasi (filter tahun). */
export async function planList(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    scope: PlanListScope = 'organisasi',
) {
    await assertPaketSchema(knex);
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahunRaw = params.plan_tahun ?? params.tahun;
    const visibilityWork = scope === 'organisasi' ? work : null;

    const join = await paketJoinFlags(knex);
    let q = paketSelect(knex, instansiId, join, visibilityWork);
    if (tahunRaw !== undefined && tahunRaw !== null && String(tahunRaw).trim() !== '') {
        q = q.andWhere({ 'r.plan_tahun': requireTahun(tahunRaw) });
    }
    if (flags.plan_type !== 'none') {
        q = q.andWhere({ 'r.plan_tipe': flags.plan_type });
    }
    // Filter unit pengusul (nama) dan jenis pengadaan.
    const unitFilter = String(params.unit ?? '').trim();
    if (unitFilter !== '') {
        q = q.andWhere({ 'ri.plan_item_unit': unitFilter });
    }
    const jenisFilter = String(params.jenis_pengadaan_id ?? '').trim();
    if (jenisFilter !== '') {
        q = q.andWhere({ 'ri.jenis_pengadaan_id': requireUuid(jenisFilter) });
    }
    const keywordCols = ['ri.plan_item_nama', 'ri.plan_item_unit'];
    if (await hasKodeColumn(knex)) {
        keywordCols.push('ri.plan_item_kode');
    }
    q = applyKeywordIlike(q, keyword, keywordCols);

    // Total pagu untuk kartu ringkasan (mengikuti filter, tanpa filter status).
    const paguRow = (await q.clone().clearSelect().clearOrder().sum({ s: 'ri.plan_item_pagu' }).first()) as
        | Record<string, unknown>
        | undefined;
    const totalPagu = Number(paguRow?.s ?? 0);

    // Hitungan per status untuk kartu ringkasan (tanpa filter status).
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('ri.plan_item_status')
        .select('ri.plan_item_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countsRaw) {
        statusCounts[String(r.plan_item_status)] = countNum(r);
    }

    const statusRaw = String(params.status ?? params.plan_item_status ?? '').trim().toLowerCase();
    if (statusRaw !== '') {
        if (!(PLAN_ITEM_STATUSES as readonly string[]).includes(statusRaw)) {
            throw errValidate(PLAN_MSG.CHECK_FAILED);
        }
        q = q.andWhere({ 'ri.plan_item_status': statusRaw });
    }

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const sort = resolvePlanSort(params.sort_field, params.sort_order, join.hasJenis);
    let ordered = q.clone();
    if (sort) {
        ordered = ordered.orderBy(sort.column, sort.dir).orderBy('ri.plan_item_id', 'asc');
    } else {
        ordered = ordered.orderBy('r.plan_tahun', 'desc').orderBy('ri.updated_at', 'desc');
    }
    const fetched = (await ordered.limit(limit).offset(offset)) as Record<string, unknown>[];

    // Tahun yang tersedia untuk filter (header plan instansi + tipe aktif).
    const tahunRows = (await knex('plan')
        .where({ instansi_id: instansiId })
        .modify((b) => {
            if (flags.plan_type !== 'none') b.andWhere({ plan_tipe: flags.plan_type });
        })
        .distinct('plan_tahun')
        .orderBy('plan_tahun', 'desc')) as Record<string, unknown>[];

    // Selaraskan paket yang masih menunggu dengan hasil approval terminal (mis. jalur tautan publik).
    const rows: Record<string, unknown>[] = [];
    for (const r of fetched) {
        rows.push(
            String(r.plan_item_status) === PLAN_ITEM_STATUS_DIKIRIM
                ? await syncPlanItemApproval(knex, ctx as unknown as EprocCtx, configTenantId, r)
                : r,
        );
    }

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            plan_type: flags.plan_type,
            plan_binding: await loadPlanBinding(knex, configTenantId),
            status_counts: statusCounts,
            total_pagu: totalPagu,
            tahun_options: tahunRows.map((r) => Number(r.plan_tahun)),
        },
    };
}

/** Detail satu paket. */
export async function planGet(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
    scope: PlanListScope = 'organisasi',
) {
    await assertPaketSchema(knex);
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const itemId = requireUuid(params.plan_item_id);
    const visibilityWork = scope === 'organisasi' ? work : null;
    const fetched = await fetchPaket(knex, instansiId, itemId, visibilityWork);
    const row = await syncPlanItemApproval(knex, ctx as unknown as EprocCtx, configTenantId, fetched);
    const flags = await loadFlags(knex, configTenantId);
    return {
        ...row,
        plan_type: flags.plan_type,
        plan_binding: await loadPlanBinding(knex, configTenantId),
        approval: await loadPlanApprovalTimeline(knex, configTenantId, itemId),
        aktivitas: await loadPlanAktivitas(knex, instansiIdOf(work), itemId),
    };
}

/** Buat paket draf; header tahun otomatis. */
export async function planInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);
    assertPlanTipeMatchesFlag(flags, flags.plan_type);

    const tahun = requireTahun(params.plan_tahun ?? params.tahun);
    const nama = requireText(params.plan_item_nama);
    const pagu = requirePagu(params.plan_item_pagu);
    const orgPick = await resolveOrganisasiOnActorHierarchy(
        knex,
        work,
        params.organisasi_id ?? params.plan_item_unit,
    );
    const stamp = stampFromWorkOrPick(work, orgPick);
    const headerInstansiId = stamp.instansi_id || instansiId;
    const header = await ensureHeader(knex, ctx, headerInstansiId, flags.plan_type, tahun, work, stamp);

    const itemId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        plan_item_id: itemId,
        plan_id: header.plan_id,
        instansi_id: headerInstansiId,
        plan_item_nama: nama,
        plan_item_pagu: pagu,
        plan_item_saldo: pagu,
        plan_item_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    applyFormFields(row, params, FORM_OPTIONAL_KEYS);
    if (stamp.organisasi_nama) {
        row.plan_item_unit = stamp.organisasi_nama;
    }

    try {
        await knex.transaction(async (trx) => {
            if (await hasKodeColumn(trx)) {
                // Kunci per instansi + tahun agar dua simpan bersamaan tidak mendapat urutan kode yang sama.
                await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`plan_kode:${headerInstansiId}:${tahun}`]);
                const last = await trx.raw(
                    `SELECT COALESCE(MAX(NULLIF(substring(ri.plan_item_kode FROM '(\\d+)$'), '')::int), 0) AS m
                     FROM plan_item ri JOIN plan r ON r.plan_id = ri.plan_id
                     WHERE ri.instansi_id = ? AND r.plan_tahun = ?`,
                    [headerInstansiId, tahun],
                );
                row.plan_item_kode = formatPlanKode(tahun, Number(last.rows?.[0]?.m ?? 0) + 1);
            }
            await trx('plan_item').insert(row);
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'insert', null, row);

    return {
        result: { ok: true, plan_item_id: itemId, plan_item_kode: row.plan_item_kode ?? null },
        message: 'Paket plan berhasil dibuat.',
    };
}

/** Ubah paket (bukan final). */
export async function planUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.plan_item_id);
    const before = await fetchPaket(knex, instansiId, itemId, work);
    assertItemEditable(before.plan_item_status);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    const orgPick = await resolveOrganisasiOnActorHierarchy(
        knex,
        work,
        params.organisasi_id ?? params.plan_item_unit,
    );
    if (orgPick) {
        const stamp = orgPick;
        const tahun = requireTahun(params.plan_tahun ?? params.tahun ?? before.plan_tahun);
        const header = await ensureHeader(knex, ctx, stamp.instansi_id, flags.plan_type, tahun, work, stamp);
        patch.plan_id = header.plan_id;
        patch.instansi_id = stamp.instansi_id;
        patch.plan_item_unit = stamp.organisasi_nama;
    }

    if (params.plan_item_nama !== undefined) {
        patch.plan_item_nama = requireText(params.plan_item_nama);
    }
    if (params.plan_item_pagu !== undefined) {
        const pagu = requirePagu(params.plan_item_pagu);
        if (pagu !== Number(before.plan_item_pagu)) {
            assertPaguUnlocked(before.plan_item_pagu, before.plan_item_saldo);
            patch.plan_item_pagu = pagu;
            patch.plan_item_saldo = pagu;
        }
    }
    applyFormFields(patch, params, FORM_OPTIONAL_KEYS);

    try {
        await knex('plan_item').where({ plan_item_id: itemId, instansi_id: instansiId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchPaket(knex, instansiId, itemId, work);
    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'update', before, after);

    return {
        result: { ok: true, plan_item_id: itemId },
        message: 'Paket plan berhasil diperbarui.',
    };
}

/** Ajukan paket (draf / dikembalikan) ke approval berjenjang. */
export async function planSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.plan_item_id);
    const before = await fetchPaket(knex, instansiId, itemId, work);
    assertItemCanSubmit(before.plan_item_status);
    assertKirimComplete(before);

    // Alur master (atau matrix lama) dipilih menurut pagu; kegagalan dipetakan ke pesan pengguna.
    try {
        await submitPlanItemForApproval(knex, ctx as unknown as EprocCtx, configTenantId, before);
    } catch (err) {
        mapApprovalMatrixError(err);
    }

    const after = await fetchPaket(knex, instansiId, itemId, work);
    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'submit', before, after);

    return {
        result: { ok: true, plan_item_id: itemId, plan_item_status: PLAN_ITEM_STATUS_DIKIRIM },
        message: 'Paket diajukan untuk persetujuan.',
    };
}

/** Hapus paket (draf, dikembalikan, atau ditolak). */
export async function planDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.plan_item_id);
    const before = await fetchPaket(knex, instansiId, itemId, work);
    assertItemCanDelete(before.plan_item_status);

    await knex('plan_item').where({ plan_item_id: itemId, instansi_id: instansiId }).del();
    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'delete', before, null);

    return {
        result: { ok: true, plan_item_id: itemId },
        message: 'Paket plan dihapus.',
    };
}

/** Picklist jenis pengadaan tenant. */
export async function planJenisPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.jenisPengadaan;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = await configTenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ instansi_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['jenis_pengadaan_nama']);
    return q.clone().orderBy('jenis_pengadaan_nama', 'asc').limit(100).select('jenis_pengadaan_id', 'jenis_pengadaan_nama');
}

/** Picklist unit pengusul: unit organisasi aktif level Direktorat (level_sort 1) milik tenant. */
export async function planUnitPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('organisasi'))) {
        return [];
    }
    const tenantId = await configTenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('organisasi').where({ instansi_id: tenantId, active: 1, level_sort: PLAN_UNIT_LEVEL_SORT });
    q = applyKeywordIlike(q, keyword, ['organisasi_nama', 'organisasi_kode']);
    return q
        .clone()
        .orderBy('organisasi_kode', 'asc')
        .limit(100)
        .select('organisasi_id', 'organisasi_kode', 'organisasi_nama');
}

/** Picklist metode pengadaan tenant. */
export async function planMetodePicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.metode;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = await configTenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ instansi_id: tenantId });
    if (await knex.schema.hasColumn(table, 'metode_aktif')) {
        q = q.andWhere({ metode_aktif: true });
    }
    q = applyKeywordIlike(q, keyword, ['metode_nama', 'metode_kode']);
    return q.clone().orderBy('metode_nama', 'asc').limit(100).select('metode_id', 'metode_kode', 'metode_nama');
}

/** Picklist jenis kontrak tenant (kode + flag). */
export async function planJenisKontrakPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.jenisKontrak;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = await configTenantOf(knex, ctx, params);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ instansi_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['jenis_kontrak_kode', 'jenis_kontrak']);
    return q
        .clone()
        .orderBy('jenis_kontrak', 'asc')
        .limit(100)
        .select(
            'jenis_kontrak_id',
            'jenis_kontrak_kode',
            'jenis_kontrak',
            'is_boq',
            'is_milestone',
            'is_kpi',
            'is_po_turunan',
        );
}

/** Daftar item satu header (kompatibilitas). */
export async function planItemList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'plan_item');
    const work = await workOf(knex, ctx, params);
    const instansiId = instansiIdOf(work);
    const planId = requireUuid(params.plan_id);
    await fetchPlan(knex, instansiId, planId, work);

    const rows = await knex('plan_item')
        .where({ plan_id: planId, instansi_id: instansiId })
        .orderBy('created_at', 'asc')
        .select('*');

    return rows;
}

/** Tambah item pada header lama (kompatibilitas). */
export async function planItemInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'plan_item');
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);

    const planId = requireUuid(params.plan_id);
    const header = await fetchPlan(knex, instansiId, planId, work);
    assertEditableStatus(header.plan_status, PLAN_MSG.STATUS_ITEM);

    const nama = requireText(params.plan_item_nama);
    const pagu = requirePagu(params.plan_item_pagu);
    const kategori = parseOptionalKategori(params.plan_item_kategori);
    const itemId = randomUUID();
    const now = knex.fn.now();

    const row: Record<string, unknown> = {
        plan_item_id: itemId,
        plan_id: planId,
        instansi_id: instansiId,
        plan_item_nama: nama,
        plan_item_pagu: pagu,
        plan_item_saldo: pagu,
        plan_item_kategori: kategori,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (await knex.schema.hasColumn('plan_item', 'plan_item_status')) {
        row.plan_item_status = 'draft';
    }

    try {
        await knex('plan_item').insert(row);
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'insert', null, row);

    return {
        result: { ok: true, plan_item_id: itemId },
        message: 'Item plan ditambahkan.',
    };
}

/** Ubah item header lama (kompatibilitas). */
export async function planItemUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'plan_item');
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.plan_item_id);
    const before = await knex('plan_item')
        .where({ plan_item_id: itemId, instansi_id: instansiId })
        .first();
    if (!before) {
        throw errValidate(PLAN_MSG.NOT_FOUND);
    }
    const header = await fetchPlan(knex, instansiId, String((before as { plan_id: string }).plan_id), work);
    assertEditableStatus(header.plan_status, PLAN_MSG.STATUS_ITEM);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.plan_item_nama !== undefined) {
        patch.plan_item_nama = requireText(params.plan_item_nama);
    }
    if (params.plan_item_pagu !== undefined) {
        const pagu = requirePagu(params.plan_item_pagu);
        patch.plan_item_pagu = pagu;
        patch.plan_item_saldo = pagu;
    }
    if (params.plan_item_kategori !== undefined) {
        patch.plan_item_kategori = parseOptionalKategori(params.plan_item_kategori);
    }

    try {
        await knex('plan_item').where({ plan_item_id: itemId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await knex('plan_item').where({ plan_item_id: itemId }).first();
    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'update', before, after);

    return {
        result: { ok: true, plan_item_id: itemId },
        message: 'Item plan diperbarui.',
    };
}

/** Hapus item header lama (kompatibilitas). */
export async function planItemDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'plan_item');
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.plan_item_id);
    const before = await knex('plan_item')
        .where({ plan_item_id: itemId, instansi_id: instansiId })
        .first();
    if (!before) {
        throw errValidate(PLAN_MSG.NOT_FOUND);
    }
    const header = await fetchPlan(knex, instansiId, String((before as { plan_id: string }).plan_id), work);
    assertEditableStatus(header.plan_status, PLAN_MSG.STATUS_ITEM);

    await knex('plan_item').where({ plan_item_id: itemId }).del();
    await audit(knex, ctx, instansiId, 'plan_item', itemId, 'delete', before, null);

    return {
        result: { ok: true, plan_item_id: itemId },
        message: 'Item plan dihapus.',
    };
}

/** Stub impor E-RKAP. */
export async function planImport(_knex: Knex, ctx: Ctx, _params: Record<string, unknown>) {
    const tenantId = await configTenantOf(_knex, ctx, _params);
    const flags = await loadFlags(_knex, tenantId);
    assertPlanMutateAllowed(flags);
    assertImportStub();
}

/** Daftar paket RUP seluruh instansi (tim pengadaan / monitoring) — hanya status dikirim. */
export async function planMonitoringList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const { status: _s, plan_item_status: _pis, ...rest } = params;
    return planList(knex, ctx, { ...rest, status: PLAN_ITEM_STATUS_DIKIRIM }, 'instansi');
}

/** Detail paket RUP lintas unit instansi (hanya paket sudah dikirim). */
export async function planMonitoringGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const row = (await planGet(knex, ctx, params, 'instansi')) as Record<string, unknown>;
    if (String(row.plan_item_status ?? '') !== PLAN_ITEM_STATUS_DIKIRIM) {
        throw errValidate(PLAN_MSG.NOT_FOUND);
    }
    return row;
}

/** Ringkasan buka modul monitoring (total paket instansi). */
export async function planMonitoringDataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const work = await workOf(knex, ctx, params);
    const configTenantId = work.config_tenant_id;
    const instansiId = instansiIdOf(work);
    const flags = await loadFlags(knex, configTenantId);
    const planBinding = await loadPlanBinding(knex, configTenantId);

    let total = 0;
    if (await knex.schema.hasTable('plan_item')) {
        const countRow = await paketSelect(knex, instansiId, await paketJoinFlags(knex), null)
            .andWhere({ 'ri.plan_item_status': PLAN_ITEM_STATUS_DIKIRIM })
            .clearSelect()
            .count({ c: '*' })
            .first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        total_plan: total,
        plan_enabled: flags.plan_type !== 'none',
    };
}

/** Picklist unit pengusul dari semua paket instansi (filter monitoring). */
export async function planMonitoringUnitPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    await assertTable(knex, 'plan_item');
    const work = await workOf(knex, ctx, params);
    const instansiId = instansiIdOf(work);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('plan_item')
        .where({ instansi_id: instansiId, plan_item_status: PLAN_ITEM_STATUS_DIKIRIM })
        .whereNotNull('plan_item_unit')
        .whereRaw(`trim(plan_item_unit) <> ''`)
        .distinct('plan_item_unit');
    if (keyword !== '') {
        q = applyKeywordIlike(q, keyword, ['plan_item_unit']);
    }
    const rows = (await q.orderBy('plan_item_unit', 'asc').limit(200)) as { plan_item_unit: string }[];
    return rows.map((r) => ({
        organisasi_id: null,
        organisasi_kode: null,
        organisasi_nama: String(r.plan_item_unit ?? '').trim(),
    }));
}
