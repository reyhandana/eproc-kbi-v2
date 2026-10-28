/**
 * Handler modul inventory — stok operasional internal (bukan tender).
 */

import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { getActorJabatanContext } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertInventoryEnabled,
    INVENTORY_MSG,
    isPgCheckViolation,
    nextStockAfterMutasi,
    parseOpnameQty,
    parsePositiveQty,
    PERMINTAAN_EDITABLE,
    requireMutasiTipe,
    requireText,
    requireUuid,
    type InventoryPermintaanStatus,
} from './helpers.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        const requested = String(params.user_jabatan_id ?? '').trim();
        if (requested) {
            return await resolveActorInstansiId(knex, ctx.userId, params);
        }
        // Master MD: tanpa picker UI — pakai penempatan utama.
        const primary = await getActorJabatanContext(knex, ctx.userId, { flag: 'primary' });
        if (!primary.user_jabatan_id) {
            throw errValidate(INVENTORY_MSG.TENANT);
        }
        return await resolveActorInstansiId(knex, ctx.userId, { user_jabatan_id: primary.user_jabatan_id });
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) throw e;
        throw errValidate(INVENTORY_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(INVENTORY_MSG.NOT_AVAILABLE);
    }
}

/** Ubah CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgCheckViolation(err)) {
        throw errValidate(INVENTORY_MSG.CHECK_FAILED);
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

/** Flag + KPI ringkas. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    const hasTable = await knex.schema.hasTable('inventory');
    if (!hasTable) {
        return {
            inventory_enabled: flags.inventory_enabled,
            kpi: { item_count: 0, stok_habis: 0, permintaan_terbuka: 0 },
        };
    }

    const [itemRow, habisRow, openRow] = await Promise.all([
        knex('inventory').where({ instansi_id: tenantId }).count({ c: '*' }).first(),
        knex('inventory').where({ instansi_id: tenantId }).andWhere('inventory_stok', 0).count({ c: '*' }).first(),
        knex.schema.hasTable('inventory_permintaan').then(async (ok) => {
            if (!ok) {
                return { c: 0 };
            }
            return knex('inventory_permintaan')
                .where({ instansi_id: tenantId, inventory_permintaan_status: 'diajukan' })
                .count({ c: '*' })
                .first();
        }),
    ]);

    return {
        inventory_enabled: flags.inventory_enabled,
        kpi: {
            item_count: Number(itemRow?.c ?? 0),
            stok_habis: Number(habisRow?.c ?? 0),
            permintaan_terbuka: Number(openRow?.c ?? 0),
        },
    };
}

/** Daftar barang. */
async function inventoryList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('inventory').where({ instansi_id: tenantId });
    applyKeywordIlike(q, String(params.keyword ?? ''), ['inventory_nama', 'inventory_tipe']);
    const totalRow = await q.clone().count({ c: '*' }).first();
    const rows = await q.clone().orderBy('inventory_nama', 'asc').limit(limit).offset(offset);
    return listResponse(rows, Number(totalRow?.c ?? 0), page, limit);
}

/** Detail barang. */
async function inventoryGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const id = requireUuid(params.inventory_id, INVENTORY_MSG.NOT_FOUND);
    const row = await knex('inventory').where({ instansi_id: tenantId, inventory_id: id }).first();
    if (!row) {
        throw errValidate(INVENTORY_MSG.NOT_FOUND);
    }
    return row;
}

/** Tambah barang. */
async function inventoryInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const nama = requireText(params.inventory_nama, INVENTORY_MSG.NAMA_REQUIRED);
    const tipe = requireText(params.inventory_tipe || 'barang');
    const stokAwal = params.inventory_stok === undefined || params.inventory_stok === null
        ? 0
        : parseOpnameQty(params.inventory_stok);
    const satuan = String(params.inventory_satuan ?? '').trim() || null;
    const inventoryId = randomUUID();
    const row = {
        inventory_id: inventoryId,
        instansi_id: tenantId,
        inventory_nama: nama,
        inventory_tipe: tipe,
        inventory_stok: stokAwal,
        inventory_satuan: satuan,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        await knex('inventory').insert(row);
    } catch (err) {
        reraiseDb(err);
    }
    await audit(knex, ctx, tenantId, 'inventory', inventoryId, 'insert', null, row);
    return { result: { ok: true, inventory_id: inventoryId }, message: 'Barang ditambahkan.' };
}

/** Ubah nama/tipe/satuan (bukan stok — stok lewat mutasi). */
async function inventoryUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const id = requireUuid(params.inventory_id, INVENTORY_MSG.NOT_FOUND);
    const before = await knex('inventory').where({ instansi_id: tenantId, inventory_id: id }).first();
    if (!before) {
        throw errValidate(INVENTORY_MSG.NOT_FOUND);
    }
    const patch = {
        inventory_nama: requireText(params.inventory_nama, INVENTORY_MSG.NAMA_REQUIRED),
        inventory_tipe: requireText(params.inventory_tipe || before.inventory_tipe),
        inventory_satuan: String(params.inventory_satuan ?? '').trim() || null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await knex('inventory').where({ instansi_id: tenantId, inventory_id: id }).update(patch);
    const after = await knex('inventory').where({ inventory_id: id }).first();
    await audit(knex, ctx, tenantId, 'inventory', id, 'update', before, after);
    return { result: { ok: true, inventory_id: id }, message: 'Barang diperbarui.' };
}

