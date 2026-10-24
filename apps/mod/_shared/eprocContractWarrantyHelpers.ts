import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi garansi untuk pengguna. */
export const WARRANTY_MSG = {
    NOT_AVAILABLE: 'Data garansi belum tersedia.',
    NOT_FOUND: 'Masa garansi tidak ditemukan.',
    CLAIM_NOT_FOUND: 'Klaim tidak ditemukan.',
    CONTRACT_NOT_FOUND: 'Kontrak tidak ditemukan.',
    CONTRACT_PHASE: 'Garansi hanya dapat dicatat pada kontrak yang sedang atau sudah berjalan.',
    VENDOR_UNLINKED: 'Akun penyedia belum terhubung.',
    OWN_ONLY: 'Anda hanya dapat melihat kontrak milik Anda.',
    PIC_ONLY: 'Anda hanya dapat melihat kontrak yang menjadi tanggung jawab Anda.',
    TENANT: 'Sesi organisasi tidak lengkap. Masuk ulang, lalu coba lagi.',
    EDIT_DENIED: 'Anda tidak dapat mengubah masa garansi.',
    CLAIM_DENIED: 'Anda tidak dapat mengajukan klaim.',
    RESOLVE_DENIED: 'Anda tidak dapat menindaklanjuti klaim.',
    RETENTION_DENIED: 'Anda tidak dapat melepas retensi.',
    START_REQUIRED: 'Tanggal mulai garansi wajib diisi sesuai kontrak, bukan dari berita acara.',
    DATE: 'Tanggal tidak valid.',
    RANGE: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
    TITLE: 'Judul wajib diisi.',
    TITLE_LONG: 'Judul terlalu panjang.',
    TEXT: 'Uraian wajib diisi.',
    TEXT_LONG: 'Uraian terlalu panjang.',
    NOTE_LONG: 'Catatan terlalu panjang.',
    NOTE_REQUIRED: 'Catatan tindak lanjut wajib diisi.',
    DAYS: 'Jumlah hari tanggapan tidak valid.',
    AMOUNT: 'Nilai retensi tidak valid.',
    AMOUNT_REQUIRED: 'Nilai retensi wajib diisi bila retensi ditahan.',
    STATUS: 'Status tidak dikenal.',
    CLOSED: 'Masa garansi ini sudah ditutup.',
    NOT_STARTED: 'Masa garansi belum dimulai.',
    ENDED: 'Masa garansi sudah berakhir.',
    CLAIM_STATUS: 'Status klaim tidak memungkinkan aksi ini.',
    DECISION: 'Keputusan klaim tidak dikenal.',
    RETENTION_NONE: 'Kontrak ini tidak menahan retensi.',
    RETENTION_DONE: 'Retensi sudah dilepas.',
    RETENTION_STATUS: 'Status retensi tidak memungkinkan pelepasan.',
    RETENTION_HELD: 'Retensi yang ditahan dilepas lewat aksi pelepasan.',
    RETENTION_OPEN: 'Masih ada klaim yang belum selesai.',
    ITEM: 'Item kontrak tidak ditemukan.',
    ID: 'Data yang dipilih tidak valid.',
} as const;

/** Status tersimpan masa garansi. Kedaluwarsa dihitung dari tanggal selesai. */
export const WARRANTY_STATUSES = ['active', 'closed'] as const;

/** Status tampilan, termasuk yang dihitung dari tanggal selesai. */
export const WARRANTY_DISPLAY_STATUSES = ['active', 'expired', 'closed'] as const;

/** Status klaim. */
export const CLAIM_STATUSES = ['submitted', 'in_progress', 'resolved', 'rejected'] as const;

/** Status retensi pada masa garansi. */
export const RETENTION_STATUSES = ['none', 'held', 'released'] as const;

/** Hari sebelum tanggal selesai yang memicu pengingat. */
export const NEAR_END_DAYS = 14;

