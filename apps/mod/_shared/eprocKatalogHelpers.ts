import { errValidate } from './fwUserFacingErrors.js';

/** Pesan domain e-katalog untuk pengguna. */
export const KATALOG_MSG = {
    NOT_FOUND: 'Data katalog tidak ditemukan.',
    VENDOR_REQUIRED: 'Akun Anda belum terhubung dengan data penyedia. Hubungi pengelola pengadaan.',
    VENDOR_NOT_ACTIVE: 'Hanya penyedia aktif yang dapat mengelola katalog.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    KODE_REQUIRED: 'Kode item wajib diisi.',
    NAMA_REQUIRED: 'Nama item wajib diisi.',
    HARGA_INVALID: 'Harga harus angka nol atau lebih.',
    MIN_ORDER_INVALID: 'Jumlah minimal pesanan harus lebih dari nol.',
    DUPLICATE_KODE: 'Kode item sudah dipakai pada katalog penyedia Anda.',
    STATUS_EDIT: 'Item tidak dapat diubah pada status saat ini.',
    STATUS_SUBMIT: 'Hanya item berstatus draf atau ditolak yang dapat diajukan review.',
    STATUS_REVIEW: 'Hanya item menunggu review yang dapat diputuskan.',
    STATUS_ARCHIVE: 'Item ini tidak dapat diarsipkan.',
    REJECT_REASON: 'Alasan penolakan atau pengembalian wajib diisi.',
    NOT_PUBLISHED: 'Item belum dipublikasikan di marketplace.',
    QTY_INVALID: 'Jumlah beli harus lebih dari nol.',
    PENAWARAN_NOT_FOUND: 'Permintaan penawaran tidak ditemukan.',
    PENAWARAN_JUDUL_REQUIRED: 'Judul penawaran wajib diisi.',
    PENAWARAN_VENDOR_REQUIRED: 'Pilih minimal satu penyedia untuk diundang.',
    PENAWARAN_ITEM_REQUIRED: 'Minimal satu baris kebutuhan wajib diisi.',
    PENAWARAN_STATUS_RESPOND: 'Penawaran ini tidak dapat dijawab pada status saat ini.',
    PENAWARAN_STATUS_DECIDE: 'Keputusan hanya dapat dibuat saat penawaran dibuka atau evaluasi.',
    PENAWARAN_STATUS_CANCEL: 'Penawaran ini tidak dapat dibatalkan.',
    PENAWARAN_VENDOR_ROW: 'Undangan penyedia tidak ditemukan pada penawaran ini.',
    PENAWARAN_HARGA_REQUIRED: 'Isi harga untuk setiap baris yang ditawarkan.',
    PENAWARAN_ALREADY_DECIDED: 'Penawaran ini sudah selesai diputuskan.',
    KONTRAK_NOT_FOUND: 'Kontrak katalog tidak ditemukan.',
    KONTRAK_STATUS_COMPLETE: 'Hanya kontrak aktif yang dapat diselesaikan.',
    KONTRAK_STATUS_CANCEL: 'Kontrak ini tidak dapat dibatalkan.',
    DISABLED: 'Fitur e-katalog belum diaktifkan untuk organisasi Anda. Hubungi pengelola sistem.',
    DOKUMEN_NOT_FOUND: 'Dokumen katalog tidak ditemukan.',
    DOKUMEN_STATUS: 'Dokumen hanya dapat diunggah atau dihapus saat item berstatus draf atau ditolak.',
    KONTRAK_DOKUMEN_NOT_FOUND: 'Dokumen kontrak tidak ditemukan.',
    KONTRAK_DOKUMEN_STATUS:
        'Dokumen hanya dapat diunggah atau dihapus saat kontrak berstatus draf atau aktif.',
} as const;

/** Status item katalog. */
export const KATALOG_ITEM_STATUS = [
    'draft',
    'pending_review',
    'published',
    'rejected',
    'archived',
] as const;

/** Tipe status item. */
export type KatalogItemStatus = (typeof KATALOG_ITEM_STATUS)[number];

/** Label status untuk UI. */
export const KATALOG_ITEM_STATUS_LABEL: Record<KatalogItemStatus, string> = {
    draft: 'Draf',
    pending_review: 'Menunggu Review',
    published: 'Dipublikasikan',
    rejected: 'Ditolak',
    archived: 'Diarsipkan',
};

