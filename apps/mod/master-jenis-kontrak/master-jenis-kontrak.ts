import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    requireText,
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

/** Flag sistem 0/1 (terima juga boolean dari ToggleSwitch). */
function parseFlag01(raw: unknown, label: string): number {
    if (raw === true || raw === 1 || raw === '1') return 1;
    if (raw === false || raw === 0 || raw === '0' || raw == null || raw === '') return 0;
    throw errValidate(`${label} harus 0 atau 1.`);
}

/** Normalisasi kode: trim, huruf kecil, spasi → underscore. */
function normalizeKode(raw: unknown): string {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/-+/g, '_');
}

/** Ambil satu baris tenant-scoped. */
async function getTenantRow(
    knex: Knex,
    id: string,
    tenantId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, MD_TABLE.jenisKontrak);
    const row = await knex(MD_TABLE.jenisKontrak)
        .where({ jenis_kontrak_id: id, instansi_id: tenantId })
        .first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Payload insert/update. */
function parsePayload(params: Record<string, unknown>) {
    const kode = normalizeKode(params.jenis_kontrak_kode);
    if (!kode) {
        throw errValidate('Kode jenis kontrak wajib diisi.');
    }
    const nama = requireText(params.jenis_kontrak, 'Nama jenis kontrak wajib diisi.');
    return {
        jenis_kontrak_kode: kode,
        jenis_kontrak: nama,
        is_boq: parseFlag01(params.is_boq, 'BOQ'),
        is_milestone: parseFlag01(params.is_milestone, 'Milestone'),
        is_kpi: parseFlag01(params.is_kpi, 'KPI'),
        is_po_turunan: parseFlag01(params.is_po_turunan, 'PO turunan'),
    };
}

/** Daftar jenis kontrak (paginasi). */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.jenisKontrak))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(MD_TABLE.jenisKontrak).where({ instansi_id: tenantId });
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['jenis_kontrak_kode', 'jenis_kontrak']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select(
            'jenis_kontrak_id',
            'jenis_kontrak_kode',
            'jenis_kontrak',
            'is_boq',
            'is_milestone',
            'is_kpi',
            'is_po_turunan',
            'created_at',
            'updated_at',
        )
        .orderBy('jenis_kontrak', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah jenis kontrak. */
async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.jenisKontrak);
    const tenantId = await instansiOf(knex, ctx, params);
    const payload = parsePayload(params);
    const row = {
        instansi_id: tenantId,
        ...payload,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex(MD_TABLE.jenisKontrak).insert(row).returning('*'));
        await audit(
            knex,
            ctx,
            tenantId,
            'jenis_kontrak',
            String(inserted.jenis_kontrak_id),
            'insert',
            null,
            inserted,
        );
        return {
            result: { ok: true, jenis_kontrak_id: inserted.jenis_kontrak_id },
            message: 'Jenis kontrak disimpan.',
        };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah jenis kontrak. */
async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_kontrak_id, 'Jenis kontrak belum dipilih.');
    const before = await getTenantRow(knex, id, tenantId);
    const payload = parsePayload(params);
    const patch = {
        ...payload,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex(MD_TABLE.jenisKontrak)
                .where({ jenis_kontrak_id: id, instansi_id: tenantId })
                .update(patch)
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'jenis_kontrak', id, 'update', before, after);
        return { result: { ok: true, jenis_kontrak_id: id }, message: 'Jenis kontrak diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus bila kode/nama tidak dipakai di transaksi (teks). */
async function dataDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_kontrak_id, 'Jenis kontrak belum dipilih.');
    const before = await getTenantRow(knex, id, tenantId);
    const kode = String(before.jenis_kontrak_kode ?? '');
    const nama = String(before.jenis_kontrak ?? '');
    const values = [...new Set([kode, nama, kode === 'lumsum' ? 'Lumpsum' : '', kode === 'lumsum' ? 'lumpsum' : ''].filter(Boolean))];

    for (const table of ['request_detail', 'plan_item'] as const) {
        if (!(await knex.schema.hasTable(table))) continue;
        const col = table === 'request_detail' ? 'request_jenis_kontrak' : 'plan_item_jenis_kontrak';
        if (!(await knex.schema.hasColumn(table, col))) continue;
        const n = await countIfTable(knex, table, { instansi_id: tenantId });
        if (n === 0) continue;
        const used = await knex(table).where({ instansi_id: tenantId }).whereIn(col, values).count({ c: '*' }).first();
        if (countNum(used as Record<string, unknown> | undefined) > 0) {
            throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
        }
    }

    await knex(MD_TABLE.jenisKontrak).where({ jenis_kontrak_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'jenis_kontrak', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Jenis kontrak dihapus.' };
}

/** Modul master jenis kontrak. */
const masterJenisKontrakModule = {
    module_id: 'master-jenis-kontrak' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.insert':
                return dataInsert(knex, ctx, params);
            case 'data.update':
                return dataUpdate(knex, ctx, params);
            case 'data.delete':
                return dataDelete(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterJenisKontrakModule;