/** Tanggal kalender tanpa jam. */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** UUID baris. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Kolom urutan yang diizinkan pada daftar. */
const SORT_COLUMNS: Record<string, string> = {
    judul: 'w.contract_warranty_judul',
    starts_at: 'w.starts_at',
    ends_at: 'w.ends_at',
    status: 'w.contract_warranty_status',
};

/** Jendela masa garansi yang sudah dinormalisasi. */
export type WarrantyPeriod = {
    startsAt: string;
    endsAt: string;
};

/** Masukan jendela. Tanggal berita acara boleh ikut terkirim, tetapi tidak dipakai sebagai mulai. */
export type WarrantyWindowInput = {
    startsAt: unknown;
    endsAt: unknown;
    bastFinalAt?: unknown;
};

/** Isian simpan masa garansi. */
export type WarrantyDraft = {
    id: string | null;
    contractId: string;
    itemId: string | null;
    judul: string;
    startsAt: string;
    endsAt: string;
    slaResponseDays: number;
    slaResolveDays: number;
    retentionAmount: number | null;
    retentionStatus: 'none' | 'held';
    note: string | null;
};

/** Isian ajuan klaim. */
export type ClaimDraft = {
    judul: string;
    uraian: string;
};

/** Keputusan tindak lanjut klaim. */
export type ClaimDecision = 'in_progress' | 'resolved' | 'rejected';

/** Filter status daftar, termasuk kedaluwarsa yang dihitung. */
export type WarrantyStatusFilter = 'active' | 'expired' | 'closed' | null;

/** Tanggal ISO atau galat pengguna. */
function requireDate(value: unknown, emptyMessage: string): string {
    const day = String(value ?? '').trim().slice(0, 10);
    if (!ISO_DATE_RE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) {
        throw errValidate(day ? WARRANTY_MSG.DATE : emptyMessage);
    }
    return day;
}

/** UUID wajib. */
function requireUuid(value: unknown, message: string): string {
    const text = String(value ?? '').trim();
    if (!UUID_RE.test(text)) throw errValidate(message);
    return text;
}

/** UUID opsional. */
function optionalUuid(value: unknown, message: string): string | null {
    if (value == null || String(value).trim() === '') return null;
    return requireUuid(value, message);
}

/** Teks wajib dengan batas panjang. */
function requireText(value: unknown, emptyMessage: string, max: number, tooLong: string): string {
    const text = String(value ?? '').trim();
    if (!text) throw errValidate(emptyMessage);
    if (text.length > max) throw errValidate(tooLong);
    return text;
}

/** Teks opsional dengan batas panjang. */
function optionalText(value: unknown, max: number, tooLong: string): string | null {
    const text = String(value ?? '').trim();
    if (!text) return null;
    if (text.length > max) throw errValidate(tooLong);
    return text;
}

/** Hari SLA; kosong memakai bawaan. */
function optionalDays(value: unknown, fallback: number, max: number): number {
    if (value == null || String(value).trim() === '') return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) throw errValidate(WARRANTY_MSG.DAYS);
    return parsed;
}

/** Nominal retensi opsional. */
function optionalMoney(value: unknown): number | null {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed >= 1e16) throw errValidate(WARRANTY_MSG.AMOUNT);
    return Math.round(parsed * 100) / 100;
}

/**
 * Jendela garansi dari tanggal mulai dan selesai yang dikirim.
 * `bastFinalAt` tidak pernah menjadi tanggal mulai, termasuk bila tanggal mulai kosong.
 */
export function resolveWarrantyWindow(input: WarrantyWindowInput): WarrantyPeriod {
    // Tanggal berita acara boleh ikut terkirim, tetapi tidak pernah menjadi tanggal mulai.
    void input.bastFinalAt;
    if (input.startsAt == null || String(input.startsAt).trim() === '') {
        throw errValidate(WARRANTY_MSG.START_REQUIRED);
    }
    const startsAt = requireDate(input.startsAt, WARRANTY_MSG.START_REQUIRED);
    const endsAt = requireDate(input.endsAt, WARRANTY_MSG.DATE);
    if (endsAt < startsAt) throw errValidate(WARRANTY_MSG.RANGE);
    return { startsAt, endsAt };
}

