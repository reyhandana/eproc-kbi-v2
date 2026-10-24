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
    HANDOVER_STATUS: 'Status serah terima tidak mengizinkan aksi ini.',
    HANDOVER_TIPE: 'Jenis serah terima tidak dikenali.',
    HANDOVER_JADWAL: 'Isi jadwal pemeriksaan.',
    HANDOVER_HASIL: 'Hasil pemeriksaan tidak dikenali.',
    HANDOVER_NOT_ACCEPTED: 'BAST hanya dapat diajukan setelah serah terima diterima.',
    HANDOVER_REQUIRED: 'BAST pelaksanaan memerlukan serah terima yang sudah diterima.',
    FINDING_BLOCKER: 'Selesaikan atau kecualikan temuan yang menghalangi penerimaan sebelum menerima hasil.',
    FINDING_STATUS: 'Status temuan tidak dikenali.',
    FINDING_TINGKAT: 'Tingkat temuan tidak dikenali.',
    FINDING_LOCKED: 'Temuan tidak dapat diubah karena serah terima sudah selesai.',
    FINDING_NOT_FOUND: 'Temuan pemeriksaan tidak ditemukan.',
    INSPECTION_NOT_FOUND: 'Pemeriksaan tidak ditemukan.',
    LOCKED: 'Dokumen BAST yang sudah disahkan terkunci.',
    REF_NOT_FOUND: 'Data yang dirujuk tidak ditemukan.',
    JADWAL_INVALID: 'Jadwal pemeriksaan tidak valid.',
    JATUH_TEMPO: 'Tanggal jatuh tempo temuan tidak valid.',
    QTY_INVALID: 'Jumlah tidak valid.',
} as const;

/** Status BAST: §8.4 ditambah alias keputusan langsung yang sudah dipakai data lama. */
export const BAST_STATUS = [
    'draft',
    'submitted',
    'awaiting_approval',
    'approved',
    'rejected',
    'voided',
] as const;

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
    awaiting_approval: 'Menunggu pengesahan',
    approved: 'Disetujui',
    rejected: 'Ditolak',
    voided: 'Dibatalkan',
};

/** Status permohonan serah terima (§8.4). */
export const HANDOVER_STATUS = [
    'submitted',
    'scheduled',
    'inspecting',
    'rectification_required',
    'accepted',
    'rejected',
] as const;

/** Alias status serah terima. */
export type HandoverStatus = (typeof HANDOVER_STATUS)[number];

/** Jenis permohonan serah terima. */
export const HANDOVER_TIPE = ['partial', 'milestone', 'final', 'pho', 'fho'] as const;

/** Alias jenis serah terima. */
export type HandoverTipe = (typeof HANDOVER_TIPE)[number];

/** Hasil satu kali inspeksi. */
export const INSPECTION_HASIL = ['accepted', 'rectification_required', 'rejected'] as const;

/** Alias hasil inspeksi. */
export type InspectionHasil = (typeof INSPECTION_HASIL)[number];

/** Tingkat temuan punch list. */
export const FINDING_TINGKAT = ['minor', 'major', 'blocker'] as const;

/** Alias tingkat temuan. */
export type FindingTingkat = (typeof FINDING_TINGKAT)[number];

/** Status temuan. */
export const FINDING_STATUS = ['open', 'resolved', 'waived'] as const;

/** Alias status temuan. */
export type FindingStatus = (typeof FINDING_STATUS)[number];

/** Langkah inspeksi yang dikenali service. */
export const HANDOVER_STEP = ['schedule', 'start', 'outcome'] as const;

/** Alias langkah inspeksi. */
export type HandoverStep = (typeof HANDOVER_STEP)[number];

/** Label status serah terima. */
export const HANDOVER_STATUS_LABEL: Record<HandoverStatus, string> = {
    submitted: 'Diajukan',
    scheduled: 'Dijadwalkan',
    inspecting: 'Diperiksa',
    rectification_required: 'Perlu perbaikan',
    accepted: 'Diterima',
    rejected: 'Ditolak',
};

/** Label status temuan. */
export const FINDING_STATUS_LABEL: Record<FindingStatus, string> = {
    open: 'Terbuka',
    resolved: 'Selesai',
    waived: 'Pengecualian',
};

/** Kolom dokumen yang tidak berubah setelah BAST disahkan. */
export const BAST_LOCKED_FIELDS = [
    'contract_id',
    'bast_jenis',
    'bast_lingkup',
    'bast_nomor',
    'bast_dokumen_url',
    'handover_request_id',
] as const;

/** Perpindahan status serah terima yang sah. */
const HANDOVER_TRANSITIONS: Record<HandoverStatus, readonly HandoverStatus[]> = {
    submitted: ['scheduled', 'rejected'],
    scheduled: ['inspecting', 'rejected'],
    inspecting: ['accepted', 'rectification_required', 'rejected'],
    rectification_required: ['scheduled', 'inspecting', 'rejected'],
    accepted: [],
    rejected: [],
};

/**
 * Perpindahan status BAST.
 * `submitted` = keputusan langsung; `awaiting_approval` = jalur pengesahan §8.4.
 * Disahkan dan dibatalkan tidak punya langkah keluar (dokumen terkunci).
 */