/** Whitelist kolom urutan list item. */
export const KATALOG_ITEM_SORT_FIELDS = {
    katalog_item_kode: 'ki.katalog_item_kode',
    katalog_item_nama: 'ki.katalog_item_nama',
    katalog_item_harga: 'ki.katalog_item_harga',
    katalog_item_status: 'ki.katalog_item_status',
    updated_at: 'ki.updated_at',
    created_at: 'ki.created_at',
} as const;

/** Apakah status boleh diubah isian oleh vendor. */
export function canEditItemStatus(status: string): boolean {
    return status === 'draft' || status === 'rejected';
}

/** Apakah status boleh diajukan review. */
export function canSubmitItemStatus(status: string): boolean {
    return status === 'draft' || status === 'rejected';
}

/** Apakah status boleh diarsipkan. */
export function canArchiveItemStatus(status: string): boolean {
    return status === 'published' || status === 'draft' || status === 'rejected';
}

/** Resolve sort field+order aman. */
export function resolveKatalogItemSort(
    sortField: unknown,
    sortOrder: unknown,
): { column: string; direction: 'asc' | 'desc' } {
    const key = String(sortField ?? '').trim();
    const column =
        key && key in KATALOG_ITEM_SORT_FIELDS
            ? KATALOG_ITEM_SORT_FIELDS[key as keyof typeof KATALOG_ITEM_SORT_FIELDS]
            : KATALOG_ITEM_SORT_FIELDS.updated_at;
    const orderRaw = String(sortOrder ?? '').toLowerCase();
    const direction: 'asc' | 'desc' =
        orderRaw === 'asc' || orderRaw === '1' || orderRaw === 'ascending' ? 'asc' : 'desc';
    return { column, direction };
}

/** Teks wajib. */
export function requireKatalogText(value: unknown, message: string = KATALOG_MSG.REQUIRED): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** Angka non-negatif. */
export function requireNonNegNumber(value: unknown, message: string): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(message);
    }
    return n;
}

/** Angka positif. */
export function requirePositiveNumber(value: unknown, message: string): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) {
        throw errValidate(message);
    }
    return n;
}

/** Format kode item otomatis: KLG-YYYY-NNNN. */
export function formatKatalogItemKode(year: number, seq: number): string {
    return `KLG-${year}-${String(seq).padStart(4, '0')}`;
}

/** Format kode kontrak katalog: KK-YYYY-NNNN. */
export function formatKatalogKontrakKode(year: number, seq: number): string {
    return `KK-${year}-${String(seq).padStart(4, '0')}`;
}

/** Status header penawaran katalog. */
export const KATALOG_PENAWARAN_STATUS = [
    'draft',
    'dibuka',
    'evaluasi',
    'selesai',
    'batal',
    'kedaluwarsa',
] as const;

/** Tipe status header penawaran. */
export type KatalogPenawaranStatus = (typeof KATALOG_PENAWARAN_STATUS)[number];

/** Label status header penawaran. */
export const KATALOG_PENAWARAN_STATUS_LABEL: Record<KatalogPenawaranStatus, string> = {
    draft: 'Draf',
    dibuka: 'Dibuka',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    batal: 'Dibatalkan',
    kedaluwarsa: 'Kedaluwarsa',
};

/** Status undangan per vendor. */
export const KATALOG_PENAWARAN_VENDOR_STATUS = [
    'diundang',
    'ditawarkan',
    'revisi',
    'terpilih',
    'tidak_terpilih',
    'ditolak_vendor',
    'tidak_menjawab',
] as const;

/** Tipe status undangan vendor. */
export type KatalogPenawaranVendorStatus = (typeof KATALOG_PENAWARAN_VENDOR_STATUS)[number];

/** Label status undangan vendor. */
export const KATALOG_PENAWARAN_VENDOR_STATUS_LABEL: Record<KatalogPenawaranVendorStatus, string> = {
    diundang: 'Diundang',
    ditawarkan: 'Ditawarkan',
    revisi: 'Revisi',
    terpilih: 'Terpilih',
    tidak_terpilih: 'Tidak terpilih',
    ditolak_vendor: 'Ditolak penyedia',
    tidak_menjawab: 'Tidak menjawab',
};

/** Whitelist urutan list penawaran. */
export const KATALOG_PENAWARAN_SORT_FIELDS = {
    katalog_penawaran_kode: 'kp.katalog_penawaran_kode',
    katalog_penawaran_judul: 'kp.katalog_penawaran_judul',
    katalog_penawaran_status: 'kp.katalog_penawaran_status',
    updated_at: 'kp.updated_at',
    created_at: 'kp.created_at',
} as const;

