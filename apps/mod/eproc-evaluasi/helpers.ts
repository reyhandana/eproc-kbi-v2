import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan validasi domain evaluasi untuk pengguna. */
export const EPROC_EVALUASI_MSG = {
    NOT_FOUND: 'Data evaluasi tidak ditemukan.',
    NOT_AVAILABLE: 'Data evaluasi belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan.',
    PAKET_NO_METODE: 'Paket belum memiliki metode evaluasi.',
    KOMPONEN_NOT_FOUND: 'Komponen evaluasi tidak ditemukan.',
    HARGA_OTOMATIS_MANUAL:
        'Skor untuk komponen harga otomatis dihitung sistem dan tidak boleh diisi manual.',
    SKOR_INVALID: 'Nilai skor tidak valid.',
    FORMULA_UNSUPPORTED: 'Metode evaluasi memakai formula yang belum didukung.',
    BOBOT_NOT_100: 'Total bobot komponen skor harus 100.',
    NEGOSIASI_NOT_FOUND: 'Data negosiasi tidak ditemukan.',
    BA_URL_REQUIRED: 'URL berita acara wajib diisi.',
    FASE2_STUB: 'Fitur ini belum aktif (Fase 2).',
    UNIQUE_CONFLICT: 'Data bentrok dengan entri yang sudah ada.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    const wrapped = (data as { result?: unknown } | null)?.result;
    return Array.isArray(wrapped) ? wrapped : [];
}

/** Teks wajib, trim; lempar bila kosong. */
export function requireText(
    value: unknown,
    message: string = EPROC_EVALUASI_MSG.REQUIRED_FIELD,
): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(
    value: unknown,
    message: string = EPROC_EVALUASI_MSG.REQUIRED_FIELD,
): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional (kosong → null). */
export function parseOptionalUuid(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    return requireUuid(text);
}

/** Angka skor ≥ 0. */
export function requireSkorNilai(value: unknown): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(EPROC_EVALUASI_MSG.SKOR_INVALID);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(EPROC_EVALUASI_MSG.SKOR_INVALID);
    }
    return n;
}

/** Angka harga opsional ≥ 0. */
export function parseOptionalHarga(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(EPROC_EVALUASI_MSG.CHECK_FAILED);
    }
    return n;
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}

/** CHECK constraint violation Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/** Stub Fase 2 — pesan tetap. */
export function fase2Stub(): never {
    throw errValidate(EPROC_EVALUASI_MSG.FASE2_STUB);
}

/**
 * Urutkan hasil formula lalu beri rank 1..n.
 * higherIsBetter: true → nilai tertinggi rank 1; false → nilai terendah rank 1.
 * Nilai -1 (gugur) selalu di akhir.
 */
export function assignRanks(
    results: Array<{ vendorId: string; nilaiAkhir: number; detail: Record<string, unknown> }>,
    higherIsBetter: boolean,
): Array<{
    vendorId: string;
    nilaiAkhir: number;
    rank: number;
    detail: Record<string, unknown>;
}> {
    const sorted = [...results].sort((a, b) => {
        const aGugur = a.nilaiAkhir < 0;
        const bGugur = b.nilaiAkhir < 0;
        if (aGugur && !bGugur) {
            return 1;
        }
        if (!aGugur && bGugur) {
            return -1;
        }
        if (aGugur && bGugur) {
            return 0;
        }
        return higherIsBetter ? b.nilaiAkhir - a.nilaiAkhir : a.nilaiAkhir - b.nilaiAkhir;
    });

    return sorted.map((r, i) => ({
        vendorId: r.vendorId,
        nilaiAkhir: r.nilaiAkhir,
        rank: i + 1,
        detail: r.detail,
    }));
}
