import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { isKualifikasiKode, KUAL_MSG, KUALIFIKASI_KODE } from '../_shared/eprocKualifikasiHelpers.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    parseBoolean,
    requireInt,
    requireUuid,
} from '../_shared/eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorInstansiId(knex, ctx.userId, params);
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
}

/** Hitung baris dengan where; 0 bila tabel belum ada. */
async function countIfTable(
    knex: Knex,
    table: string,
    where: Record<string, unknown>,
): Promise<number> {
    if (!(await knex.schema.hasTable(table))) {
        return 0;
    }
    const row = await knex(table).where(where).count({ c: '*' }).first();
    return countNum(row as Record<string, unknown> | undefined);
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

/** Ubah error unik/FK/CHECK Postgres menjadi pesan pengguna (422). */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.DUPLICATE);
    }
    if (isPgForeignKeyViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Baris pertama hasil returning Knex. */
function firstReturning(rows: unknown): Record<string, unknown> {
    const list = Array.isArray(rows) ? rows : [];
    const row = list[0] as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row;
}

/** Keyword dari payload list. */
function keywordOf(params: Record<string, unknown>): string {
    return String(params.keyword ?? '').trim();
}

/** Ambil satu baris tenant-scoped. */
async function getTenantRow(
    knex: Knex,
    table: string,
    pk: string,
    id: string,
    tenantId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, table);
    const row = await knex(table).where({ [pk]: id, instansi_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ambil satu baris katalog global (tanpa instansi_id). */
async function getGlobalRow(
    knex: Knex,
    table: string,
    pk: string,
    id: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, table);
    const row = await knex(table).where({ [pk]: id }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ringkasan jumlah pemetaan metode–tahap tenant. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    return {
        metode_tahap: await countTenant(MD_TABLE.metodeTahap),
    };
}

/** Picklist metode pengadaan untuk daftar kiri + form pemetaan. */
async function picklistMetode(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.metode))) {
        return [];
    }
    const { limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.metode} as m`).where('m.instansi_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['m.metode_kode', 'm.metode_nama']);
    }
    const hasMap = await knex.schema.hasTable(MD_TABLE.metodeTahap);
    if (hasMap) {
        q.select(
            'm.metode_id',
            'm.metode_kode',
            'm.metode_nama',
            'm.metode_urutan',
            knex.raw(
                '(select count(*)::int from ?? as mt where mt.metode_id = m.metode_id and mt.instansi_id = ?) as tahap_count',
                [MD_TABLE.metodeTahap, tenantId],
            ),
        );
    } else {
        q.select('m.metode_id', 'm.metode_kode', 'm.metode_nama', 'm.metode_urutan');
    }
    return q.orderBy('m.metode_urutan', 'asc').orderBy('m.metode_nama', 'asc').offset(offset).limit(limit);
}

/** Picklist tahap katalog global untuk form pemetaan. */
async function picklistTahap(knex: Knex, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable(MD_TABLE.tahap))) {
        return [];
    }
    const { limit, offset } = parsePageLimit(params);
    const q = knex(MD_TABLE.tahap).select('tahap_id', 'tahap_kode', 'tahap_nama', 'tahap_kategori');
    if (await knex.schema.hasColumn(MD_TABLE.tahap, 'tahap_urutan')) {
        void q.orderBy('tahap_urutan', 'asc').orderBy('tahap_nama', 'asc');
    } else {
        void q.orderBy('tahap_kode', 'asc');
    }
    return q.offset(offset).limit(limit);
}

/** Daftar pemetaan metode–tahap. */
async function metodeTahapList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.metodeTahap))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.metodeTahap} as mt`)
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'mt.tahap_id')
        .join(`${MD_TABLE.metode} as m`, 'm.metode_id', 'mt.metode_id')
        .where('mt.instansi_id', tenantId);
    const metodeId = String(params.metode_id ?? '').trim();
    if (metodeId !== '') {
        void q.where('mt.metode_id', requireUuid(metodeId, 'Metode belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['t.tahap_kode', 't.tahap_nama', 'm.metode_nama', 'm.metode_kode']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'mt.metode_tahap_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select(
            'mt.*',
            't.tahap_kode',
            't.tahap_nama',
            't.tahap_kategori',
            'm.metode_kode',
            'm.metode_nama',
        )
        .orderBy('m.metode_urutan', 'asc')
        .orderBy('mt.metode_tahap_urutan', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Payload pemetaan metode–tahap. */
function metodeTahapPayload(params: Record<string, unknown>, tenantId: string, userId: string) {
    return {
        instansi_id: tenantId,
        metode_id: requireUuid(params.metode_id, 'Metode belum dipilih.'),
        tahap_id: requireUuid(params.tahap_id, 'Tahap belum dipilih.'),
        metode_tahap_urutan: requireInt(params.metode_tahap_urutan, 'Urutan tahap tidak valid.'),
        metode_tahap_wajib: parseBoolean(params.metode_tahap_wajib, true),
        metode_tahap_default: parseBoolean(params.metode_tahap_default, true),
        metode_tahap_tampil_vendor: parseBoolean(params.metode_tahap_tampil_vendor, true),
        created_by: userId,
        updated_by: userId,
    };
}

/** Tolak bila metode sudah punya pra atau pasca — kualifikasi sementara hanya satu slot. */
async function assertKualifikasiTunggal(
    knex: Knex,
    tenantId: string,
    metodeId: string,
    tahapId: string,
    exceptId: string | null = null,
): Promise<void> {
    const tahap = (await knex(MD_TABLE.tahap).where({ tahap_id: tahapId }).first('tahap_kode')) as
        | { tahap_kode?: string }
        | undefined;
    if (!isKualifikasiKode(tahap?.tahap_kode)) return;
    const q = knex(`${MD_TABLE.metodeTahap} as mt`)
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'mt.tahap_id')
        .where('mt.metode_id', metodeId)
        .where('mt.instansi_id', tenantId)
        .whereIn('t.tahap_kode', [...KUALIFIKASI_KODE]);
    if (exceptId) q.whereNot('mt.metode_tahap_id', exceptId);
    const ada = await q.first('mt.metode_tahap_id');
    if (ada) throw errValidate(KUAL_MSG.HANYA_SATU);
}

/** Tambah pemetaan tahap ke metode. */
async function metodeTahapInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.metodeTahap);
    const tenantId = await instansiOf(knex, ctx, params);
    await getTenantRow(knex, MD_TABLE.metode, 'metode_id', requireUuid(params.metode_id, 'Metode belum dipilih.'), tenantId);
    await getGlobalRow(knex, MD_TABLE.tahap, 'tahap_id', requireUuid(params.tahap_id, 'Tahap belum dipilih.'));
    const row = metodeTahapPayload(params, tenantId, ctx.userId);
    await assertKualifikasiTunggal(knex, tenantId, row.metode_id, row.tahap_id);
    const hasDefault = await knex.schema.hasColumn(MD_TABLE.metodeTahap, 'metode_tahap_default');
    if (!hasDefault) {
        delete (row as { metode_tahap_default?: boolean }).metode_tahap_default;
    }
    try {
        const inserted = firstReturning(await knex(MD_TABLE.metodeTahap).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'metode_tahap', String(inserted.metode_tahap_id), 'insert', null, inserted);
        return { result: { ok: true, metode_tahap_id: inserted.metode_tahap_id }, message: 'Pemetaan tahap disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah urutan/wajib/default/tampil vendor. */
async function metodeTahapUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.metode_tahap_id, 'Pemetaan belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.metodeTahap, 'metode_tahap_id', id, tenantId);
    const hasDefault = await knex.schema.hasColumn(MD_TABLE.metodeTahap, 'metode_tahap_default');
    const metodeId = requireUuid(params.metode_id ?? before.metode_id, 'Metode belum dipilih.');
    const tahapId = requireUuid(params.tahap_id ?? before.tahap_id, 'Tahap belum dipilih.');
    await assertKualifikasiTunggal(knex, tenantId, metodeId, tahapId, id);
    const patch: Record<string, unknown> = {
        metode_id: metodeId,
        tahap_id: tahapId,
        metode_tahap_urutan: requireInt(
            params.metode_tahap_urutan ?? before.metode_tahap_urutan,
            'Urutan tahap tidak valid.',
        ),
        metode_tahap_wajib: parseBoolean(params.metode_tahap_wajib, Boolean(before.metode_tahap_wajib)),
        metode_tahap_tampil_vendor: parseBoolean(
            params.metode_tahap_tampil_vendor,
            Boolean(before.metode_tahap_tampil_vendor),
        ),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (hasDefault) {
        patch.metode_tahap_default = parseBoolean(
            params.metode_tahap_default,
            Boolean(before.metode_tahap_default ?? true),
        );
    }
    await getTenantRow(knex, MD_TABLE.metode, 'metode_id', metodeId, tenantId);
    await getGlobalRow(knex, MD_TABLE.tahap, 'tahap_id', tahapId);
    try {
        const after = firstReturning(
            await knex(MD_TABLE.metodeTahap).where({ metode_tahap_id: id, instansi_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'metode_tahap', id, 'update', before, after);
        return { result: { ok: true, metode_tahap_id: id }, message: 'Pemetaan tahap diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus pemetaan metode–tahap. */
async function metodeTahapDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.metode_tahap_id, 'Pemetaan belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.metodeTahap, 'metode_tahap_id', id, tenantId);
    await knex(MD_TABLE.metodeTahap).where({ metode_tahap_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'metode_tahap', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Pemetaan tahap dihapus.' };
}

const masterDataPemetaanModule = {
    module_id: 'master-pemetaan' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'metode_tahap.list':
                return metodeTahapList(knex, ctx, params);
            case 'metode_tahap.insert':
                return metodeTahapInsert(knex, ctx, params);
            case 'metode_tahap.update':
                return metodeTahapUpdate(knex, ctx, params);
            case 'metode_tahap.delete':
                return metodeTahapDelete(knex, ctx, params);
            case 'picklist.metode':
                return picklistMetode(knex, ctx, params);
            case 'picklist.tahap':
                return picklistTahap(knex, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataPemetaanModule;
