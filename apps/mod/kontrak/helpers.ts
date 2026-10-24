import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan validasi domain kontrak untuk pengguna. */
export const KONTRAK_MSG = {
    NOT_FOUND: 'Data kontrak tidak ditemukan.',
    NOT_AVAILABLE: 'Data kontrak belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PAKET_NOT_FOUND: 'Paket tidak ditemukan.',
    PAKET_REQUIRED: 'Pilih paket untuk membuat kontrak.',
    PENETAPAN_REQUIRED:
        'Kontrak hanya dapat dibuat setelah pemenang ditetapkan. Selesaikan penetapan terlebih dahulu.',
    PENETAPAN_NOT_DITETAPKAN:
        'Pemenang paket belum ditetapkan. Tetapkan pemenang sebelum membuat kontrak.',
    VENDOR_REQUIRED: 'Vendor pemenang tidak tersedia pada penetapan.',
    ALREADY_EXISTS: 'Kontrak untuk paket ini sudah ada.',
    VERSI_REQUIRED: 'Nomor dan tipe versi dokumen wajib diisi.',
    VERSI_TIPE_INVALID: 'Tipe versi harus draft, revisi, atau addendum.',
    PO_SPK_NOT_FOUND: 'Data PO/SPK tidak ditemukan.',
    AGREEMENT_NOT_FOUND: 'Data Agreement tidak ditemukan.',
    BAST_NOT_FOUND: 'Data BAST tidak ditemukan.',
    BAST_STATUS_ILLEGAL: 'Status BAST tidak mengizinkan aksi ini.',
    BAST_DOKUMEN_REQUIRED: 'Unggah atau isi tautan dokumen BAST sebelum mengajukan.',
    STATUS_ILLEGAL: 'Status kontrak tidak mengizinkan aksi ini.',
    TOP_FORBIDDEN: 'Anda tidak berhak mengubah Term of Payment (ToP).',
    FASE2_STUB: 'Fitur ini belum aktif (Fase 2).',
    LEGAL_NOT_FOUND: 'Data handoff Legal belum ada.',
    LEGAL_STATUS_ILLEGAL: 'Status handoff Legal tidak mengizinkan aksi ini.',
    POLA_ILLEGAL: 'Pola penutupan kontrak tidak mengizinkan aksi ini.',
    SIMPLE_VERSI_REQUIRED: 'Unggah minimal satu versi dokumen SPK sebelum menutup kontrak.',
    KONTRAK_ALREADY_SELESAI: 'Kontrak sudah selesai atau dibatalkan.',
    RETURN_ALASAN_REQUIRED: 'Isi alasan pengembalian ke Tim Pengadaan.',
    UNIQUE_CONFLICT: 'Data bentrok dengan entri yang sudah ada.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
    TTE_DISABLED: 'Tanda tangan elektronik nonaktif untuk organisasi ini.',
    TTE_ENTITAS_INVALID: 'Jenis dokumen TTE tidak dikenali.',
} as const;

/** Pola penutupan kontrak (selaras flag tenant). */
export const KONTRAK_POLA = [
    'legal_handoff',
    'po_spk_agreement_bast',
    'simple_spk',
] as const;

/** Alias pola penutupan. */
export type KontrakPola = (typeof KONTRAK_POLA)[number];

/** Status kontrak yang diizinkan DDL. */
export const KONTRAK_STATUS = ['draft', 'active', 'completed', 'cancelled'] as const;

/** Alias status kontrak. */
export type KontrakStatus = (typeof KONTRAK_STATUS)[number];

/** Label Bahasa Indonesia untuk `contract_status`. */
export const KONTRAK_STATUS_LABEL: Record<KontrakStatus, string> = {
    draft: 'Draf',
    active: 'Berjalan',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
};

/** Label tampilan status kontrak; kode tidak dikenal dikembalikan apa adanya. */
export function kontrakStatusLabel(status: string | null | undefined): string {
    const s = String(status ?? '').trim();
    if (!s) {
        return '';
    }
    return KONTRAK_STATUS_LABEL[s as KontrakStatus] ?? s;
}

/** Tipe versi dokumen kontrak. */
export const KONTRAK_VERSI_TIPE = ['draft', 'revisi', 'addendum'] as const;

/** Alias tipe versi. */
export type KontrakVersiTipe = (typeof KONTRAK_VERSI_TIPE)[number];

/** Status BAST yang diizinkan DDL. */
export const BAST_STATUS = ['draft', 'submitted', 'approved', 'rejected'] as const;

/** Status handoff Legal yang diizinkan DDL. */
export const KONTRAK_LEGAL_STATUS = ['draft', 'handoff', 'dikembalikan', 'selesai'] as const;

/** Alias status handoff legal (contract_legal). */
export type KontrakLegalStatus = (typeof KONTRAK_LEGAL_STATUS)[number];

/** Alias status BAST. */
export type BastStatus = (typeof BAST_STATUS)[number];

/** Grup yang boleh mengubah ToP (Term of Payment) pada PO/SPK. */
export const TOP_EDIT_GROUPS = ['developer', 'tim-pengadaan'] as const;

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
    message: string = KONTRAK_MSG.REQUIRED_FIELD,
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
    message: string = KONTRAK_MSG.REQUIRED_FIELD,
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

/** Angka opsional (null bila kosong). */
export function parseOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n)) {
        throw errValidate(KONTRAK_MSG.CHECK_FAILED);
    }
    return n;
}

/** Tanggal opsional YYYY-MM-DD / Date → string tanggal atau null. */
export function parseOptionalDate(value: unknown): string | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString().slice(0, 10);
    }
    const text = String(value).trim();
    if (text === '') {
        return null;
    }
    const d = new Date(text);
    if (Number.isNaN(d.getTime())) {
        throw errValidate(KONTRAK_MSG.CHECK_FAILED);
    }
    return text.slice(0, 10);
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
    throw errValidate(KONTRAK_MSG.FASE2_STUB);
}

