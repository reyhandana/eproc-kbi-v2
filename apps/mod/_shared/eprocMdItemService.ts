import type { Knex } from 'knex';
import {
    MASTER_DATA_MSG,
    MD_TABLE,
    mdKnexTable,
    mdPgTableExists,
    mdPgTableHasColumn,
} from './eprocMdHelpers.js';
import { applyKeywordIlike, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Opsi daftar / picklist master item. */
export type ListMdItemsOpts = {
    keyword?: string;
    page?: number;
    limit?: number;
    aktifOnly?: boolean;
    picklistLimit?: number;
};

/** Baris picklist untuk Select di form transaksi. */
export function mapMdItemPicklistRow(row: Record<string, unknown>) {
    const kode = String(row.item_kode ?? '').trim();
    const nama = String(row.item_nama ?? '').trim();
    const label = kode && nama ? `${kode} — ${nama}` : nama || kode;
    return {
        item_id: row.item_id,
        item_kode: kode,
        item_nama: nama,
        item_spesifikasi: row.item_spesifikasi != null ? String(row.item_spesifikasi) : '',
        item_satuan: String(row.item_satuan ?? '').trim(),
        item_harga_satuan: Number(row.item_harga_satuan ?? 0),
        label,
    };
}

/** Daftar master item (paginasi atau picklist). */
export async function listMdItems(
    knex: Knex,
    tenantId: string,
    opts: ListMdItemsOpts = {},
): Promise<{ rows: Record<string, unknown>[]; total: number; page: number; limit: number }> {
    const table = MD_TABLE.item;
    if (!(await mdPgTableExists(knex, table))) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
    const pickLimit = opts.picklistLimit;
    const { page, limit, offset } = parsePageLimit(opts);
    const effectiveLimit = pickLimit != null && pickLimit > 0 ? Math.min(pickLimit, 200) : limit;
    const effectiveOffset = pickLimit != null ? 0 : offset;

    let q = mdKnexTable(knex, table).where({ tenant_id: tenantId });
    if (opts.aktifOnly && (await mdPgTableHasColumn(knex, table, 'item_aktif'))) {
        q = q.andWhere({ item_aktif: 1 });
    }
    const kw = String(opts.keyword ?? '').trim();
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['item_kode', 'item_nama', 'item_satuan']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);
    const rows = await q
        .clone()
        .select(
            'item_id',
            'item_kode',
            'item_nama',
            'item_spesifikasi',
            'item_satuan',
            'item_harga_satuan',
            'item_aktif',
            'created_at',
            'updated_at',
        )
        .orderBy('item_nama', 'asc')
        .offset(effectiveOffset)
        .limit(effectiveLimit);
    return { rows: rows as Record<string, unknown>[], total, page, limit: effectiveLimit };
}

/** Picklist item aktif (maks. 100 baris). */
export async function listMdItemPicklist(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
): Promise<ReturnType<typeof mapMdItemPicklistRow>[]> {
    const { rows } = await listMdItems(knex, tenantId, {
        keyword: String(params.keyword ?? ''),
        aktifOnly: true,
        picklistLimit: 100,
        page: 1,
        limit: 100,
    });
    return rows.map((r) => mapMdItemPicklistRow(r));
}

/** Satu baris master item milik tenant. */
export async function getMdItemById(
    knex: Knex,
    tenantId: string,
    itemId: string,
): Promise<Record<string, unknown> | null> {
    const table = MD_TABLE.item;
    if (!(await mdPgTableExists(knex, table))) {
        return null;
    }
    const row = await mdKnexTable(knex, table).where({ item_id: itemId, tenant_id: tenantId }).first();
    return row ? (row as Record<string, unknown>) : null;
}