/** Vendor boleh jawab jika diundang/revisi dan header dibuka/evaluasi. */
export function canVendorRespondPenawaran(headerStatus: string, vendorStatus: string): boolean {
    const hs = String(headerStatus ?? '');
    const vs = String(vendorStatus ?? '');
    return (hs === 'dibuka' || hs === 'evaluasi') && (vs === 'diundang' || vs === 'revisi');
}

/** Pembeli boleh putuskan saat dibuka/evaluasi. */
export function canBuyerDecidePenawaran(headerStatus: string): boolean {
    const hs = String(headerStatus ?? '');
    return hs === 'dibuka' || hs === 'evaluasi';
}

/** Pembeli boleh batalkan sebelum selesai. */
export function canCancelPenawaran(headerStatus: string): boolean {
    const hs = String(headerStatus ?? '');
    return hs === 'draft' || hs === 'dibuka' || hs === 'evaluasi';
}

/** Resolve sort penawaran. */
export function resolveKatalogPenawaranSort(
    sortField: unknown,
    sortOrder: unknown,
): { column: string; direction: 'asc' | 'desc' } {
    const key = String(sortField ?? '').trim();
    const column =
        key && key in KATALOG_PENAWARAN_SORT_FIELDS
            ? KATALOG_PENAWARAN_SORT_FIELDS[key as keyof typeof KATALOG_PENAWARAN_SORT_FIELDS]
            : KATALOG_PENAWARAN_SORT_FIELDS.updated_at;
    const orderRaw = String(sortOrder ?? '').toLowerCase();
    const direction: 'asc' | 'desc' =
        orderRaw === 'asc' || orderRaw === '1' || orderRaw === 'ascending' ? 'asc' : 'desc';
    return { column, direction };
}

/** Format kode RFQ: RFQ-YYYY-NNNN. */
export function formatKatalogPenawaranKode(year: number, seq: number): string {
    return `RFQ-${year}-${String(seq).padStart(4, '0')}`;
}

/** Status kontrak katalog. */
export const KATALOG_KONTRAK_STATUS = ['draft', 'aktif', 'selesai', 'batal'] as const;

/** Tipe status kontrak. */
export type KatalogKontrakStatus = (typeof KATALOG_KONTRAK_STATUS)[number];

/** Label status kontrak. */
export const KATALOG_KONTRAK_STATUS_LABEL: Record<KatalogKontrakStatus, string> = {
    draft: 'Draf',
    aktif: 'Aktif',
    selesai: 'Selesai',
    batal: 'Dibatalkan',
};

/** Label sumber kontrak. */
export const KATALOG_KONTRAK_SUMBER_LABEL: Record<'langsung' | 'penawaran', string> = {
    langsung: 'Beli langsung',
    penawaran: 'Hasil penawaran',
};

/** Whitelist urutan list kontrak. */
export const KATALOG_KONTRAK_SORT_FIELDS = {
    katalog_kontrak_kode: 'kk.katalog_kontrak_kode',
    katalog_kontrak_judul: 'kk.katalog_kontrak_judul',
    katalog_kontrak_status: 'kk.katalog_kontrak_status',
    katalog_kontrak_nilai: 'kk.katalog_kontrak_nilai',
    updated_at: 'kk.updated_at',
    created_at: 'kk.created_at',
} as const;

/** Kontrak aktif boleh diselesaikan. */
export function canCompleteKontrak(status: string): boolean {
    return String(status ?? '') === 'aktif';
}

/** Draft/aktif boleh dibatalkan. */
export function canCancelKontrak(status: string): boolean {
    const s = String(status ?? '');
    return s === 'draft' || s === 'aktif';
}

/** Draft/aktif boleh kelola lampiran kontrak. */
export function canManageKontrakDokumen(status: string): boolean {
    const s = String(status ?? '');
    return s === 'draft' || s === 'aktif';
}

/** Resolve sort kontrak. */
export function resolveKatalogKontrakSort(
    sortField: unknown,
    sortOrder: unknown,
): { column: string; direction: 'asc' | 'desc' } {
    const key = String(sortField ?? '').trim();
    const column =
        key && key in KATALOG_KONTRAK_SORT_FIELDS
            ? KATALOG_KONTRAK_SORT_FIELDS[key as keyof typeof KATALOG_KONTRAK_SORT_FIELDS]
            : KATALOG_KONTRAK_SORT_FIELDS.updated_at;
    const orderRaw = String(sortOrder ?? '').toLowerCase();
    const direction: 'asc' | 'desc' =
        orderRaw === 'asc' || orderRaw === '1' || orderRaw === 'ascending' ? 'asc' : 'desc';
    return { column, direction };
}