/** Normalisasi pola penutupan dari flag tenant (default MVP pola B). */
export function resolveKontrakPola(raw: unknown): KontrakPola {
    const s = String(raw ?? '').trim();
    if ((KONTRAK_POLA as readonly string[]).includes(s)) {
        return s as KontrakPola;
    }
    return 'po_spk_agreement_bast';
}

/** Validasi tipe versi dokumen. */
export function requireVersiTipe(value: unknown): KontrakVersiTipe {
    const s = String(value ?? '').trim();
    if (!(KONTRAK_VERSI_TIPE as readonly string[]).includes(s)) {
        throw errValidate(KONTRAK_MSG.VERSI_TIPE_INVALID);
    }
    return s as KontrakVersiTipe;
}

/** Tanggal/waktu opsional → ISO string atau null. */
export function parseOptionalDateTime(value: unknown): string | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const d = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(KONTRAK_MSG.CHECK_FAILED);
    }
    return d.toISOString();
}

/** Label UI untuk pola penutupan. */
export function kontrakPolaLabel(pola: string | null | undefined): string {
    switch (String(pola ?? '').trim()) {
        case 'legal_handoff':
            return 'Pola A — Handoff Legal';
        case 'simple_spk':
            return 'Pola C — SPK sederhana';
        default:
            return 'Pola B — PO/Agreement/BAST';
    }
}

/** Apakah kontrak boleh di-handoff ke Legal (pola A). */
export function canHandoffLegal(
    pola: string | null | undefined,
    kontrakStatus: string | null | undefined,
    legalStatus: string | null | undefined,
): boolean {
    if (String(pola ?? '').trim() !== 'legal_handoff') {
        return false;
    }
    const ks = String(kontrakStatus ?? '').trim();
    if (ks === 'completed' || ks === 'cancelled') {
        return false;
    }
    const ls = String(legalStatus ?? 'draft').trim();
    return ls === 'draft' || ls === 'dikembalikan';
}

/** Apakah Legal boleh mengembalikan ke Tim Pengadaan. */
export function canReturnLegal(legalStatus: string | null | undefined): boolean {
    return String(legalStatus ?? '').trim() === 'handoff';
}

/** Apakah kontrak pola C boleh ditutup (selesai) hanya dengan versi SPK. */
export function canTutupSimpleSpk(
    pola: string | null | undefined,
    kontrakStatus: string | null | undefined,
    versiCount: number,
): boolean {
    if (String(pola ?? '').trim() !== 'simple_spk') {
        return false;
    }
    const ks = String(kontrakStatus ?? '').trim();
    if (ks === 'completed' || ks === 'cancelled') {
        return false;
    }
    return versiCount > 0;
}

/** Severity Tag UI untuk status handoff Legal. */
export function legalStatusSeverity(
    status: string | null | undefined,
): 'secondary' | 'info' | 'warn' | 'success' | 'danger' {
    switch (String(status ?? '').trim()) {
        case 'handoff':
            return 'warn';
        case 'dikembalikan':
            return 'danger';
        case 'selesai':
            return 'success';
        default:
            return 'secondary';
    }
}

/** Parse ToP JSONB (array/object/string → object|array|null). */
export function parseTerminJson(raw: unknown): unknown {
    if (raw == null || raw === '') {
        return null;
    }
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw) as unknown;
        } catch {
            throw errValidate(KONTRAK_MSG.CHECK_FAILED);
        }
    }
    if (typeof raw === 'object') {
        return raw;
    }
    throw errValidate(KONTRAK_MSG.CHECK_FAILED);
}

/** Apakah user (via daftar group_id) boleh mengubah ToP. */
export function canEditTop(groupIds: string[] | null | undefined): boolean {
    const set = new Set((groupIds ?? []).map((g) => String(g).trim()));
    return TOP_EDIT_GROUPS.some((g) => set.has(g));
}

/** Apakah BAST boleh diajukan (dari draft atau rejected). */
export function canSubmitBast(status: string | null | undefined): boolean {
    const s = String(status ?? 'draft').trim();
    return s === 'draft' || s === 'rejected';
}

/** Apakah BAST boleh di-approve/reject (harus submitted). */
export function canDecideBast(status: string | null | undefined): boolean {
    return String(status ?? '').trim() === 'submitted';
}

/**
 * Filter jatuh tempo: contract_selesai pada/ sebelum batas (hari dari hari ini).
 * daysAhead=0 → sudah jatuh tempo hari ini atau lewat; >0 → dalam N hari ke depan.
 */
export function isJatuhTempo(
    kontrakSelesai: string | Date | null | undefined,
    daysAhead = 0,
    now: Date = new Date(),
): boolean {
    if (kontrakSelesai == null || kontrakSelesai === '') {
        return false;
    }
    const end =
        kontrakSelesai instanceof Date
            ? new Date(kontrakSelesai)
            : new Date(String(kontrakSelesai));
    if (Number.isNaN(end.getTime())) {
        return false;
    }
    /** Bandingkan tanggal kalender (UTC date part). */
    const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const limit = today + Math.max(0, daysAhead) * 86400000;
    return endDay <= limit;
}

/** Severity Tag UI untuk status kontrak. */
export function kontrakStatusSeverity(
    status: string | null | undefined,
): 'secondary' | 'info' | 'warn' | 'success' | 'danger' {
    switch (String(status ?? '').trim()) {
        case 'active':
            return 'info';
        case 'completed':
            return 'success';
        case 'cancelled':
            return 'danger';
        default:
            return 'secondary';
    }
}

/** Severity Tag UI untuk status BAST. */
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
