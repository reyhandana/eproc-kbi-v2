import type { Knex } from 'knex';
import {
    resolveActorInstansiId,
} from './eprocRequestWorkContext.js';
import { writeAudit } from './eprocAudit.js';
import { domainTableExists, isPgUniqueViolation, MD_TABLE, mdKnexTable, mdPgTableHasColumn, parseOptionalUuid } from './eprocMdHelpers.js';
import { type EprocCtx } from './eprocTenant.js';
import { compareJenisNama, itemPicklistLabel, matchItemKeyword, nextSiblingUrut, stampItemTreeRows, type ItemNodeRef } from './eprocMdItemTree.js';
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
    PARENT_MISSING: 'Kelompok induk tidak ditemukan.',
    PARENT_NOT_GROUP: 'Item baru hanya bisa diletakkan di bawah kelompok.',
    JENIS_MISMATCH: 'Jenis pengadaan harus sama dengan kelompok induk.',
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
    /** Hanya baris yang bisa dipilih di transaksi (bukan kelompok). */
    purchasableOnly?: boolean;
    /** Hanya kelompok, untuk memilih induk item baru. */
    kelompokOnly?: boolean;
};

/** Baris picklist untuk Select di form transaksi. */
export function mapMdItemPicklistRow(row: Record<string, unknown>) {
    const kode = String(row.item_kode ?? '').trim();
    const nama = String(row.item_nama ?? '').trim();
    const nomor = String(row.item_nomor ?? '').trim();
    const jalur = String(row.item_jalur ?? '').trim();
    return {
        item_id: row.item_id,
        item_kode: kode,
        item_nama: nama,
        item_spesifikasi: row.item_spesifikasi != null ? String(row.item_spesifikasi) : '',
        item_satuan: String(row.item_satuan ?? '').trim(),
        item_harga_satuan: Number(row.item_harga_satuan ?? 0),
        jenis_pengadaan_id: row.jenis_pengadaan_id ?? null,
        item_nomor: nomor,
        item_jalur: jalur,
        label: itemPicklistLabel({ item_nomor: nomor, item_nama: nama, item_kode: kode }),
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
    // Picklist memuat cukup baris untuk disaring lagi menurut nomor/jalur di memori.
    const effectiveLimit = pickLimit != null && pickLimit > 0 ? Math.min(pickLimit, 1000) : limit;
    const effectiveOffset = pickLimit != null ? 0 : offset;

    if (!(await domainTableExists(knex, table))) {
        return { rows: [], total: 0, page, limit: effectiveLimit };
    }

    let q = mdKnexTable(knex, table).where({ instansi_id: tenantId });
    if (opts.aktifOnly) {
        q = q.andWhere({ item_aktif: 1 });
    }
    const jenisId = opts.jenisPengadaanId != null ? String(opts.jenisPengadaanId).trim() : '';
    if (jenisId !== '') {
        q = q.andWhere({ jenis_pengadaan_id: jenisId });
    }
    if (opts.kelompokOnly && (await mdPgTableHasColumn(knex, table, 'item_tipe'))) {
        q = q.andWhere({ item_tipe: 'kelompok' });
    } else if (opts.purchasableOnly && (await mdPgTableHasColumn(knex, table, 'item_tipe'))) {
        q = q.andWhere({ item_tipe: 'item' });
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

/** Acuan pohon tenant untuk nomor stabil (kosong bila kolom induk belum ada). */
async function loadItemTreeRefs(knex: Knex, tenantId: string): Promise<ItemNodeRef[]> {
    const table = MD_TABLE.item;
    if (!(await mdPgTableHasColumn(knex, table, 'parent_item_id'))) {
        return [];
    }
    const cols = ['item_id', 'parent_item_id', 'item_nama', 'item_kode'];
    if (await mdPgTableHasColumn(knex, table, 'jenis_pengadaan_id')) {
        cols.push('jenis_pengadaan_id');
    }
    if (await mdPgTableHasColumn(knex, table, 'item_urut')) {
        cols.push('item_urut');
    }
    const rows = await mdKnexTable(knex, table).where({ instansi_id: tenantId }).select(cols).limit(5000);
    return (rows as Record<string, unknown>[]).map((row) => ({
        item_id: String(row.item_id),
        parent_item_id: row.parent_item_id == null || String(row.parent_item_id).trim() === '' ? null : String(row.parent_item_id),
        item_urut: Number(row.item_urut ?? 0),
        item_nama: String(row.item_nama ?? ''),
        item_kode: String(row.item_kode ?? ''),
        jenis_pengadaan_id: row.jenis_pengadaan_id != null ? String(row.jenis_pengadaan_id) : null,
    }));
}

/** Urutan jenis pengadaan untuk nomor 1 / 2 / 3 / 4. Data ini milik master jenis, bukan baris item. */
export async function listMdJenisNomorOrder(
    knex: Knex,
    tenantId: string,
): Promise<Array<{ jenis_pengadaan_id: string; jenis_pengadaan_nama: string }>> {
    if (!(await domainTableExists(knex, MD_TABLE.jenisPengadaan))) {
        return [];
    }
    const rows = await mdKnexTable(knex, MD_TABLE.jenisPengadaan)
        .where({ instansi_id: tenantId })
        .select('jenis_pengadaan_id', 'jenis_pengadaan_nama');
    return (rows as Record<string, unknown>[])
        .map((row) => ({
            jenis_pengadaan_id: String(row.jenis_pengadaan_id),
            jenis_pengadaan_nama: String(row.jenis_pengadaan_nama ?? '').trim(),
        }))
        .sort((a, b) => compareJenisNama(a.jenis_pengadaan_nama, b.jenis_pengadaan_nama));
}

/** Picklist item aktif (maks. 100 baris). `item_tipe=kelompok` untuk induk item baru. */
export async function listMdItemPicklist(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
): Promise<ReturnType<typeof mapMdItemPicklistRow>[]> {
    const kelompokOnly = String(params.item_tipe ?? '').trim().toLowerCase() === 'kelompok';
    if (kelompokOnly && !(await mdPgTableHasColumn(knex, MD_TABLE.item, 'item_tipe'))) {
        return [];
    }
    const hasTree = await mdPgTableHasColumn(knex, MD_TABLE.item, 'parent_item_id');
    const keyword = String(params.keyword ?? '').trim();
    const { rows } = await listMdItems(knex, tenantId, {
        keyword: hasTree ? '' : keyword,
        aktifOnly: true,
        picklistLimit: hasTree ? 1000 : 100,
        page: 1,
        limit: 100,
        jenisPengadaanId: parseOptionalUuid(params.jenis_pengadaan_id),
        purchasableOnly: !kelompokOnly,
        kelompokOnly,
    });
    let stamped: Record<string, unknown>[] = rows;
    if (hasTree) {
        const refs = await loadItemTreeRefs(knex, tenantId);
        const jenisOrder = await listMdJenisNomorOrder(knex, tenantId);
        stamped = stampItemTreeRows(rows, refs, jenisOrder);
        if (keyword !== '') {
            stamped = stamped.filter((row) => matchItemKeyword(row, keyword));
        }
        stamped = stamped.slice(0, 100);
    }
    return stamped.map((r) => mapMdItemPicklistRow(r));
}

/** Saudara untuk mengisi urutan item baru. */
async function siblingRefs(knex: Knex, tenantId: string, parentId: string | null): Promise<ItemNodeRef[]> {
    let q = mdKnexTable(knex, MD_TABLE.item).where({ instansi_id: tenantId });
    q = parentId ? q.where({ parent_item_id: parentId }) : q.whereNull('parent_item_id');
    const rows = await q.select('item_id', 'parent_item_id', 'item_urut', 'item_nama', 'item_kode');
    return (rows as Record<string, unknown>[]).map((row) => ({
        item_id: String(row.item_id),
        parent_item_id: row.parent_item_id == null ? null : String(row.parent_item_id),
        item_urut: Number(row.item_urut ?? 0),
        item_nama: String(row.item_nama ?? ''),
        item_kode: String(row.item_kode ?? ''),
    }));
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
    const row = await mdKnexTable(knex, table).where({ item_id: itemId, instansi_id: tenantId }).first();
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
        tenantId = await resolveActorInstansiId(knex, ctx.userId, params);
    } catch {
        throw errValidate(MD_ITEM_MSG.TENANT);
    }
    const input = parseMdItemInput(params);
    const hasParent = await mdPgTableHasColumn(knex, MD_TABLE.item, 'parent_item_id');
    const parentId = hasParent ? parseOptionalUuid(params.parent_item_id) : null;
    let jenisId = input.jenis_pengadaan_id;
    if (parentId) {
        const parent = await getMdItemById(knex, tenantId, parentId);
        if (!parent) {
            throw errValidate(MD_ITEM_MSG.PARENT_MISSING);
        }
        if ((await mdPgTableHasColumn(knex, MD_TABLE.item, 'item_tipe')) && String(parent.item_tipe ?? 'item') !== 'kelompok') {
            throw errValidate(MD_ITEM_MSG.PARENT_NOT_GROUP);
        }
        const parentJenis = parent.jenis_pengadaan_id != null ? String(parent.jenis_pengadaan_id).trim() : '';
        if (parentJenis !== '') {
            if (jenisId && jenisId !== parentJenis) {
                throw errValidate(MD_ITEM_MSG.JENIS_MISMATCH);
            }
            jenisId = parentJenis;
        }
    }
    if (jenisId) {
        const jenisOk = await domainTableExists(knex, MD_TABLE.jenisPengadaan)
            ? await mdKnexTable(knex, MD_TABLE.jenisPengadaan)
                  .where({ jenis_pengadaan_id: jenisId, instansi_id: tenantId })
                  .first('jenis_pengadaan_id')
            : null;
        if (!jenisOk) {
            throw errValidate('Jenis pengadaan tidak ditemukan.');
        }
    }
    try {
        const row: Record<string, unknown> = {
            instansi_id: tenantId,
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
            row.jenis_pengadaan_id = jenisId;
        }
        if (await mdPgTableHasColumn(knex, MD_TABLE.item, 'item_tipe')) {
            row.item_tipe = 'item';
        }
        if (hasParent) {
            row.parent_item_id = parentId;
        }
        if (await mdPgTableHasColumn(knex, MD_TABLE.item, 'item_urut')) {
            const siblings = await siblingRefs(knex, tenantId, parentId);
            row.item_urut = nextSiblingUrut(siblings, parentId);
        }
        const [inserted] = (await mdKnexTable(knex, MD_TABLE.item).insert(row).returning('*')) as Record<string, unknown>[];
        if (await knex.schema.hasTable('audit_log')) {
            await writeAudit(knex, { tenantId, entity: 'md_item', id: String(inserted!.item_id), action: 'insert', before: null, after: inserted, userId: ctx.userId });
        }
        const refs = await loadItemTreeRefs(knex, tenantId);
        const jenisOrder = refs.length > 0 ? await listMdJenisNomorOrder(knex, tenantId) : [];
        const stamped = refs.length > 0 ? stampItemTreeRows([inserted!], refs, jenisOrder)[0] : inserted!;
        return { result: mapMdItemPicklistRow(stamped), message: 'Item ditambahkan ke master item.' };
    } catch (e) {
        if (isPgUniqueViolation(e)) {
            throw errValidate(MD_ITEM_MSG.DUPLICATE);
        }
        throw e;
    }
}
