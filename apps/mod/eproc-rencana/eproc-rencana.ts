import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertImportStub,
    assertPlanMutateAllowed,
    assertRencanaTipeMatchesFlag,
    EPROC_RENCANA_MSG,
    isPgCheckViolation,
    loadPlanBinding,
    mapApprovalMatrixError,
    mapInstanceStatusToRencana,
    parseOptionalKategori,
    RENCANA_EDITABLE_STATUS,
    requirePagu,
    requireTahun,
    requireText,
    requireUuid,
    type RencanaStatus,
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
        throw errValidate(EPROC_RENCANA_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(EPROC_RENCANA_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgCheckViolation(err)) {
        throw errValidate(EPROC_RENCANA_MSG.CHECK_FAILED);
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

/** Ambil header rencana milik tenant atau 422. */
async function fetchRencana(
    knex: Knex,
    tenantId: string,
    rencanaId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('rencana').where({ rencana_id: rencanaId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(EPROC_RENCANA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Pastikan status boleh diedit. */
function assertEditableStatus(status: unknown, message: string = EPROC_RENCANA_MSG.STATUS_EDIT): void {
    const s = String(status ?? '') as RencanaStatus;
    if (!(RENCANA_EDITABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(message);
    }
}

/**
 * Selaraskan status header dengan instance approval terminal (tipe dokumen rencana).
 * Dipanggil saat get/list detail menunggu_approval.
 */
async function syncApprovalStatus(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    if (String(row.rencana_status) !== 'menunggu_approval') {
        return row;
    }
    if (!(await knex.schema.hasTable('approval_instance'))) {
        return row;
    }

    const instance = await knex('approval_instance')
        .where({
            tenant_id: tenantId,
            approval_instance_tipe_dokumen: 'rencana',
            approval_instance_dokumen_id: String(row.rencana_id),
        })
        .orderBy('updated_at', 'desc')
        .first();

    if (!instance) {
        return row;
    }

    const mapped = mapInstanceStatusToRencana(
        String((instance as { approval_instance_status?: string }).approval_instance_status ?? ''),
    );
    if (!mapped || mapped === row.rencana_status) {
        return row;
    }

    const now = knex.fn.now();
    await knex('rencana').where({ rencana_id: row.rencana_id }).update({
        rencana_status: mapped,
        updated_by: ctx.userId,
        updated_at: now,
        approved_by: mapped === 'aktif' ? ctx.userId : row.approved_by,
    });

    return { ...row, rencana_status: mapped };
}

/** Ringkasan buka modul + meta plan. */
async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const planBinding = await loadPlanBinding(knex, tenantId);

    let total = 0;
    if (await knex.schema.hasTable('rencana')) {
        const countRow = await knex('rencana').where({ tenant_id: tenantId }).count({ c: '*' }).first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        total_rencana: total,
        plan_enabled: flags.plan_type !== 'none',
    };
}

/** Daftar rencana paginasi. */
async function rencanaList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahunRaw = params.rencana_tahun ?? params.tahun;
    const unitId = String(params.unit_id ?? '').trim();
    const status = String(params.rencana_status ?? params.status ?? '').trim();

    let q = knex('rencana').where({ tenant_id: tenantId });
    if (tahunRaw !== undefined && tahunRaw !== null && String(tahunRaw).trim() !== '') {
        q = q.andWhere({ rencana_tahun: Number(tahunRaw) });
    }
    if (unitId !== '') {
        q = q.andWhere({ unit_id: unitId });
    }
    if (status !== '') {
        q = q.andWhere({ rencana_status: status });
    }
    // Filter default ke tipe flag aktif bila bukan none
    if (flags.plan_type !== 'none') {
        q = q.andWhere({ rencana_tipe: flags.plan_type });
    }
    q = applyKeywordIlike(q, keyword, ['unit_id', 'rencana_tipe', 'rencana_status']);

    const countRow = await q.clone().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = (await q
        .clone()
        .orderBy('rencana_tahun', 'desc')
        .orderBy('updated_at', 'desc')
        .limit(limit)
        .offset(offset)
        .select('*')) as Record<string, unknown>[];

    const synced = [];
    for (const row of rows) {
        synced.push(await syncApprovalStatus(knex, ctx, tenantId, row));
    }

    // Meta plan_type/binding lewat summary agar tidak hilang di normalizeModuleHandlerResult
    return {
        ...listResponse(synced, total, page, limit),
        summary: {
            plan_type: flags.plan_type,
            plan_binding: await loadPlanBinding(knex, tenantId),
        },
    };
}

/** Detail rencana + daftar item. */
async function rencanaGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana');
    const tenantId = tenantOf(ctx);
    const rencanaId = requireUuid(params.rencana_id);
    let row = await fetchRencana(knex, tenantId, rencanaId);
    row = await syncApprovalStatus(knex, ctx, tenantId, row);

    const items = (await knex.schema.hasTable('rencana_item'))
        ? await knex('rencana_item')
              .where({ rencana_id: rencanaId, tenant_id: tenantId })
              .orderBy('created_at', 'asc')
              .select('*')
        : [];

    const flags = await loadFlags(knex, tenantId);
    return {
        ...row,
        items,
        plan_type: flags.plan_type,
        plan_binding: await loadPlanBinding(knex, tenantId),
    };
}

/** Buat header rencana draft. */
async function rencanaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const tipeRaw = String(params.rencana_tipe ?? flags.plan_type).trim().toLowerCase();
    assertRencanaTipeMatchesFlag(flags, tipeRaw);
    const tahun = requireTahun(params.rencana_tahun ?? params.tahun);
    const unitId = String(params.unit_id ?? '').trim() || null;

    const rencanaId = randomUUID();
    const now = knex.fn.now();
    const row = {
        rencana_id: rencanaId,
        tenant_id: tenantId,
        rencana_tipe: tipeRaw,
        rencana_tahun: tahun,
        unit_id: unitId,
        rencana_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };

    try {
        await knex('rencana').insert(row);
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'rencana', rencanaId, 'insert', null, row);

    return {
        result: { ok: true, rencana_id: rencanaId },
        message: 'Rencana berhasil dibuat.',
    };
}

/** Ubah header (draft/ditolak). */
async function rencanaUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const rencanaId = requireUuid(params.rencana_id);
    const before = await fetchRencana(knex, tenantId, rencanaId);
    assertEditableStatus(before.rencana_status);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    if (params.rencana_tahun !== undefined || params.tahun !== undefined) {
        patch.rencana_tahun = requireTahun(params.rencana_tahun ?? params.tahun);
    }
    if (params.unit_id !== undefined) {
        const u = String(params.unit_id ?? '').trim();
        patch.unit_id = u === '' ? null : u;
    }
    // Kembalikan ke draft bila sebelumnya ditolak dan user menyimpan ulang
    if (String(before.rencana_status) === 'ditolak') {
        patch.rencana_status = 'draft';
    }

    try {
        await knex('rencana').where({ rencana_id: rencanaId, tenant_id: tenantId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchRencana(knex, tenantId, rencanaId);
    await audit(knex, ctx, tenantId, 'rencana', rencanaId, 'update', before, after);

    return {
        result: { ok: true, rencana_id: rencanaId },
        message: 'Rencana berhasil diperbarui.',
    };
}

/** Daftar item satu rencana. */
async function rencanaItemList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const rencanaId = requireUuid(params.rencana_id);
    await fetchRencana(knex, tenantId, rencanaId);

    const rows = await knex('rencana_item')
        .where({ rencana_id: rencanaId, tenant_id: tenantId })
        .orderBy('created_at', 'asc')
        .select('*');

    return rows;
}

/** Tambah item; saldo awal = pagu. */
async function rencanaItemInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const rencanaId = requireUuid(params.rencana_id);
    const header = await fetchRencana(knex, tenantId, rencanaId);
    assertEditableStatus(header.rencana_status, EPROC_RENCANA_MSG.STATUS_ITEM);

    const nama = requireText(params.rencana_item_nama);
    const pagu = requirePagu(params.rencana_item_pagu);
    const kategori = parseOptionalKategori(params.rencana_item_kategori);
    const itemId = randomUUID();
    const now = knex.fn.now();

    const row = {
        rencana_item_id: itemId,
        rencana_id: rencanaId,
        tenant_id: tenantId,
        rencana_item_nama: nama,
        rencana_item_pagu: pagu,
        rencana_item_saldo: pagu,
        rencana_item_kategori: kategori,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };

    try {
        await knex('rencana_item').insert(row);
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'insert', null, row);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Item rencana berhasil ditambahkan.',
    };
}

/** Ubah item (hanya draft header). */
async function rencanaItemUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await knex('rencana_item')
        .where({ rencana_item_id: itemId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(EPROC_RENCANA_MSG.NOT_FOUND);
    }

    const header = await fetchRencana(knex, tenantId, String((before as { rencana_id: string }).rencana_id));
    assertEditableStatus(header.rencana_status, EPROC_RENCANA_MSG.STATUS_ITEM);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    if (params.rencana_item_nama !== undefined) {
        patch.rencana_item_nama = requireText(params.rencana_item_nama);
    }
    if (params.rencana_item_pagu !== undefined) {
        const pagu = requirePagu(params.rencana_item_pagu);
        patch.rencana_item_pagu = pagu;
        // Saldo mengikuti pagu hanya selama draft (belum dikonsumsi modul lain)
        patch.rencana_item_saldo = pagu;
    }
    if (params.rencana_item_kategori !== undefined) {
        patch.rencana_item_kategori = parseOptionalKategori(params.rencana_item_kategori);
    }

    try {
        await knex('rencana_item').where({ rencana_item_id: itemId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await knex('rencana_item').where({ rencana_item_id: itemId }).first();
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'update', before, after);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Item rencana berhasil diperbarui.',
    };
}

/** Hapus item (hanya draft). */
async function rencanaItemDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await knex('rencana_item')
        .where({ rencana_item_id: itemId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(EPROC_RENCANA_MSG.NOT_FOUND);
    }

    const header = await fetchRencana(knex, tenantId, String((before as { rencana_id: string }).rencana_id));
    assertEditableStatus(header.rencana_status, EPROC_RENCANA_MSG.STATUS_ITEM);

    await knex('rencana_item').where({ rencana_item_id: itemId }).del();
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'delete', before, null);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Item rencana dihapus.',
    };
}

/** Submit: RUP → approval; RKAT/RKAP → aktif langsung. */
async function rencanaSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const rencanaId = requireUuid(params.rencana_id);
    const header = await fetchRencana(knex, tenantId, rencanaId);
    if (String(header.rencana_status) !== 'draft') {
        throw errValidate(EPROC_RENCANA_MSG.STATUS_SUBMIT);
    }
    assertRencanaTipeMatchesFlag(flags, String(header.rencana_tipe));

    const itemCountRow = await knex('rencana_item')
        .where({ rencana_id: rencanaId, tenant_id: tenantId })
        .count({ c: '*' })
        .first();
    if (countNum(itemCountRow as Record<string, unknown> | undefined) < 1) {
        throw errValidate(EPROC_RENCANA_MSG.ITEM_EMPTY);
    }

    const items = await knex('rencana_item')
        .where({ rencana_id: rencanaId, tenant_id: tenantId })
        .select('*');
    const tipe = String(header.rencana_tipe);
    const now = knex.fn.now();

    if (tipe === 'rup') {
        try {
            await knex.transaction(async (trx) => {
                await startApproval(trx, ctx as unknown as EprocCtx, {
                    tipeDokumen: 'rencana',
                    dokumenId: rencanaId,
                    snapshot: { rencana: header, items },
                });
                await trx('rencana').where({ rencana_id: rencanaId }).update({
                    rencana_status: 'menunggu_approval',
                    updated_by: ctx.userId,
                    updated_at: now,
                });
            });
        } catch (err) {
            mapApprovalMatrixError(err);
        }

        await audit(knex, ctx, tenantId, 'rencana', rencanaId, 'submit', header, {
            ...header,
            rencana_status: 'menunggu_approval',
        });

        return {
            result: { ok: true, rencana_id: rencanaId, rencana_status: 'menunggu_approval' },
            message: 'Rencana diajukan untuk persetujuan.',
        };
    }

    // Non-RUP: aktifkan langsung tanpa matrix
    await knex('rencana').where({ rencana_id: rencanaId }).update({
        rencana_status: 'aktif',
        updated_by: ctx.userId,
        approved_by: ctx.userId,
        updated_at: now,
    });

    await audit(knex, ctx, tenantId, 'rencana', rencanaId, 'submit', header, {
        ...header,
        rencana_status: 'aktif',
    });

    return {
        result: { ok: true, rencana_id: rencanaId, rencana_status: 'aktif' },
        message: 'Rencana diaktifkan.',
    };
}

/** Stub impor E-RKAP. */
async function rencanaImport(_knex: Knex, ctx: Ctx, _params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(_knex, tenantId);
    assertPlanMutateAllowed(flags);
    assertImportStub();
}

/** Handler modul eproc-rencana. */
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
        case 'rencana_list':
            return rencanaList(knex, ctx, params);
        case 'rencana_get':
            return rencanaGet(knex, ctx, params);
        case 'rencana_insert':
            return rencanaInsert(knex, ctx, params);
        case 'rencana_update':
            return rencanaUpdate(knex, ctx, params);
        case 'rencana_item_list':
            return rencanaItemList(knex, ctx, params);
        case 'rencana_item_insert':
            return rencanaItemInsert(knex, ctx, params);
        case 'rencana_item_update':
            return rencanaItemUpdate(knex, ctx, params);
        case 'rencana_item_delete':
            return rencanaItemDelete(knex, ctx, params);
        case 'rencana_submit':
            return rencanaSubmit(knex, ctx, params);
        case 'rencana_import':
            return rencanaImport(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