/** Tambah hari kalender pada tanggal ISO (UTC). */
export function addCalendarDays(iso: string, days: number): string {
    const date = new Date(`${iso}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

/** Tenggat tanggapan dan penyelesaian dihitung dari tanggal ajuan, bukan dari tanggal BAST. */
export function claimSlaDue(submittedOn: string, responseDays: number, resolveDays: number): { responseDue: string; resolveDue: string } {
    return {
        responseDue: addCalendarDays(submittedOn, responseDays),
        resolveDue: addCalendarDays(submittedOn, resolveDays),
    };
}

/** Pengingat bila tanggal selesai masih di depan dan masuk jendela hari. */
export function isNearWarrantyEnd(endsAt: string, today: string, windowDays = NEAR_END_DAYS): boolean {
    if (!ISO_DATE_RE.test(endsAt) || !ISO_DATE_RE.test(today)) return false;
    const end = Date.parse(`${endsAt}T00:00:00Z`);
    const now = Date.parse(`${today}T00:00:00Z`);
    const diff = Math.round((end - now) / 86_400_000);
    return diff >= 0 && diff <= windowDays;
}

/** Stempel pengingat dipertahankan hanya bila tanggal selesai tidak berubah. */
export function keepNearEndNotice(previousEnds: string | null, nextEnds: string, notified: boolean): boolean {
    if (!notified || !previousEnds) return false;
    return previousEnds === nextEnds;
}

/** Status yang dilihat pengguna. Lewat tanggal selesai menjadi berakhir meski baris masih aktif. */
export function displayWarrantyStatus(stored: string, endsAt: string, today: string): 'active' | 'expired' | 'closed' {
    if (stored === 'closed') return 'closed';
    if (ISO_DATE_RE.test(endsAt) && ISO_DATE_RE.test(today) && endsAt < today) return 'expired';
    return 'active';
}

/** Klaim hanya di dalam jendela tanggal mulai–selesai yang tersimpan. */
export function assertClaimInsidePeriod(today: string, startsAt: string, endsAt: string, storedStatus: string): void {
    if (storedStatus === 'closed') throw errValidate(WARRANTY_MSG.CLOSED);
    if (today < startsAt) throw errValidate(WARRANTY_MSG.NOT_STARTED);
    if (today > endsAt) throw errValidate(WARRANTY_MSG.ENDED);
}

/** Transisi klaim yang diizinkan. */
export function nextClaimStatus(current: string, decision: ClaimDecision): ClaimDecision {
    const allowed: Record<string, readonly ClaimDecision[]> = {
        submitted: ['in_progress', 'resolved', 'rejected'],
        in_progress: ['resolved', 'rejected'],
    };
    const next = allowed[current];
    if (!next || !next.includes(decision)) throw errValidate(WARRANTY_MSG.CLAIM_STATUS);
    return decision;
}

/** Pelepasan hanya dari retensi ditahan dan tanpa klaim terbuka. */
export function assertRetentionReleasable(retentionStatus: string, openClaims: number): void {
    if (retentionStatus === 'none') throw errValidate(WARRANTY_MSG.RETENTION_NONE);
    if (retentionStatus === 'released') throw errValidate(WARRANTY_MSG.RETENTION_DONE);
    if (retentionStatus !== 'held') throw errValidate(WARRANTY_MSG.RETENTION_STATUS);
    if (openClaims > 0) throw errValidate(WARRANTY_MSG.RETENTION_OPEN);
}

/** Perubahan retensi dari formulir. Baris yang sudah dilepas tidak dikembalikan. */
export function nextRetentionOnUpsert(current: string | null, requested: 'none' | 'held'): 'none' | 'held' | 'released' {
    if (current === 'released') return 'released';
    if (current === 'held' && requested === 'none') throw errValidate(WARRANTY_MSG.RETENTION_HELD);
    return requested;
}

/** Filter status daftar. Kosong berarti semua. */
export function resolveWarrantyStatusFilter(value: unknown): WarrantyStatusFilter {
    const text = String(value ?? '').trim().toLowerCase();
    if (!text || text === 'semua') return null;
    if (text === 'active' || text === 'expired' || text === 'closed') return text;
    throw errValidate(WARRANTY_MSG.STATUS);
}

/** Urutan aman. Kolom asing kembali ke tanggal selesai naik. */
export function resolveWarrantySort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } {
    const column = SORT_COLUMNS[String(field ?? '').trim()] ?? 'w.ends_at';
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column, dir };
}

/** Normalisasi simpan masa garansi. Tanggal BAST pada payload diabaikan. */
export function parseWarrantyUpsert(params: Record<string, unknown>): WarrantyDraft {
    const period = resolveWarrantyWindow({
        startsAt: params.starts_at,
        endsAt: params.ends_at,
        bastFinalAt: params.bast_final_at ?? params.bast_tanggal_final ?? params.bast_approved_at,
    });
    const retentionStatus = String(params.retention_status ?? 'none').trim().toLowerCase();
    if (retentionStatus !== 'none' && retentionStatus !== 'held') throw errValidate(WARRANTY_MSG.RETENTION_STATUS);
    const retentionAmount = optionalMoney(params.retention_amount);
    if (retentionStatus === 'held' && !(retentionAmount != null && retentionAmount > 0)) {
        throw errValidate(WARRANTY_MSG.AMOUNT_REQUIRED);
    }
    return {
        id: optionalUuid(params.contract_warranty_id, WARRANTY_MSG.ID),
        contractId: requireUuid(params.contract_id, WARRANTY_MSG.CONTRACT_NOT_FOUND),
        itemId: optionalUuid(params.contract_item_id, WARRANTY_MSG.ITEM),
        judul: requireText(params.judul ?? params.contract_warranty_judul, WARRANTY_MSG.TITLE, 255, WARRANTY_MSG.TITLE_LONG),
        startsAt: period.startsAt,
        endsAt: period.endsAt,
        slaResponseDays: optionalDays(params.sla_response_days, 3, 90),
        slaResolveDays: optionalDays(params.sla_resolve_days, 14, 365),
        retentionAmount,
        retentionStatus,
        note: optionalText(params.retention_note, 2000, WARRANTY_MSG.NOTE_LONG),
    };
}

/** Normalisasi ajuan klaim. */
export function parseClaimSubmit(params: Record<string, unknown>): ClaimDraft {
    return {
        judul: requireText(params.judul ?? params.warranty_claim_judul, WARRANTY_MSG.TITLE, 255, WARRANTY_MSG.TITLE_LONG),
        uraian: requireText(params.uraian ?? params.warranty_claim_uraian, WARRANTY_MSG.TEXT, 4000, WARRANTY_MSG.TEXT_LONG),
    };
}

/** Normalisasi tindak lanjut klaim. */
export function parseClaimResolve(params: Record<string, unknown>): { decision: ClaimDecision; catatan: string | null } {
    const decision = String(params.decision ?? params.warranty_claim_status ?? '').trim().toLowerCase();
    if (decision !== 'in_progress' && decision !== 'resolved' && decision !== 'rejected') {
        throw errValidate(WARRANTY_MSG.DECISION);
    }
    const catatan = optionalText(params.catatan ?? params.resolution_note, 2000, WARRANTY_MSG.NOTE_LONG);
    if (decision !== 'in_progress' && !catatan) throw errValidate(WARRANTY_MSG.NOTE_REQUIRED);
    return { decision, catatan };
}
