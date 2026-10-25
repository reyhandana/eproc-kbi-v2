import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { parseOptionalDate, requireText } from '../_shared/eprocVendorHelpers.js';

/** Pesan daftar hitam untuk pengguna. */
export const BL_MSG = {
    NOT_READY: 'Pencatatan daftar hitam belum siap dipakai. Hubungi administrator.',
    NOT_FOUND: 'Catatan daftar hitam tidak ditemukan.',
    VENDOR_REQUIRED: 'Pilih penyedia yang akan dimasukkan ke daftar hitam.',
    VENDOR_NOT_FOUND: 'Penyedia tidak ditemukan.',
    VENDOR_STATUS: 'Hanya penyedia berstatus aktif yang dapat dimasukkan ke daftar hitam.',
    ALREADY_ACTIVE: 'Penyedia ini masih tercatat dalam daftar hitam yang berlaku.',
    JENIS_INVALID: 'Pilih jenis daftar hitam: sementara atau permanen.',
    ALASAN: 'Alasan daftar hitam wajib diisi.',
    SELESAI_REQUIRED: 'Daftar hitam sementara wajib punya tanggal berakhir.',
    SELESAI_BEFORE: 'Tanggal berakhir tidak boleh sebelum tanggal mulai.',
    PERIODE_INVALID: 'Periode daftar hitam tidak sesuai. Periksa tanggal mulai dan berakhir.',
    BUKTI_REQUIRED: 'Unggah bukti sebelum menyimpan.',
    BUKTI_INVALID: 'Bukti yang diunggah tidak valid. Unggah ulang berkasnya.',
    CABUT_ALASAN: 'Alasan pencabutan wajib diisi.',
    NOT_ACTIVE: 'Hanya daftar hitam yang masih berlaku yang dapat dicabut.',
    ALREADY_ENDED: 'Masa daftar hitam sudah berakhir.',
    ALREADY_REVOKED: 'Daftar hitam ini sudah dicabut.',
} as const;

/** Jenis sanksi yang dikenali. */
export type BlacklistJenis = 'sementara' | 'permanen';

/** Status baris daftar hitam. */
export type BlacklistStatus = 'active' | 'expired' | 'revoked' | 'pending_approval';

/** Kolom urut yang diizinkan (whitelist). */
const SORT_COLUMNS: Record<string, string> = {
    vendor_nama: 'v.vendor_nama',
    jenis: 'b.vendor_blacklist_jenis',
    mulai: 'b.vendor_blacklist_mulai',
    selesai: 'b.vendor_blacklist_selesai',
    status: 'b.vendor_blacklist_status',
    created_at: 'b.created_at',
};

/** Label jenis untuk tampilan. */
export function labelJenis(jenis: unknown): string {
    return String(jenis ?? '') === 'permanen' ? 'Permanen' : 'Sementara';
}

/** Label status untuk tampilan. */
export function labelStatus(status: unknown): string {
    const s = String(status ?? '');
    if (s === 'active') return 'Berlaku';
    if (s === 'expired') return 'Berakhir';
    if (s === 'revoked') return 'Dicabut';
    if (s === 'pending_approval') return 'Menunggu persetujuan';
    return s || '—';
}

/** Nada warna status (selaras pil di daftar). */
export function statusTone(status: unknown): 'danger' | 'warn' | 'inactive' | 'info' {
    const s = String(status ?? '');
    if (s === 'active') return 'danger';
    if (s === 'expired') return 'warn';
    if (s === 'pending_approval') return 'info';
    return 'inactive';
}

/** Jenis dari isian; alias bahasa Inggris ikut diterima. */
export function requireJenis(value: unknown): BlacklistJenis {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === 'permanen' || v === 'permanent') return 'permanen';
    if (v === 'sementara' || v === 'temporary') return 'sementara';
    throw errValidate(BL_MSG.JENIS_INVALID);
}

/**
 * Periode menurut jenis.
 * Permanen tidak menyimpan tanggal akhir. Sementara wajib tanggal akhir ≥ mulai.
 */
export function resolvePeriode(
    jenis: BlacklistJenis,
    mulaiRaw: unknown,
    selesaiRaw: unknown,
): { mulai: string; selesai: string | null } {
    const mulai = parseOptionalDate(mulaiRaw) ?? new Date().toISOString().slice(0, 10);
    if (jenis === 'permanen') {
        return { mulai, selesai: null };
    }
    const selesai = parseOptionalDate(selesaiRaw);
    if (!selesai) {
        throw errValidate(BL_MSG.SELESAI_REQUIRED);
    }
    if (selesai < mulai) {
        throw errValidate(BL_MSG.SELESAI_BEFORE);
    }
    return { mulai, selesai };
}

/** Path bukti harus hasil unggah modul ini, di folder penyedia yang sama. */
export function assertBuktiPath(vendorId: string, path: unknown): string {
    const p = String(path ?? '').trim();
    const prefix = `/storage/vendor/${vendorId}/`;
    if (!p.startsWith(prefix) || p.includes('..') || p.includes('\\') || p.includes('\0')) {
        throw errValidate(BL_MSG.BUKTI_INVALID);
    }
    const rest = p.slice(prefix.length);
    if (!/^[\w.-]+$/.test(rest)) {
        throw errValidate(BL_MSG.BUKTI_INVALID);
    }
    return p;
}

/** Alasan pencatatan, dipotong agar tidak menumpuk. */
export function requireAlasan(value: unknown): string {
    const text = requireText(value, BL_MSG.ALASAN);
    return text.slice(0, 4000);
}

/** Alasan cabut, dipotong agar tidak menumpuk. */
export function requireAlasanCabut(value: unknown): string {
    const text = requireText(value, BL_MSG.CABUT_ALASAN);
    return text.slice(0, 4000);
}

/** Urutan server: kolom asing kembali ke created_at desc. */
export function resolveBlacklistSort(
    field: unknown,
    order: unknown,
): { column: string; direction: 'asc' | 'desc' } {
    const column = SORT_COLUMNS[String(field ?? '').trim()] ?? 'b.created_at';
    const raw = String(order ?? '').trim().toLowerCase();
    if (column === 'b.created_at' && raw !== 'asc' && raw !== 'desc') {
        return { column, direction: 'desc' };
    }
    return { column, direction: raw === 'asc' ? 'asc' : 'desc' };
}
