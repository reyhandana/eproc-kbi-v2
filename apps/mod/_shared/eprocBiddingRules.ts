import { errValidate } from './fwUserFacingErrors.js';

/** Pesan aturan harga/jendela ronde (dipakai modul bidding dan paket-pekerjaan). */
export const BIDDING_RULE_MSG = {
    CEILING_EXCEEDED: 'Harga melebihi batas ceiling ronde sebelumnya.',
    PERBAIKAN_HARGA: 'Harga harus lebih rendah dari penawaran Anda sebelumnya.',
    HARGA_INVALID: 'Harga tidak valid.',
    TKDN_INVALID: 'Nilai TKDN harus antara 0 dan 100.',
} as const;

/** Parse boolean (default false). */
export function parseBool(value: unknown, defaultValue = false): boolean {
    if (value === true || value === 1 || value === '1' || value === 'true' || value === 't') {
        return true;
    }
    if (value === false || value === 0 || value === '0' || value === 'false' || value === 'f') {
        return false;
    }
    if (value === null || value === undefined || String(value).trim() === '') {
        return defaultValue;
    }
    return Boolean(value);
}

/** Angka harga ≥ 0; null bila kosong dan tidak wajib. */
export function parseOptionalHarga(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(BIDDING_RULE_MSG.HARGA_INVALID);
    }
    return n;
}

/** TKDN 0–100 atau null. */
export function parseOptionalTkdn(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        throw errValidate(BIDDING_RULE_MSG.TKDN_INVALID);
    }
    return n;
}

/**
 * True bila now ada di dalam jendela mulai–selesai.
 * Null mulai/selesai = tidak membatasi sisi tersebut.
 */
export function isWithinRoundWindow(
    mulai: unknown,
    selesai: unknown,
    now: Date = new Date(),
): boolean {
    const t = now.getTime();
    if (mulai != null && String(mulai).trim() !== '') {
        const start = new Date(String(mulai)).getTime();
        if (Number.isFinite(start) && t < start) {
            return false;
        }
    }
    if (selesai != null && String(selesai).trim() !== '') {
        const end = new Date(String(selesai)).getTime();
        if (Number.isFinite(end) && t > end) {
            return false;
        }
    }
    return true;
}

/**
 * Validasi ceiling: harga ≤ min harga ronde sebelumnya.
 * Mengembalikan pesan error atau null jika lolos.
 */
export function validateCeilingHarga(
    harga: number,
    minHargaSebelumnya: number | null,
): string | null {
    if (minHargaSebelumnya == null) {
        return null;
    }
    if (harga > minHargaSebelumnya) {
        return `${BIDDING_RULE_MSG.CEILING_EXCEEDED} (maks. ${minHargaSebelumnya}).`;
    }
    return null;
}

/**
 * Validasi wajib perbaikan harga: harga < harga sendiri ronde sebelumnya.
 */
export function validatePerbaikanHarga(
    harga: number,
    hargaSayaSebelumnya: number | null,
): string | null {
    if (hargaSayaSebelumnya == null) {
        return null;
    }
    if (harga >= hargaSayaSebelumnya) {
        return `${BIDDING_RULE_MSG.PERBAIKAN_HARGA} (${hargaSayaSebelumnya}).`;
    }
    return null;
}