const BAST_TRANSITIONS: Record<BastStatus, readonly BastStatus[]> = {
    draft: ['submitted', 'awaiting_approval', 'voided'],
    submitted: ['approved', 'rejected', 'awaiting_approval', 'voided'],
    awaiting_approval: ['approved', 'rejected', 'voided'],
    rejected: ['draft', 'submitted', 'awaiting_approval'],
    approved: [],
    voided: [],
};

/** Kolom urut daftar serah terima. */
const HANDOVER_SORT_COLUMNS: Record<string, string> = {
    created_at: 'h.created_at',
    handover_request_status: 'h.handover_request_status',
    handover_request_jadwal: 'h.handover_request_jadwal',
    handover_request_diajukan_pada: 'h.handover_request_diajukan_pada',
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

/** Bendera kunci dari Postgres (boolean atau string driver). */
function flagLocked(terkunci: unknown): boolean {
    return terkunci === true || terkunci === 't' || terkunci === 'true' || terkunci === 1;
}

/** Dokumen final: status disahkan/dibatalkan atau bendera kunci. */
export function isBastDocumentLocked(status: string | null | undefined, terkunci?: unknown): boolean {
    if (flagLocked(terkunci)) {
        return true;
    }
    const s = String(status ?? '').trim();
    return s === 'approved' || s === 'voided';
}

/** Apakah baris ini boleh ditimpa saat ajukan. Selain itu buat BAST baru. */
export function canSubmitBast(status: string | null | undefined, terkunci?: unknown): boolean {
    if (isBastDocumentLocked(status, terkunci)) {
        return false;
    }
    const s = String(status ?? 'draft').trim();
    return s === 'draft' || s === 'rejected';
}

/** Baris lama yang sudah diputuskan tidak ditimpa — kontrak boleh punya banyak BAST. */
export function createsNewBastDocument(status: string | null | undefined, terkunci?: unknown): boolean {
    return !canSubmitBast(status, terkunci);
}

/** Keputusan boleh dari diajukan atau menunggu pengesahan. */
export function canDecideBast(status: string | null | undefined): boolean {
    const s = String(status ?? '').trim();
    return s === 'submitted' || s === 'awaiting_approval';
}

/** Perpindahan status serah terima sah. */
export function canTransitionHandover(from: string | null | undefined, to: string | null | undefined): boolean {
    const src = String(from ?? '').trim() as HandoverStatus;
    const dst = String(to ?? '').trim() as HandoverStatus;
    const allowed = HANDOVER_TRANSITIONS[src];
    if (!allowed) {
        return false;
    }
    return allowed.includes(dst);
}

/** Tolak perpindahan serah terima yang tidak ada di §8.4. */
export function assertHandoverTransition(from: string | null | undefined, to: string | null | undefined): void {
    if (!canTransitionHandover(from, to)) {
        throw errValidate(BAST_MSG.HANDOVER_STATUS);
    }
}

/** Perpindahan status BAST sah. */
export function canTransitionBast(from: string | null | undefined, to: string | null | undefined): boolean {
    const src = String(from ?? '').trim() as BastStatus;
    const dst = String(to ?? '').trim() as BastStatus;
    const allowed = BAST_TRANSITIONS[src];
    if (!allowed) {
        return false;
    }
    return allowed.includes(dst);
}

/** Tolak perpindahan BAST di luar peta status. */
export function assertBastTransition(from: string | null | undefined, to: string | null | undefined): void {
    if (!canTransitionBast(from, to)) {
        throw errValidate(BAST_MSG.STATUS_ILLEGAL);
    }
}

/** Status serah terima yang mengikuti hasil inspeksi. */
export function handoverStatusForHasil(hasil: InspectionHasil): HandoverStatus {
    if (hasil === 'accepted') {
        return 'accepted';
    }
    if (hasil === 'rectification_required') {
        return 'rectification_required';
    }
    return 'rejected';
}

/** Jumlah temuan blocker yang masih terbuka. */
export function openBlockerFindings(
    findings: readonly { tingkat?: string | null; status?: string | null }[],
): number {
    return findings.filter((row) => {
        return String(row.tingkat ?? '') === 'blocker' && String(row.status ?? 'open') === 'open';
    }).length;
}

/** Penerimaan ditolak bila masih ada blocker terbuka. */
export function canAcceptHandover(
    findings: readonly { tingkat?: string | null; status?: string | null }[],
): boolean {
    return openBlockerFindings(findings) === 0;
}

/** BAST pelaksanaan wajib merujuk serah terima yang sudah diterima. */
export function bastNeedsAcceptedHandover(jenis: string | null | undefined): boolean {
    return resolveBastJenis(jenis) === 'execution';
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
        case 'awaiting_approval':
            return 'warn';
        case 'approved':
            return 'success';
        case 'rejected':
        case 'voided':
            return 'danger';
        default:
            return 'secondary';
    }
}

