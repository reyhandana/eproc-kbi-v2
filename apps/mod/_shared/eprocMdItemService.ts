import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { domainTableExists, isPgUniqueViolation, MD_TABLE, mdKnexTable, parseOptionalUuid } from './eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';
import { applyKeywordIlike, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna untuk tambah master item dari form transaksi. */
export const MD_ITEM_MSG = {
    KODE: 'Kode item wajib diisi.',
    NAMA: 'Nama item wajib diisi.',
    SATUAN: 'Satuan wajib diisi.',
    HARGA: 'Harga satuan tidak valid.',
    DUPLICATE: 'Kode item sudah dipakai. Gunakan kode lain.',
    NOT_AVAILABLE: 'Data master item belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
} as const;

/** Input tambah master item yang sudah dinormalisasi. */
export type MdItemInput = {
    item_kode: string;
    item_nama: string;
    item_spesifikasi: string | null;
    item_satuan: string;
    item_harga_satuan: number;
    /** Opsional: dari form paket agar item selaras jenis Barang/Jasa. */
    jenis_pengadaan_id: string | null;
};

/** Kode item: huruf kecil, spasi dan tanda hubung menjadi garis bawah (selaras modul master-item). */
export function normalizeKodeItem(raw: unknown): string {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/-+/g, '_');
}

/** Validasi + normalisasi isian tambah master item (murni, dites). */
export function parseMdItemInput(params: Record<string, unknown>): MdItemInput {
    const kode = normalizeKodeItem(params.item_kode);
    if (kode === '') {
        throw errValidate(MD_ITEM_MSG.KODE);
    }
    const nama = String(params.item_nama ?? '').trim();
    if (nama === '') {
        throw errValidate(MD_ITEM_MSG.NAMA);
    }
    const satuan = String(params.item_satuan ?? '').trim();
    if (satuan === '') {
        throw errValidate(MD_ITEM_MSG.SATUAN);
    }
    const harga = Number(params.item_harga_satuan ?? 0);
    if (!Number.isFinite(harga) || harga < 0) {
        throw errValidate(MD_ITEM_MSG.HARGA);
    }
    const spesifikasi = String(params.item_spesifikasi ?? '').trim();
    return {
        item_kode: kode.slice(0, 64),
        item_nama: nama.slice(0, 255),
        item_spesifikasi: spesifikasi === '' ? null : spesifikasi,
        item_satuan: satuan.slice(0, 64),
        item_harga_satuan: Math.round(harga * 100) / 100,
        jenis_pengadaan_id: parseOptionalUuid(params.jenis_pengadaan_id),
    };
}

/** Opsi daftar / picklist master item. */
export type ListMdItemsOpts = {
    keyword?: string;
    page?: number;
    limit?: number;
    aktifOnly?: boolean;
    picklistLimit?: number;
    /** Filter opsional menurut jenis pengadaan item. */
    jenisPengadaanId?: string | null;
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
    const pickLimit = opts.picklistLimit;
    const { page, limit, offset } = parsePageLimit(opts);
    const effectiveLimit = pickLimit != null && pickLimit > 0 ? Math.min(pickLimit, 200) : limit;
    const effectiveOffset = pickLimit != null ? 0 : offset;

    if (!(await domainTableExists(knex, table))) {
        return { rows: [], total: 0, page, limit: effectiveLimit };
    }

    let q = mdKnexTable(knex, table).where({ tenant_id: tenantId });
    if (opts.aktifOnly) {
        q = q.andWhere({ item_aktif: 1 });
    }
    const jenisId = opts.jenisPengadaanId != null ? String(opts.jenisPengadaanId).trim() : '';
    if (jenisId !== '') {
        q = q.andWhere({ jenis_pengadaan_id: jenisId });
    }
    const kw = String(opts.keyword ?? '').trim();
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['item_kode', 'item_nama', 'item_satuan']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);
    const selectCols = [
        'item_id',
        'item_kode',
        'item_nama',
        'item_spesifikasi',
        'item_satuan',
        'item_harga_satuan',
        'item_aktif',
        'created_at',
        'updated_at',
    ];
    if (await knex.schema.hasColumn(table, 'jenis_pengadaan_id')) {
        selectCols.splice(6, 0, 'jenis_pengadaan_id');
    }
    const rows = await q
        .clone()
        .select(selectCols)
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
        jenisPengadaanId: parseOptionalUuid(params.jenis_pengadaan_id),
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
    if (!(await domainTableExists(knex, table))) {
        return null;
    }
    const row = await mdKnexTable(knex, table).where({ item_id: itemId, tenant_id: tenantId }).first();
    return row ? (row as Record<string, unknown>) : null;
}

/**
 * Tambah master item dari form transaksi (modul pemanggil mengatur RBAC-nya sendiri).
 * Mengembalikan baris dalam bentuk picklist agar langsung bisa dipilih di Select.
 */
export async function insertMdItem(
    knex: Knex,
    ctx: { userId: string; user: Record<string, unknown> },
    params: Record<string, unknown>,
): Promise<{ result: ReturnType<typeof mapMdItemPicklistRow>; message: string }> {
    if (!(await domainTableExists(knex, MD_TABLE.item))) {
        throw errValidate(MD_ITEM_MSG.NOT_AVAILABLE);
    }
    let tenantId: string;
    try {
        tenantId = resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(MD_ITEM_MSG.TENANT);
    }
    const input = parseMdItemInput(params);
    if (input.jenis_pengadaan_id) {
        const jenisOk = await domainTableExists(knex, MD_TABLE.jenisPengadaan)
            ? await mdKnexTable(knex, MD_TABLE.jenisPengadaan)
                  .where({ jenis_pengadaan_id: input.jenis_pengadaan_id, tenant_id: tenantId })
                  .first('jenis_pengadaan_id')
            : null;
        if (!jenisOk) {
            throw errValidate('Jenis pengadaan tidak ditemukan.');
        }
    }
    try {
        const row: Record<string, unknown> = {
            tenant_id: tenantId,
            item_kode: input.item_kode,
            item_nama: input.item_nama,
            item_spesifikasi: input.item_spesifikasi,
            item_satuan: input.item_satuan,
            item_harga_satuan: input.item_harga_satuan,
            item_aktif: 1,
            created_by: ctx.userId,
            updated_by: ctx.userId,
        };
        if (await knex.schema.hasColumn(MD_TABLE.item, 'jenis_pengadaan_id')) {
            row.jenis_pengadaan_id = input.jenis_pengadaan_id;
        }
        const [inserted] = (await mdKnexTable(knex, MD_TABLE.item).insert(row).returning('*')) as Record<string, unknown>[];
        if (await knex.schema.hasTable('audit_log')) {
            await writeAudit(knex, { tenantId, entity: 'md_item', id: String(inserted!.item_id), action: 'insert', before: null, after: inserted, userId: ctx.userId });
        }
        return { result: mapMdItemPicklistRow(inserted!), message: 'Item ditambahkan ke master item.' };
    } catch (e) {
        if (isPgUniqueViolation(e)) {
            throw errValidate(MD_ITEM_MSG.DUPLICATE);
        }
        throw e;
    }
}
