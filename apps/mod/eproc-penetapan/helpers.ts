import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan validasi domain penetapan untuk pengguna. */
export const EPROC_PENETAPAN_MSG = {
    NOT_FOUND: 'Data penetapan tidak ditemukan.',
    NOT_AVAILABLE: 'Data penetapan belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan.',
    VENDOR_REQUIRED: 'Pilih vendor pemenang.',
    EVALUASI_HASIL_REQUIRED:
        'Penetapan memerlukan hasil evaluasi. Hitung dan simpan ranking evaluasi terlebih dahulu.',
    EVALUASI_VENDOR_REQUIRED:
        'Vendor yang dipilih harus ada di hasil evaluasi paket ini.',
    STATUS_ILLEGAL: 'Status penetapan tidak mengizinkan aksi ini.',
    ALREADY_DITETAPKAN: 'Pemenang sudah ditetapkan untuk paket ini.',
    PIC_USER_REQUIRED: 'Pilih pengguna yang akan ditugaskan sebagai PIC.',
    PIC_USER_NOT_FOUND: 'Pengguna PIC tidak ditemukan.',
    FASE2_STUB: 'Fitur ini belum aktif (Fase 2).',
    UNIQUE_CONFLICT: 'Data bentrok dengan entri yang sudah ada.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Status penetapan yang diizinkan DDL. */
export const PENETAPAN_STATUS = [
    'draft',
    'direkomendasikan',
    'pending_approval',
    'ditetapkan',
    'dibatalkan',
] as const;

/** Alias status penetapan. */
export type PenetapanStatus = (typeof PENETAPAN_STATUS)[number];

/** Baris ranking ringkas untuk salinan JSONB. */
export type RankingRowSnapshot = {
    evaluasi_hasil_id: string;
    vendor_id: string;
    vendor_nama?: string | null;
    evaluasi_hasil_rank: number | null;
    evaluasi_hasil_nilai_akhir: number | null;
};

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
    message: string = EPROC_PENETAPAN_MSG.REQUIRED_FIELD,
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
    message: string = EPROC_PENETAPAN_MSG.REQUIRED_FIELD,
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
    throw errValidate(EPROC_PENETAPAN_MSG.FASE2_STUB);
}

/**
 * Salin ranking evaluasi_hasil ke objek JSONB audit dasar penetapan.
 * Tidak menghitung ulang — hanya snapshot ringkas.
 */
export function buildDasarRanking(
    rows: RankingRowSnapshot[],
    meta?: { paket_id?: string; copied_at?: string },
): Record<string, unknown> {
    const copiedAt = meta?.copied_at ?? new Date().toISOString();
    return {
        paket_id: meta?.paket_id ?? null,
        copied_at: copiedAt,
        source: 'evaluasi_hasil',
        ranking: rows.map((r) => ({
            evaluasi_hasil_id: r.evaluasi_hasil_id,
            vendor_id: r.vendor_id,
            vendor_nama: r.vendor_nama ?? null,
            rank: r.evaluasi_hasil_rank,
            nilai_akhir: r.evaluasi_hasil_nilai_akhir,
        })),
    };
}

/** Apakah status boleh diubah lewat rekomendasi. */
export function canApplyRekomendasi(status: string | null | undefined): boolean {
    const s = String(status ?? 'draft').trim();
    return s === 'draft' || s === 'direkomendasikan' || s === 'pending_approval';
}

/** Apakah status boleh ditetapkan. */
export function canApplyTetapkan(status: string | null | undefined): boolean {
    const s = String(status ?? '').trim();
    return s === 'direkomendasikan' || s === 'pending_approval' || s === 'draft';
}

/** Severity Tag UI untuk status penetapan. */
export function penetapanStatusSeverity(
    status: string | null | undefined,
): 'secondary' | 'info' | 'warn' | 'success' | 'danger' {
    switch (String(status ?? '').trim()) {
        case 'direkomendasikan':
            return 'info';
        case 'pending_approval':
            return 'warn';
        case 'ditetapkan':
            return 'success';
        case 'dibatalkan':
            return 'danger';
        default:
            return 'secondary';
    }
}
