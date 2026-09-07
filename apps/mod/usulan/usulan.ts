import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertEditableStatus,
    assertJustifikasiIfPenunjukan,
    assertPrakondisiRefs,
    assertStandaloneRequestForm,
    computeSaldoAfterRelease,
    computeSaldoAfterReserve,
    USULAN_MSG,
    isPgCheckViolation,
    isPgUniqueViolation,
    loadPlanBinding,
    loadTimOtomatisAmbang,
    mapApprovalMatrixError,
    mapInstanceStatusToUsulan,
    parseOptionalHps,
    parseOptionalUuid,
    requireHps,
    requireText,
    requireUuid,
    USULAN_SUBMITTABLE_STATUS,
    validatePaguBinding,
    verifyPrakondisiSigned,
    type UsulanStatus,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(USULAN_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(USULAN_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err) || isPgCheckViolation(err)) {
        throw errValidate(USULAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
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
        tenantId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Ambil header usulan milik tenant atau 422. */
async function fetchUsulan(
    knex: Knex,
    tenantId: string,
    usulanId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('usulan').where({ usulan_id: usulanId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(USULAN_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** True bila kolom usulan_saldo_reserved tersedia. */
async function hasSaldoReservedCol(knex: Knex): Promise<boolean> {
    try {
        return await knex.schema.hasColumn('usulan', 'usulan_saldo_reserved');
    } catch {
        return false;
    }
}

/** Baca flag reserved dari baris (fallback false). */
function isSaldoReserved(row: Record<string, unknown>): boolean {
    const v = row.usulan_saldo_reserved;
    return v === true || v === 1 || v === 't' || v === 'true';
}

/** Reservasi pagu: kurangi saldo item + tandai usulan. */
async function reserveSaldo(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        usulanId: string;
        rencanaItemId: string;
        hps: number;
        userId: string;
        hasReservedCol: boolean;
    },
): Promise<void> {
    const item = await trx('rencana_item')
        .where({ rencana_item_id: opts.rencanaItemId, tenant_id: opts.tenantId })
        .forUpdate()
        .first();
    if (!item) {
        throw errValidate(USULAN_MSG.RENCANA_ITEM_NOT_FOUND);
    }
    const saldo = Number((item as { rencana_item_saldo?: unknown }).rencana_item_saldo);
    const next = computeSaldoAfterReserve(saldo, opts.hps);
    if (next < 0) {
        throw errValidate(USULAN_MSG.PAGU_EXCEEDED);
    }
    const now = trx.fn.now();
    await trx('rencana_item').where({ rencana_item_id: opts.rencanaItemId }).update({
        rencana_item_saldo: next,
        updated_by: opts.userId,
        updated_at: now,
    });
    if (opts.hasReservedCol) {
        await trx('usulan').where({ usulan_id: opts.usulanId }).update({
            usulan_saldo_reserved: true,
            updated_by: opts.userId,
            updated_at: now,
        });
    }
}

/** Lepas reservasi pagu bila sebelumnya direserve. */
async function releaseSaldoIfNeeded(
    trx: Knex,
    opts: {
        tenantId: string;
        row: Record<string, unknown>;
        userId: string;
        hasReservedCol: boolean;
    },
): Promise<void> {
    // Tanpa kolom flag: jangan release spekulatif (hindari inflate saldo di mode loose).
    if (!opts.hasReservedCol || !isSaldoReserved(opts.row)) {
        return;
    }
    const itemId = String(opts.row.rencana_item_id ?? '').trim();
    const hps = Number(opts.row.usulan_hps);
    if (itemId === '' || !Number.isFinite(hps) || hps < 0) {
        return;
    }
    if (!(await trx.schema.hasTable('rencana_item'))) {
        return;
    }
    const item = await trx('rencana_item')
        .where({ rencana_item_id: itemId, tenant_id: opts.tenantId })
        .forUpdate()
        .first();
    if (!item) {
        return;
    }
    const saldo = Number((item as { rencana_item_saldo?: unknown }).rencana_item_saldo);
    const next = computeSaldoAfterRelease(saldo, hps);
    const now = trx.fn.now();
    await trx('rencana_item').where({ rencana_item_id: itemId }).update({
        rencana_item_saldo: next,
        updated_by: opts.userId,
        updated_at: now,
    });
    if (opts.hasReservedCol) {
        await trx('usulan').where({ usulan_id: opts.row.usulan_id }).update({
            usulan_saldo_reserved: false,
            updated_by: opts.userId,
            updated_at: now,
        });
    }
}

/**
 * Selaraskan status usulan dengan instance approval terminal (tipe dokumen usulan).
 * Saat ditolak/dikembalikan: release saldo bila pernah direserve.
 * Saat disetujui: commit (saldo tetap terpotong; clear flag reserved tanpa menambah saldo).
 */
async function syncApprovalStatus(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const status = String(row.usulan_status ?? '');
    if (status !== 'pending' && status !== 'dikirim') {
        return row;
    }
    if (!(await knex.schema.hasTable('approval_instance'))) {
        return row;
    }

    const instance = await knex('approval_instance')
        .where({
            tenant_id: tenantId,
            approval_instance_tipe_dokumen: 'usulan',
            approval_instance_dokumen_id: String(row.usulan_id),
        })
        .orderBy('updated_at', 'desc')
        .first();

    if (!instance) {
        return row;
    }

    const mapped = mapInstanceStatusToUsulan(
        String((instance as { approval_instance_status?: string }).approval_instance_status ?? ''),
    );
    if (!mapped || mapped === row.usulan_status) {
        return row;
    }

    const reservedCol = await hasSaldoReservedCol(knex);

    await knex.transaction(async (trx) => {
        const now = trx.fn.now();
        if (mapped === 'ditolak' || mapped === 'dikembalikan') {
            await releaseSaldoIfNeeded(trx, {
                tenantId,
                row,
                userId: ctx.userId,
                hasReservedCol: reservedCol,
            });
        } else if (mapped === 'disetujui' && reservedCol) {
            // Commit reservasi: flag off tanpa menambah saldo kembali
            await trx('usulan').where({ usulan_id: row.usulan_id }).update({
                usulan_saldo_reserved: false,
            });
        }

        await trx('usulan').where({ usulan_id: row.usulan_id }).update({
            usulan_status: mapped,
            updated_by: ctx.userId,
            updated_at: now,
            approved_by: mapped === 'disetujui' ? ctx.userId : row.approved_by,
        });
    });

    return {
        ...row,
        usulan_status: mapped,
        usulan_saldo_reserved: mapped === 'disetujui' || mapped === 'ditolak' || mapped === 'dikembalikan'
            ? false
            : row.usulan_saldo_reserved,
        approved_by: mapped === 'disetujui' ? ctx.userId : row.approved_by,
    };
}

/** Sisip anggota group kepatuhan (+ keu opsional) bila HPS ≥ ambang. */
async function ensureTimOtomatis(
    knex: Knex,
    opts: {
        tenantId: string;
        usulanId: string;
        hps: number;
        userId: string;
    },
): Promise<number> {
    const ambang = await loadTimOtomatisAmbang(knex, opts.tenantId);
    if (ambang === null || opts.hps < ambang) {
        return 0;
    }
    if (!(await knex.schema.hasTable('fw_group_has_users'))) {
        return 0;
    }
    if (!(await knex.schema.hasTable('usulan_tim'))) {
        return 0;
    }

    const groups = ['kepatuhan', 'keu'];
    const members = await knex('fw_group_has_users')
        .whereIn('group_id', groups)
        .select('user_id', 'group_id');

    let inserted = 0;
    const now = knex.fn.now();
    for (const m of members as { user_id: string; group_id: string }[]) {
        const uid = String(m.user_id ?? '').trim();
        if (uid === '') {
            continue;
        }
        const exists = await knex('usulan_tim')
            .where({ usulan_id: opts.usulanId, user_id: uid })
            .first();
        if (exists) {
            continue;
        }
        const peran = m.group_id === 'keu' ? 'keu' : 'kepatuhan';
        try {
            await knex('usulan_tim').insert({
                usulan_tim_id: randomUUID(),
                tenant_id: opts.tenantId,
                usulan_id: opts.usulanId,
                user_id: uid,
                usulan_tim_peran: peran,
                usulan_tim_otomatis: true,
                created_by: opts.userId,
                updated_by: opts.userId,
                created_at: now,
                updated_at: now,
            });
            inserted += 1;
        } catch (err) {
            if (isPgUniqueViolation(err)) {
                continue;
            }
            throw err;
        }
    }
    return inserted;
}

/** Upsert baris usulan_detail. */
async function upsertDetail(
    knex: Knex,
    opts: {
        tenantId: string;
        usulanId: string;
        userId: string;
        detail: Record<string, unknown>;
    },
): Promise<void> {
    if (!(await knex.schema.hasTable('usulan_detail'))) {
        return;
    }
    const now = knex.fn.now();
    const payload = {
        usulan_ruang_lingkup: opts.detail.usulan_ruang_lingkup ?? null,
        usulan_justifikasi: opts.detail.usulan_justifikasi ?? null,
        usulan_penunjukan_ke: opts.detail.usulan_penunjukan_ke ?? null,
        usulan_potensi_kenaikan_harga: opts.detail.usulan_potensi_kenaikan_harga ?? null,
        updated_by: opts.userId,
        updated_at: now,
    };
    const existing = await knex('usulan_detail').where({ usulan_id: opts.usulanId }).first();
    if (existing) {
        await knex('usulan_detail').where({ usulan_id: opts.usulanId }).update(payload);
        return;
    }
    await knex('usulan_detail').insert({
        usulan_id: opts.usulanId,
        tenant_id: opts.tenantId,
        ...payload,
        created_by: opts.userId,
        created_at: now,
    });
}

/** Ringkasan buka modul + meta flag. */
async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const planBinding = await loadPlanBinding(knex, tenantId);
    const timAmbang = await loadTimOtomatisAmbang(knex, tenantId);

    let total = 0;
    if (await knex.schema.hasTable('usulan')) {
        const countRow = await knex('usulan').where({ tenant_id: tenantId }).count({ c: '*' }).first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        request_form: flags.request_form,
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        usulan_hps_tim_otomatis: timAmbang,
        total_usulan: total,
        standalone_active: flags.request_form === 'standalone_form',
    };
}

/** Daftar usulan paginasi. */
async function usulanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unitId = String(params.unit_id ?? '').trim();
    const status = String(params.usulan_status ?? params.status ?? '').trim();

    let q = knex('usulan').where({ tenant_id: tenantId });
    if (unitId !== '') {
        q = q.andWhere({ unit_id: unitId });
    }
    if (status !== '') {
        q = q.andWhere({ usulan_status: status });
    }
    q = applyKeywordIlike(q, keyword, ['usulan_judul', 'usulan_deskripsi', 'unit_id']);

    const countRow = await q.clone().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = (await q
        .clone()
        .orderBy('updated_at', 'desc')
        .limit(limit)
        .offset(offset)
        .select('*')) as Record<string, unknown>[];

    const synced = [];
    for (const row of rows) {
        synced.push(await syncApprovalStatus(knex, ctx, tenantId, row));
    }

    return {
        ...listResponse(synced, total, page, limit),
        summary: {
            plan_type: flags.plan_type,
            plan_binding: await loadPlanBinding(knex, tenantId),
            request_form: flags.request_form,
        },
    };
}

/** Detail usulan + anak. */
async function usulanGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const usulanId = requireUuid(params.usulan_id);
    let row = await fetchUsulan(knex, tenantId, usulanId);
    row = await syncApprovalStatus(knex, ctx, tenantId, row);

    const detail = (await knex.schema.hasTable('usulan_detail'))
        ? await knex('usulan_detail').where({ usulan_id: usulanId }).first()
        : null;
    const dokumen = (await knex.schema.hasTable('usulan_dokumen'))
        ? await knex('usulan_dokumen').where({ usulan_id: usulanId }).orderBy('created_at', 'desc')
        : [];
    const tim = (await knex.schema.hasTable('usulan_tim'))
        ? await knex('usulan_tim').where({ usulan_id: usulanId }).orderBy('created_at', 'asc')
        : [];
    let vendors: unknown[] = [];
    if (await knex.schema.hasTable('usulan_vendor')) {
        if (await knex.schema.hasTable('vendor')) {
            vendors = await knex('usulan_vendor as uv')
                .leftJoin('vendor as v', 'v.vendor_id', 'uv.vendor_id')
                .where({ 'uv.usulan_id': usulanId })
                .select(
                    'uv.*',
                    'v.vendor_nama',
                    'v.vendor_npwp',
                    'v.vendor_status',
                )
                .orderBy('uv.created_at', 'asc');
        } else {
            vendors = await knex('usulan_vendor').where({ usulan_id: usulanId }).orderBy('created_at', 'asc');
        }
    }

    let metode: Record<string, unknown> | null = null;
    if (row.metode_id && (await knex.schema.hasTable(MD_TABLE.metode))) {
        metode =
            ((await knex(MD_TABLE.metode)
                .where({ metode_id: row.metode_id, tenant_id: tenantId })
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    let rencanaItem: Record<string, unknown> | null = null;
    if (row.rencana_item_id && (await knex.schema.hasTable('rencana_item'))) {
        rencanaItem =
            ((await knex('rencana_item')
                .where({ rencana_item_id: row.rencana_item_id, tenant_id: tenantId })
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    const flags = await loadFlags(knex, tenantId);
    return {
        ...row,
        detail: detail ?? null,
        dokumen,
        tim,
        vendors,
        metode,
        rencana_item: rencanaItem,
        plan_type: flags.plan_type,
        plan_binding: await loadPlanBinding(knex, tenantId),
        request_form: flags.request_form,
    };
}

/** Buat usulan draft (+ detail opsional). */
async function usulanInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const judul = requireText(params.usulan_judul, USULAN_MSG.JUDUL_REQUIRED);
    const metodeId = requireUuid(params.metode_id, USULAN_MSG.METODE_REQUIRED);
    const hps = parseOptionalHps(params.usulan_hps);
    const unitId = String(params.unit_id ?? '').trim() || null;
    const rencanaItemId = parseOptionalUuid(params.rencana_item_id);
    const prinsipId = parseOptionalUuid(params.prinsip_id);
    const anggaranId = parseOptionalUuid(params.anggaran_id);
    assertPrakondisiRefs(flags, prinsipId, anggaranId);
    const deskripsi = String(params.usulan_deskripsi ?? '').trim() || null;

    if (await knex.schema.hasTable(MD_TABLE.metode)) {
        const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first();
        if (!metode) {
            throw errValidate(USULAN_MSG.METODE_REQUIRED);
        }
    }

    const usulanId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        usulan_id: usulanId,
        tenant_id: tenantId,
        unit_id: unitId,
        metode_id: metodeId,
        rencana_item_id: rencanaItemId,
        prinsip_id: prinsipId,
        anggaran_id: anggaranId,
        usulan_judul: judul,
        usulan_deskripsi: deskripsi,
        usulan_hps: hps,
        usulan_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (await hasSaldoReservedCol(knex)) {
        row.usulan_saldo_reserved = false;
    }

    try {
        await knex.transaction(async (trx) => {
            await trx('usulan').insert(row);
            const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
            await upsertDetail(trx, {
                tenantId,
                usulanId,
                userId: ctx.userId,
                detail: {
                    usulan_ruang_lingkup: detailIn.usulan_ruang_lingkup ?? null,
                    usulan_justifikasi: detailIn.usulan_justifikasi ?? null,
                    usulan_penunjukan_ke: detailIn.usulan_penunjukan_ke ?? null,
                    usulan_potensi_kenaikan_harga: detailIn.usulan_potensi_kenaikan_harga ?? null,
                },
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'usulan', usulanId, 'insert', null, row);

    return {
        result: { ok: true, usulan_id: usulanId },
        message: 'Usulan berhasil dibuat.',
    };
}

/** Ubah usulan draft/dikembalikan. */
async function usulanUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const before = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(before.usulan_status);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.usulan_judul !== undefined) {
        patch.usulan_judul = requireText(params.usulan_judul, USULAN_MSG.JUDUL_REQUIRED);
    }
    if (params.usulan_deskripsi !== undefined) {
        patch.usulan_deskripsi = String(params.usulan_deskripsi ?? '').trim() || null;
    }
    if (params.usulan_hps !== undefined) {
        patch.usulan_hps = parseOptionalHps(params.usulan_hps);
    }
    if (params.metode_id !== undefined) {
        patch.metode_id = requireUuid(params.metode_id, USULAN_MSG.METODE_REQUIRED);
    }
    if (params.unit_id !== undefined) {
        patch.unit_id = String(params.unit_id ?? '').trim() || null;
    }
    if (params.rencana_item_id !== undefined) {
        patch.rencana_item_id = parseOptionalUuid(params.rencana_item_id);
    }
    if (params.prinsip_id !== undefined) {
        patch.prinsip_id = parseOptionalUuid(params.prinsip_id);
    }
    if (params.anggaran_id !== undefined) {
        patch.anggaran_id = parseOptionalUuid(params.anggaran_id);
    }

    const nextPrinsipId = params.prinsip_id !== undefined
        ? parseOptionalUuid(params.prinsip_id)
        : parseOptionalUuid(before.prinsip_id);
    const nextAnggaranId = params.anggaran_id !== undefined
        ? parseOptionalUuid(params.anggaran_id)
        : parseOptionalUuid(before.anggaran_id);
    assertPrakondisiRefs(flags, nextPrinsipId, nextAnggaranId);

    try {
        await knex.transaction(async (trx) => {
            await trx('usulan').where({ usulan_id: usulanId }).update(patch);
            if (params.detail !== undefined || params.usulan_justifikasi !== undefined) {
                const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
                await upsertDetail(trx, {
                    tenantId,
                    usulanId,
                    userId: ctx.userId,
                    detail: {
                        usulan_ruang_lingkup: detailIn.usulan_ruang_lingkup,
                        usulan_justifikasi: detailIn.usulan_justifikasi,
                        usulan_penunjukan_ke: detailIn.usulan_penunjukan_ke,
                        usulan_potensi_kenaikan_harga: detailIn.usulan_potensi_kenaikan_harga,
                    },
                });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchUsulan(knex, tenantId, usulanId);
    await audit(knex, ctx, tenantId, 'usulan', usulanId, 'update', before, after);

    return {
        result: { ok: true, usulan_id: usulanId },
        message: 'Usulan berhasil diperbarui.',
    };
}

/** Submit: validasi + reserve saldo + startApproval + status pending. */
async function usulanSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const before = await fetchUsulan(knex, tenantId, usulanId);
    const status = String(before.usulan_status ?? '') as UsulanStatus;
    if (!(USULAN_SUBMITTABLE_STATUS as readonly string[]).includes(status)) {
        throw errValidate(USULAN_MSG.STATUS_SUBMIT);
    }

    const judul = requireText(before.usulan_judul, USULAN_MSG.JUDUL_REQUIRED);
    const metodeId = requireUuid(before.metode_id, USULAN_MSG.METODE_REQUIRED);
    const hps = requireHps(before.usulan_hps);
    const rencanaItemId = parseOptionalUuid(before.rencana_item_id);
    const prinsipId = parseOptionalUuid(before.prinsip_id);
    const anggaranId = parseOptionalUuid(before.anggaran_id);
    assertPrakondisiRefs(flags, prinsipId, anggaranId);
    await verifyPrakondisiSigned(knex, tenantId, flags, prinsipId, anggaranId);
    const planBinding = await loadPlanBinding(knex, tenantId);

    let metodeKode = '';
    if (await knex.schema.hasTable(MD_TABLE.metode)) {
        const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first();
        if (!metode) {
            throw errValidate(USULAN_MSG.METODE_REQUIRED);
        }
        metodeKode = String((metode as { metode_kode?: unknown }).metode_kode ?? '');
    }

    const detail = (await knex.schema.hasTable('usulan_detail'))
        ? await knex('usulan_detail').where({ usulan_id: usulanId }).first()
        : null;
    assertJustifikasiIfPenunjukan(
        metodeKode,
        (detail as { usulan_justifikasi?: unknown } | null)?.usulan_justifikasi,
    );

    let saldo: number | null = null;
    if (rencanaItemId && (await knex.schema.hasTable('rencana_item'))) {
        const item = await knex('rencana_item')
            .where({ rencana_item_id: rencanaItemId, tenant_id: tenantId })
            .first();
        if (item) {
            saldo = Number((item as { rencana_item_saldo?: unknown }).rencana_item_saldo);
        }
    }

    const multiRaw = params.rencana_item_ids;
    const multipleItemIds = Array.isArray(multiRaw)
        ? multiRaw.map((x) => String(x))
        : typeof multiRaw === 'string' && multiRaw.trim() !== ''
          ? multiRaw.split(',').map((x) => x.trim())
          : [];

    const pagu = validatePaguBinding({
        planType: flags.plan_type,
        planBinding,
        hps,
        rencanaItemId,
        saldo,
        multipleItemIds,
    });
    if (pagu.block) {
        throw errValidate(pagu.warning || USULAN_MSG.PAGU_EXCEEDED);
    }

    await ensureTimOtomatis(knex, {
        tenantId,
        usulanId,
        hps,
        userId: ctx.userId,
    });

    const reservedCol = await hasSaldoReservedCol(knex);
    const dokumen = (await knex.schema.hasTable('usulan_dokumen'))
        ? await knex('usulan_dokumen').where({ usulan_id: usulanId })
        : [];
    const tim = (await knex.schema.hasTable('usulan_tim'))
        ? await knex('usulan_tim').where({ usulan_id: usulanId })
        : [];
    const vendors = (await knex.schema.hasTable('usulan_vendor'))
        ? await knex('usulan_vendor').where({ usulan_id: usulanId })
        : [];

    try {
        await knex.transaction(async (trx) => {
            if (pagu.shouldReserve && rencanaItemId) {
                await reserveSaldo(trx, {
                    tenantId,
                    usulanId,
                    rencanaItemId,
                    hps,
                    userId: ctx.userId,
                    hasReservedCol: reservedCol,
                });
            }

            await startApproval(trx, ctx as unknown as EprocCtx, {
                tipeDokumen: 'usulan',
                dokumenId: usulanId,
                snapshot: {
                    usulan: { ...before, usulan_judul: judul, usulan_hps: hps },
                    detail,
                    dokumen,
                    tim,
                    vendors,
                },
            });

            const now = trx.fn.now();
            await trx('usulan').where({ usulan_id: usulanId }).update({
                usulan_status: 'pending',
                updated_by: ctx.userId,
                updated_at: now,
            });
        });
    } catch (err) {
        mapApprovalMatrixError(err);
    }

    await audit(knex, ctx, tenantId, 'usulan', usulanId, 'submit', before, {
        ...before,
        usulan_status: 'pending',
    });

    return {
        result: {
            ok: true,
            usulan_id: usulanId,
            usulan_status: 'pending',
            warning: pagu.warning ?? null,
            saldo_reserved: pagu.shouldReserve,
        },
        message: pagu.warning
            ? `Usulan diajukan untuk persetujuan. Catatan: ${pagu.warning}`
            : 'Usulan diajukan untuk persetujuan.',
    };
}

/** Sinkron anggota tim manual (jangan hapus otomatis kecuali clear_otomatis). */
async function usulanTimSync(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_tim');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const membersRaw = params.members ?? params.tim ?? [];
    if (!Array.isArray(membersRaw)) {
        throw errValidate(USULAN_MSG.TIM_REQUIRED);
    }
    const clearOtomatis = params.clear_otomatis === true || params.clear_otomatis === 1;

    const members: { user_id: string; usulan_tim_peran: string }[] = [];
    for (const m of membersRaw) {
        const row = m as Record<string, unknown>;
        const uid = requireText(row.user_id, USULAN_MSG.TIM_REQUIRED);
        const peran = requireText(row.usulan_tim_peran ?? row.peran ?? 'anggota', USULAN_MSG.TIM_REQUIRED);
        members.push({ user_id: uid, usulan_tim_peran: peran });
    }

    const now = knex.fn.now();
    await knex.transaction(async (trx) => {
        let delQ = trx('usulan_tim').where({ usulan_id: usulanId, tenant_id: tenantId });
        if (!clearOtomatis) {
            delQ = delQ.andWhere({ usulan_tim_otomatis: false });
        }
        await delQ.del();

        for (const m of members) {
            const exists = await trx('usulan_tim')
                .where({ usulan_id: usulanId, user_id: m.user_id })
                .first();
            if (exists) {
                await trx('usulan_tim')
                    .where({ usulan_tim_id: (exists as { usulan_tim_id: string }).usulan_tim_id })
                    .update({
                        usulan_tim_peran: m.usulan_tim_peran,
                        usulan_tim_otomatis: false,
                        updated_by: ctx.userId,
                        updated_at: now,
                    });
                continue;
            }
            await trx('usulan_tim').insert({
                usulan_tim_id: randomUUID(),
                tenant_id: tenantId,
                usulan_id: usulanId,
                user_id: m.user_id,
                usulan_tim_peran: m.usulan_tim_peran,
                usulan_tim_otomatis: false,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        }
    });

    const tim = await knex('usulan_tim').where({ usulan_id: usulanId }).orderBy('created_at', 'asc');
    await audit(knex, ctx, tenantId, 'usulan_tim', usulanId, 'sync', null, tim);

    return {
        result: { ok: true, usulan_id: usulanId, tim },
        message: 'Tim usulan disinkronkan.',
    };
}

/** Undang vendor aktif. */
async function usulanVendorAdd(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_vendor');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const vendorId = requireUuid(params.vendor_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    if (!(await knex.schema.hasTable('vendor'))) {
        throw errValidate(USULAN_MSG.VENDOR_NOT_FOUND);
    }
    const vendor = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!vendor) {
        throw errValidate(USULAN_MSG.VENDOR_NOT_FOUND);
    }
    if (String((vendor as { vendor_status?: unknown }).vendor_status) !== 'active') {
        throw errValidate(USULAN_MSG.VENDOR_INACTIVE);
    }

    const id = randomUUID();
    const now = knex.fn.now();
    try {
        await knex('usulan_vendor').insert({
            usulan_vendor_id: id,
            tenant_id: tenantId,
            usulan_id: usulanId,
            vendor_id: vendorId,
            usulan_vendor_diundang_pada: now,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'usulan_vendor', id, 'add', null, { usulan_id: usulanId, vendor_id: vendorId });

    return {
        result: { ok: true, usulan_vendor_id: id, vendor_id: vendorId },
        message: 'Penyedia diundang ke usulan.',
    };
}

/** Hapus undangan vendor. */
async function usulanVendorRemove(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_vendor');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const uvId = parseOptionalUuid(params.usulan_vendor_id);
    const vendorId = parseOptionalUuid(params.vendor_id);
    if (!uvId && !vendorId) {
        throw errValidate(USULAN_MSG.REQUIRED_FIELD);
    }

    let q = knex('usulan_vendor').where({ usulan_id: usulanId, tenant_id: tenantId });
    if (uvId) {
        q = q.andWhere({ usulan_vendor_id: uvId });
    } else if (vendorId) {
        q = q.andWhere({ vendor_id: vendorId });
    }
    const before = await q.clone().first();
    if (!before) {
        throw errValidate(USULAN_MSG.NOT_FOUND);
    }
    await q.del();
    await audit(
        knex,
        ctx,
        tenantId,
        'usulan_vendor',
        String((before as { usulan_vendor_id: string }).usulan_vendor_id),
        'remove',
        before,
        null,
    );

    return {
        result: { ok: true },
        message: 'Undangan penyedia dihapus.',
    };
}

/** Daftar lampiran. */
async function usulanDokumenList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_dokumen');
    const tenantId = tenantOf(ctx);
    const usulanId = requireUuid(params.usulan_id);
    await fetchUsulan(knex, tenantId, usulanId);
    const rows = await knex('usulan_dokumen')
        .where({ usulan_id: usulanId, tenant_id: tenantId })
        .orderBy('created_at', 'desc');
    return rows;
}

/** Tambah lampiran (URL/meta — unggah file di luar scope). */
async function usulanDokumenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_dokumen');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const jenis = requireText(params.usulan_dokumen_jenis, USULAN_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params.usulan_dokumen_url, USULAN_MSG.DOKUMEN_REQUIRED);
    const nama = String(params.usulan_dokumen_nama ?? '').trim() || null;

    const id = randomUUID();
    const now = knex.fn.now();
    const row = {
        usulan_dokumen_id: id,
        tenant_id: tenantId,
        usulan_id: usulanId,
        usulan_dokumen_jenis: jenis,
        usulan_dokumen_url: url,
        usulan_dokumen_nama: nama,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    await knex('usulan_dokumen').insert(row);
    await audit(knex, ctx, tenantId, 'usulan_dokumen', id, 'insert', null, row);

    return {
        result: { ok: true, usulan_dokumen_id: id },
        message: 'Lampiran ditambahkan.',
    };
}

/** Hapus lampiran. */
async function usulanDokumenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_dokumen');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const dokumenId = requireUuid(params.usulan_dokumen_id);
    const before = await knex('usulan_dokumen')
        .where({ usulan_dokumen_id: dokumenId, usulan_id: usulanId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(USULAN_MSG.NOT_FOUND);
    }
    await knex('usulan_dokumen').where({ usulan_dokumen_id: dokumenId }).del();
    await audit(knex, ctx, tenantId, 'usulan_dokumen', dokumenId, 'delete', before, null);

    return {
        result: { ok: true },
        message: 'Lampiran dihapus.',
    };
}

/** Picklist metode aktif tenant. */
async function usulanMetodePicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.metode);
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(MD_TABLE.metode).where({ tenant_id: tenantId });
    if (await knex.schema.hasColumn(MD_TABLE.metode, 'metode_aktif')) {
        q = q.andWhere({ metode_aktif: true });
    }
    q = applyKeywordIlike(q, keyword, ['metode_nama', 'metode_kode']);
    const rows = await q
        .clone()
        .orderBy('metode_nama', 'asc')
        .limit(100)
        .select('metode_id', 'metode_kode', 'metode_nama');
    return rows;
}

/** Picklist vendor active. */
async function usulanVendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('vendor').where({ tenant_id: tenantId, vendor_status: 'active' });
    q = applyKeywordIlike(q, keyword, ['vendor_nama', 'vendor_npwp']);
    const rows = await q
        .clone()
        .orderBy('vendor_nama', 'asc')
        .limit(100)
        .select('vendor_id', 'vendor_nama', 'vendor_npwp', 'vendor_status');
    return rows;
}

/** Picklist item rencana (aktif header) untuk ikatan pagu. */
async function usulanRencanaItemPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('rencana_item'))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('rencana_item as ri')
        .join('rencana as r', 'r.rencana_id', 'ri.rencana_id')
        .where({ 'ri.tenant_id': tenantId, 'r.rencana_status': 'aktif' });
    if (flags.plan_type !== 'none') {
        q = q.andWhere({ 'r.rencana_tipe': flags.plan_type });
    }
    q = applyKeywordIlike(q, keyword, ['ri.rencana_item_nama', 'r.unit_id']);
    const rows = await q
        .clone()
        .orderBy('ri.rencana_item_nama', 'asc')
        .limit(100)
        .select(
            'ri.rencana_item_id',
            'ri.rencana_item_nama',
            'ri.rencana_item_pagu',
            'ri.rencana_item_saldo',
            'r.rencana_tahun',
            'r.unit_id',
            'r.rencana_tipe',
        );
    return rows;
}

/** Handler modul usulan. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList(knex, ctx);
        case 'usulan_list':
            return usulanList(knex, ctx, params);
        case 'usulan_get':
            return usulanGet(knex, ctx, params);
        case 'usulan_insert':
            return usulanInsert(knex, ctx, params);
        case 'usulan_update':
            return usulanUpdate(knex, ctx, params);
        case 'usulan_submit':
            return usulanSubmit(knex, ctx, params);
        case 'usulan_tim_sync':
            return usulanTimSync(knex, ctx, params);
        case 'usulan_vendor_add':
            return usulanVendorAdd(knex, ctx, params);
        case 'usulan_vendor_remove':
            return usulanVendorRemove(knex, ctx, params);
        case 'usulan_dokumen_list':
            return usulanDokumenList(knex, ctx, params);
        case 'usulan_dokumen_insert':
            return usulanDokumenInsert(knex, ctx, params);
        case 'usulan_dokumen_delete':
            return usulanDokumenDelete(knex, ctx, params);
        case 'usulan_metode_picklist':
            return usulanMetodePicklist(knex, ctx, params);
        case 'usulan_vendor_picklist':
            return usulanVendorPicklist(knex, ctx, params);
        case 'usulan_rencana_item_picklist':
            return usulanRencanaItemPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
