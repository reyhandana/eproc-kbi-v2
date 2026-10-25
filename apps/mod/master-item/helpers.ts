/**
 * Aturan pohon master item.
 * Nomor dan jalur dihitung di `_shared` agar picklist transaksi memakai sumber yang sama.
 */
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import type { ItemTipe } from '../_shared/eprocMdItemTree.js';

export {
    buildItemNomorMap,
    buildItemTree,
    compareJenisNama,
    compareNomor,
    descendantIds,
    expandedKeysOf,
    filterItemRows,
    itemPicklistLabel,
    keepWithAncestors,
    matchItemKeyword,
    nextSiblingUrut,
    parentCreatesCycle,
    parentKey,
    siblingRank,
    stampItemTreeRows,
    withItemNomor,
} from '../_shared/eprocMdItemTree.js';

export type { ItemNodeRef, ItemTipe, ItemTreeNode } from '../_shared/eprocMdItemTree.js';

/** Pesan validasi pohon item (tanpa istilah teknis). */
export const ITEM_TREE_MSG = {
    PARENT_MISSING: 'Kelompok induk tidak ditemukan.',
    PARENT_SELF: 'Data tidak boleh menjadi induk dirinya sendiri.',
    PARENT_CYCLE: 'Induk tidak boleh berupa subkategori di bawah data ini.',
    HAS_CHILDREN: 'Hapus subkategori di dalamnya terlebih dahulu.',
    JENIS_ROOT: 'Jenis pengadaan wajib dipilih untuk level atas.',
    JENIS_PARENT: 'Jenis pengadaan pada induk belum diisi.',
    TIPE: 'Pilih kelompok atau item.',
    URUT: 'Urutan tidak valid.',
} as const;

/** Kelompok atau item. Kosong dianggap item agar data lama tetap item. */
export function parseItemTipe(raw: unknown): ItemTipe {
    const tipe = String(raw ?? '').trim().toLowerCase();
    if (tipe === '' || tipe === 'item') return 'item';
    if (tipe === 'kelompok' || tipe === 'kategori') return 'kelompok';
    throw errValidate(ITEM_TREE_MSG.TIPE);
}

/** Urutan saudara. Kosong = biarkan server mengisi di belakang. */
export function parseItemUrut(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 9999) {
        throw errValidate(ITEM_TREE_MSG.URUT);
    }
    return n;
}