/** Daftar permintaan. */
async function permintaanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory_permintaan');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('inventory_permintaan as p')
        .join('inventory as i', 'i.inventory_id', 'p.inventory_id')
        .where('p.instansi_id', tenantId)
        .select(
            'p.*',
            'i.inventory_nama',
            'i.inventory_satuan',
            'i.inventory_stok',
        );
    if (params.status) {
        q.andWhere('p.inventory_permintaan_status', String(params.status));
    }
    applyKeywordIlike(q, String(params.keyword ?? ''), ['i.inventory_nama', 'p.inventory_permintaan_catatan']);
    const totalRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const rows = await q.clone().orderBy('p.created_at', 'desc').limit(limit).offset(offset);
    return listResponse(rows, Number(totalRow?.c ?? 0), page, limit);
}

/** Buat/ubah/ajukan permintaan. */
async function permintaanUpsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory_permintaan');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const inventoryId = requireUuid(params.inventory_id, INVENTORY_MSG.NOT_FOUND);
    const item = await knex('inventory').where({ instansi_id: tenantId, inventory_id: inventoryId }).first();
    if (!item) {
        throw errValidate(INVENTORY_MSG.NOT_FOUND);
    }
    const qty = parsePositiveQty(params.inventory_permintaan_qty);
    const catatan = String(params.inventory_permintaan_catatan ?? '').trim() || null;
    const submit = Boolean(params.submit);
    const existingId = params.inventory_permintaan_id
        ? requireUuid(params.inventory_permintaan_id)
        : '';

    if (existingId) {
        const before = await knex('inventory_permintaan')
            .where({ instansi_id: tenantId, inventory_permintaan_id: existingId })
            .first();
        if (!before) {
            throw errValidate(INVENTORY_MSG.PERMINTAAN_NOT_FOUND);
        }
        const status = String(before.inventory_permintaan_status) as InventoryPermintaanStatus;
        if (!PERMINTAAN_EDITABLE.includes(status)) {
            throw errValidate(INVENTORY_MSG.STATUS_EDIT);
        }
        const nextStatus = submit ? 'diajukan' : 'draft';
        await knex('inventory_permintaan')
            .where({ inventory_permintaan_id: existingId })
            .update({
                inventory_id: inventoryId,
                inventory_permintaan_qty: qty,
                inventory_permintaan_catatan: catatan,
                inventory_permintaan_status: nextStatus,
                updated_by: ctx.userId,
                updated_at: knex.fn.now(),
            });
        const after = await knex('inventory_permintaan').where({ inventory_permintaan_id: existingId }).first();
        await audit(knex, ctx, tenantId, 'inventory_permintaan', existingId, submit ? 'submit' : 'update', before, after);
        return {
            result: { ok: true, inventory_permintaan_id: existingId },
            message: submit ? 'Permintaan diajukan.' : 'Permintaan disimpan.',
        };
    }

    const id = randomUUID();
    const row = {
        inventory_permintaan_id: id,
        inventory_id: inventoryId,
        instansi_id: tenantId,
        inventory_permintaan_qty: qty,
        inventory_permintaan_status: submit ? 'diajukan' : 'draft',
        inventory_permintaan_catatan: catatan,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    await knex('inventory_permintaan').insert(row);
    await audit(knex, ctx, tenantId, 'inventory_permintaan', id, submit ? 'submit' : 'insert', null, row);
    return {
        result: { ok: true, inventory_permintaan_id: id },
        message: submit ? 'Permintaan diajukan.' : 'Permintaan disimpan.',
    };
}

