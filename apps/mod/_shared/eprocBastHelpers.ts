import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi BAST untuk pengguna. */
export const BAST_MSG = {
    NOT_FOUND: 'Data BAST tidak ditemukan.',
    CONTRACT_NOT_FOUND: 'Kontrak tidak ditemukan.',
    NOT_AVAILABLE: 'Data BAST belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    DOKUMEN_REQUIRED: 'Unggah atau isi tautan dokumen BAST sebelum mengajukan.',
    STATUS_ILLEGAL: 'Status BAST tidak mengizinkan aksi ini.',
    JENIS_INVALID: 'Jenis BAST harus penutupan atau pelaksanaan.',
    LINGKUP_INVALID: 'Lingkup BAST tidak dikenali.',
    DECISION_INVALID: 'Keputusan BAST tidak dikenali.',
    VENDOR_UNLINKED: 'Akun penyedia belum terhubung ke data vendor.',
    UNIQUE_CONFLICT: 'Nomor BAST sudah dipakai.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    MOVED_FROM_KONTRAK: 'Pengajuan dan keputusan BAST ada di modul Berita Acara Serah Terima.',
    HANDOVER_LATER: 'Pemeriksaan serah terima belum tersedia. Ajukan atau putuskan BAST terlebih dahulu.',
    FINDING_LATER: 'Temuan pemeriksaan belum tersedia.',
    HANDOVER_NOT_FOUND: 'Permintaan serah terima tidak ditemukan pada kontrak ini.',
} as const;

/** Status BAST yang diizinkan. */
export const BAST_STATUS = ['draft', 'submitted', 'approved', 'rejected'] as const;

/** Alias status BAST. */
export type BastStatus = (typeof BAST_STATUS)[number];

/** Jenis BAST: penutupan pengadaan atau pelaksanaan. */
export const BAST_JENIS = ['closure', 'execution'] as const;

/** Alias jenis BAST. */
export type BastJenis = (typeof BAST_JENIS)[number];

/** Lingkup serah terima pada BAST pelaksanaan. */
export const BAST_LINGKUP = ['partial', 'final', 'milestone', 'pho', 'fho'] as const;

/** Alias lingkup BAST. */
export type BastLingkup = (typeof BAST_LINGKUP)[number];

/** Label status untuk tampilan. */
export const BAST_STATUS_LABEL: Record<BastStatus, string> = {
    draft: 'Draf',
    submitted: 'Diajukan',
    approved: 'Disetujui',
    rejected: 'Ditolak',
};

/** Label jenis untuk tampilan. */
export const BAST_JENIS_LABEL: Record<BastJenis, string> = {
    closure: 'Penutupan',
    execution: 'Pelaksanaan',
};

/** Kolom urut yang diizinkan pada daftar BAST. */
const BAST_SORT_COLUMNS: Record<string, string> = {
    bast_dikirim_pada: 'b.bast_dikirim_pada',
    bast_status: 'b.bast_status',
    bast_jenis: 'b.bast_jenis',
    bast_nomor: 'b.bast_nomor',
    created_at: 'b.created_at',
};

/** UUID kanonik. */
const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Apakah BAST boleh diajukan ulang (draf atau ditolak). */
export function canSubmitBast(status: string | null | undefined): boolean {
    const s = String(status ?? 'draft').trim();
    return s === 'draft' || s === 'rejected';
}

/** Apakah BAST boleh disetujui atau ditolak (harus sudah diajukan). */
export function canDecideBast(status: string | null | undefined): boolean {
    return String(status ?? '').trim() === 'submitted';
}

/**
 * Jenis BAST. Kosong = penutupan, agar baris lama tanpa isian tetap closure.
 */
export function resolveBastJenis(raw: unknown): BastJenis {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '') {
        return 'closure';
    }
    if ((BAST_JENIS as readonly string[]).includes(s)) {
        return s as BastJenis;
    }
    throw errValidate(BAST_MSG.JENIS_INVALID);
}

/** Lingkup opsional; kosong menjadi null. */
export function resolveBastLingkup(raw: unknown): BastLingkup | null {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '') {
        return null;
    }
    if ((BAST_LINGKUP as readonly string[]).includes(s)) {
        return s as BastLingkup;
    }
    throw errValidate(BAST_MSG.LINGKUP_INVALID);
}

/** Status filter daftar; kosong atau tidak dikenal diabaikan (semua). */
export function resolveBastStatusFilter(raw: unknown): BastStatus | null {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '' || s === 'semua') {
        return null;
    }
    if ((BAST_STATUS as readonly string[]).includes(s)) {
        return s as BastStatus;
    }
    return null;
}

/** Filter jenis daftar; kosong = semua jenis. Nilai tidak dikenal ditolak. */
export function resolveBastJenisFilter(raw: unknown): BastJenis | null {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '' || s === 'semua') {
        return null;
    }
    if ((BAST_JENIS as readonly string[]).includes(s)) {
        return s as BastJenis;
    }
    throw errValidate(BAST_MSG.JENIS_INVALID);
}

/** Setujui BAST penutupan menyelesaikan header kontrak. Pelaksanaan tidak. */
export function shouldCompleteContractOnApprove(jenis: string | null | undefined): boolean {
    return resolveBastJenis(jenis) === 'closure';
}

/** Label status; kode tidak dikenal dikembalikan apa adanya. */
export function bastStatusLabel(status: string | null | undefined): string {
    const s = String(status ?? '').trim();
    if (!s) {
        return '';
    }
    return BAST_STATUS_LABEL[s as BastStatus] ?? s;
}

/** Label jenis; kosong dianggap penutupan. */
export function bastJenisLabel(jenis: string | null | undefined): string {
    return BAST_JENIS_LABEL[resolveBastJenis(jenis)];
}

/** Severity Tag untuk status BAST. */
export function bastStatusSeverity(
    status: string | null | undefined,
): 'secondary' | 'info' | 'warn' | 'success' | 'danger' {
    switch (String(status ?? '').trim()) {
        case 'submitted':
            return 'warn';
        case 'approved':
            return 'success';
        case 'rejected':
            return 'danger';
        default:
            return 'secondary';
    }
}

/** Urutan daftar: kolom di luar whitelist jatuh ke waktu buat, arah selain asc = desc. */
export function resolveBastSort(
    field: unknown,
    order: unknown,
): { column: string; dir: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    const column = BAST_SORT_COLUMNS[key] ?? 'b.created_at';
    const dir = String(order ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, dir };
}

/** Teks wajib. */
export function requireBastText(value: unknown, message: string = BAST_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID wajib. */
export function requireBastUuid(value: unknown, message: string = BAST_MSG.REQUIRED_FIELD): string {
    const text = requireBastText(value, message);
    if (!UUID_RE.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** UUID opsional. */
export function parseBastUuid(value: unknown, message: string = BAST_MSG.REQUIRED_FIELD): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    return requireBastUuid(text, message);
}

/** Pelanggaran unik Postgres. */
export function isBastUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}

/** Pelanggaran CHECK Postgres. */
export function isBastCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}