/** Label status serah terima; kode asing dikembalikan apa adanya. */
export function handoverStatusLabel(status: string | null | undefined): string {
    const s = String(status ?? '').trim();
    if (!s) {
        return '';
    }
    return HANDOVER_STATUS_LABEL[s as HandoverStatus] ?? s;
}

/** Label status temuan. */
export function findingStatusLabel(status: string | null | undefined): string {
    const s = String(status ?? '').trim();
    if (!s) {
        return '';
    }
    return FINDING_STATUS_LABEL[s as FindingStatus] ?? s;
}

/** Severity Tag untuk status serah terima. */
export function handoverStatusSeverity(
    status: string | null | undefined,
): 'secondary' | 'info' | 'warn' | 'success' | 'danger' {
    switch (String(status ?? '').trim()) {
        case 'submitted':
        case 'scheduled':
            return 'info';
        case 'inspecting':
        case 'rectification_required':
            return 'warn';
        case 'accepted':
            return 'success';
        case 'rejected':
            return 'danger';
        default:
            return 'secondary';
    }
}

/** Jenis serah terima. Kosong = final. */
export function resolveHandoverTipe(raw: unknown): HandoverTipe {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '') {
        return 'final';
    }
    if ((HANDOVER_TIPE as readonly string[]).includes(s)) {
        return s as HandoverTipe;
    }
    throw errValidate(BAST_MSG.HANDOVER_TIPE);
}

/** Filter jenis serah terima; kosong = semua. */
export function resolveHandoverTipeFilter(raw: unknown): HandoverTipe | null {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '' || s === 'semua') {
        return null;
    }
    if ((HANDOVER_TIPE as readonly string[]).includes(s)) {
        return s as HandoverTipe;
    }
    throw errValidate(BAST_MSG.HANDOVER_TIPE);
}

/** Filter status serah terima; kosong atau asing = semua. */
export function resolveHandoverStatusFilter(raw: unknown): HandoverStatus | null {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '' || s === 'semua') {
        return null;
    }
    if ((HANDOVER_STATUS as readonly string[]).includes(s)) {
        return s as HandoverStatus;
    }
    return null;
}

/** Hasil inspeksi wajib. */
export function resolveInspectionHasil(raw: unknown): InspectionHasil {
    const s = String(raw ?? '').trim().toLowerCase();
    if ((INSPECTION_HASIL as readonly string[]).includes(s)) {
        return s as InspectionHasil;
    }
    throw errValidate(BAST_MSG.HANDOVER_HASIL);
}

/** Tingkat temuan. Kosong = mayor. */
export function resolveFindingTingkat(raw: unknown): FindingTingkat {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '') {
        return 'major';
    }
    if ((FINDING_TINGKAT as readonly string[]).includes(s)) {
        return s as FindingTingkat;
    }
    throw errValidate(BAST_MSG.FINDING_TINGKAT);
}

/** Status temuan. Kosong = terbuka. */
export function resolveFindingStatus(raw: unknown): FindingStatus {
    const s = String(raw ?? '').trim().toLowerCase();
    if (s === '') {
        return 'open';
    }
    if ((FINDING_STATUS as readonly string[]).includes(s)) {
        return s as FindingStatus;
    }
    throw errValidate(BAST_MSG.FINDING_STATUS);
}

/** Langkah inspeksi dari isian eksplisit atau isian yang terisi. */
export function resolveHandoverStep(params: {
    step?: unknown;
    hasil?: unknown;
    mulai?: unknown;
    jadwal?: unknown;
}): HandoverStep {
    const explicit = String(params.step ?? '').trim().toLowerCase();
    if (explicit === 'schedule' || explicit === 'jadwal') {
        return 'schedule';
    }
    if (explicit === 'start' || explicit === 'mulai') {
        return 'start';
    }
    if (explicit === 'outcome' || explicit === 'hasil') {
        return 'outcome';
    }
    if (String(params.hasil ?? '').trim() !== '') {
        return 'outcome';
    }
    if (params.mulai === true || params.mulai === 'true' || params.mulai === 1) {
        return 'start';
    }
    if (params.jadwal != null && String(params.jadwal).trim() !== '') {
        return 'schedule';
    }
    throw errValidate(BAST_MSG.REQUIRED_FIELD);
}

/** Jumlah ≥ 0; kosong menjadi null. */
export function parseNonNegativeQty(raw: unknown): number | null {
    if (raw == null || String(raw).trim() === '') {
        return null;
    }
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(BAST_MSG.QTY_INVALID);
    }
    return n;
}

/** Tanggal jatuh tempo YYYY-MM-DD; kosong menjadi null. */
export function parseFindingDue(raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (text === '') {
        return null;
    }
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
    if (!match) {
        throw errValidate(BAST_MSG.JATUH_TEMPO);
    }
    return match[1] ?? null;
}

/** Urutan daftar serah terima; kolom asing jatuh ke waktu buat. */
export function resolveHandoverSort(
    field: unknown,
    order: unknown,
): { column: string; dir: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    const column = HANDOVER_SORT_COLUMNS[key] ?? 'h.created_at';
    const dir = String(order ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, dir };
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

/** Pelanggaran kunci asing Postgres. */
export function isBastFkViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23503';
}