/** Setujui (keluar stok) atau tolak permintaan. */
async function permintaanDecide(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory_permintaan');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const id = requireUuid(params.inventory_permintaan_id, INVENTORY_MSG.PERMINTAAN_NOT_FOUND);
    const decision = String(params.decision ?? '').trim();
    if (decision !== 'setujui' && decision !== 'tolak') {
        throw errValidate(INVENTORY_MSG.DECIDE_INVALID);
    }

    try {
        await knex.transaction(async (trx) => {
            const before = await trx('inventory_permintaan')
                .where({ instansi_id: tenantId, inventory_permintaan_id: id })
                .forUpdate()
                .first();
            if (!before) {
                throw errValidate(INVENTORY_MSG.PERMINTAAN_NOT_FOUND);
            }
            if (String(before.inventory_permintaan_status) !== 'diajukan') {
                throw errValidate(INVENTORY_MSG.STATUS_DECIDE);
            }

            if (decision === 'tolak') {
                await trx('inventory_permintaan')
                    .where({ inventory_permintaan_id: id })
                    .update({
                        inventory_permintaan_status: 'ditolak',
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
                return;
            }

            const item = await trx('inventory')
                .where({ instansi_id: tenantId, inventory_id: before.inventory_id })
                .forUpdate()
                .first();
            if (!item) {
                throw errValidate(INVENTORY_MSG.NOT_FOUND);
            }
            const qty = Number(before.inventory_permintaan_qty);
            const nextStok = nextStockAfterMutasi(Number(item.inventory_stok), 'keluar', qty);
            await trx('inventory')
                .where({ inventory_id: item.inventory_id })
                .update({
                    inventory_stok: nextStok,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            const mutasiId = randomUUID();
            await trx('inventory_mutasi').insert({
                inventory_mutasi_id: mutasiId,
                inventory_id: item.inventory_id,
                instansi_id: tenantId,
                inventory_mutasi_tipe: 'keluar',
                inventory_mutasi_qty: qty,
                inventory_mutasi_catatan: 'Persetujuan permintaan',
                inventory_permintaan_id: id,
                created_by: ctx.userId,
            });
            await trx('inventory_permintaan')
                .where({ inventory_permintaan_id: id })
                .update({
                    inventory_permintaan_status: 'disetujui',
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
        });
    } catch (err) {
        reraiseDb(err);
    }

    const after = await knex('inventory_permintaan').where({ inventory_permintaan_id: id }).first();
    await audit(knex, ctx, tenantId, 'inventory_permintaan', id, decision, null, after);
    return {
        result: { ok: true, inventory_permintaan_id: id },
        message: decision === 'setujui' ? 'Permintaan disetujui dan stok dikurangi.' : 'Permintaan ditolak.',
    };
}

/** Riwayat mutasi. */
async function mutasiList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory_mutasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex('inventory_mutasi as m')
        .join('inventory as i', 'i.inventory_id', 'm.inventory_id')
        .where('m.instansi_id', tenantId)
        .select('m.*', 'i.inventory_nama', 'i.inventory_satuan');
    if (params.inventory_id) {
        q.andWhere('m.inventory_id', requireUuid(params.inventory_id));
    }
    if (params.tipe) {
        q.andWhere('m.inventory_mutasi_tipe', requireMutasiTipe(params.tipe));
    }
    const totalRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const rows = await q.clone().orderBy('m.created_at', 'desc').limit(limit).offset(offset);
    return listResponse(rows, Number(totalRow?.c ?? 0), page, limit);
}

/** Mutasi masuk / keluar / opname. */
async function mutasiInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'inventory_mutasi');
    const tenantId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, tenantId);
    assertInventoryEnabled(flags);
    const inventoryId = requireUuid(params.inventory_id, INVENTORY_MSG.NOT_FOUND);
    const tipe = requireMutasiTipe(params.inventory_mutasi_tipe);
    const qty = tipe === 'opname' ? parseOpnameQty(params.inventory_mutasi_qty) : parsePositiveQty(params.inventory_mutasi_qty);
    const catatan = String(params.inventory_mutasi_catatan ?? '').trim() || null;
    const mutasiId = randomUUID();

    try {
        await knex.transaction(async (trx) => {
            const item = await trx('inventory')
                .where({ instansi_id: tenantId, inventory_id: inventoryId })
                .forUpdate()
                .first();
            if (!item) {
                throw errValidate(INVENTORY_MSG.NOT_FOUND);
            }
            const nextStok = nextStockAfterMutasi(Number(item.inventory_stok), tipe, qty);
            await trx('inventory')
                .where({ inventory_id: inventoryId })
                .update({
                    inventory_stok: nextStok,
                    updated_by: ctx.userId,
                    updated_at: trx.fn.now(),
                });
            await trx('inventory_mutasi').insert({
                inventory_mutasi_id: mutasiId,
                inventory_id: inventoryId,
                instansi_id: tenantId,
                inventory_mutasi_tipe: tipe,
                inventory_mutasi_qty: qty,
                inventory_mutasi_catatan: catatan,
                created_by: ctx.userId,
            });
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'inventory_mutasi', mutasiId, 'insert', null, {
        inventory_id: inventoryId,
        inventory_mutasi_tipe: tipe,
        inventory_mutasi_qty: qty,
    });
    return { result: { ok: true, inventory_mutasi_id: mutasiId }, message: 'Mutasi stok tercatat.' };
}

/** Handler modul inventory. */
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
            return dataList(knex, ctx, params);
        case 'user_jabatan_list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'inventory_list':
            return inventoryList(knex, ctx, params);
        case 'inventory_get':
            return inventoryGet(knex, ctx, params);
        case 'inventory_insert':
            return inventoryInsert(knex, ctx, params);
        case 'inventory_update':
            return inventoryUpdate(knex, ctx, params);
        case 'inventory_permintaan_list':
            return permintaanList(knex, ctx, params);
        case 'inventory_permintaan_upsert':
            return permintaanUpsert(knex, ctx, params);
        case 'inventory_permintaan_decide':
            return permintaanDecide(knex, ctx, params);
        case 'inventory_mutasi_list':
            return mutasiList(knex, ctx, params);
        case 'inventory_mutasi_insert':
            return mutasiInsert(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
