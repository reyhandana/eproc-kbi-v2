import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Keputusan approver yang diterima engine. */
export const KEPUTUSAN = ['approve', 'reject', 'kembali'] as const;

/** Keputusan approver. */
export type Keputusan = (typeof KEPUTUSAN)[number];

/** Filter status tugas pada daftar: satu status, semua, atau `selesai` (semua yang sudah diputuskan). */
export type ApprovalStatusFilter = 'menunggu' | 'disetujui' | 'ditolak' | 'dikembalikan' | 'selesai' | 'semua';

/** Pesan pengguna modul approval Purchase Request. */
export const REQUEST_APPROVAL_MSG = {
    TUGAS_REQUIRED: 'Tugas persetujuan belum dipilih.',
    NOT_FOUND: 'Tugas persetujuan tidak ditemukan.',
    NOT_OWNER: 'Tugas persetujuan ini bukan milik Anda.',
    KEPUTUSAN_INVALID: 'Keputusan persetujuan tidak valid.',
    CATATAN_WAJIB: 'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan Purchase Request.',
    SUDAH_DIPUTUSKAN: 'Tugas persetujuan ini sudah diputuskan.',
    LEVEL_SEBELUMNYA: 'Persetujuan pada level sebelumnya belum selesai.',
    BUKAN_REQUEST: 'Tugas ini bukan persetujuan Purchase Request.',
    REQUEST_HILANG: 'Purchase Request untuk tugas ini tidak ditemukan.',
    NOT_AVAILABLE: 'Data approval belum tersedia. Hubungi administrator.',
} as const;

/** Keputusan valid atau 422. */
export function parseKeputusan(raw: unknown): Keputusan {
    const v = String(raw ?? '').trim().toLowerCase();
    if ((KEPUTUSAN as readonly string[]).includes(v)) {
        return v as Keputusan;
    }
    throw errValidate(REQUEST_APPROVAL_MSG.KEPUTUSAN_INVALID);
}

/** Catatan: wajib (≥ 3 karakter) untuk tolak/kembalikan; opsional untuk setuju. */
export function parseCatatan(keputusan: Keputusan, raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (keputusan !== 'approve' && text.length < 3) {
        throw errValidate(REQUEST_APPROVAL_MSG.CATATAN_WAJIB);
    }
    return text === '' ? null : text.slice(0, 1000);
}

/** Filter status daftar; tidak dikenal / kosong → `menunggu` (default: yang perlu keputusan saya). */
export function parseApprovalStatus(raw: unknown): ApprovalStatusFilter {
    const v = String(raw ?? '').trim().toLowerCase();
    if (
        v === 'menunggu' ||
        v === 'disetujui' ||
        v === 'ditolak' ||
        v === 'dikembalikan' ||
        v === 'selesai' ||
        v === 'semua'
    ) {
        return v;
    }
    return 'menunggu';
}

/** Kolom urut daftar yang diizinkan (kunci UI → kolom SQL). */
export const APPROVAL_SORT_COLUMNS = {
    judul: 'r.request_judul',
    unit: 'org.organisasi_nama',
    metode: 'm.metode_nama',
    diajukan: 'i.created_at',
    hps: 'r.request_hps',
    status: 't.approval_tugas_status',
} as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveApprovalSort(
    field: unknown,
    order: unknown,
    hasMetodeJoin: boolean,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(APPROVAL_SORT_COLUMNS, key)) {
        return null;
    }
    if (key === 'metode' && !hasMetodeJoin) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: APPROVAL_SORT_COLUMNS[key as keyof typeof APPROVAL_SORT_COLUMNS], dir };
}

/** Ubah pesan teknis engine approval menjadi pesan pengguna. */
export function mapDecideError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (msg.includes('bukan milik user')) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_OWNER);
    }
    if (msg.includes('sudah diputuskan')) {
        throw errValidate(REQUEST_APPROVAL_MSG.SUDAH_DIPUTUSKAN);
    }
    if (msg.includes('level approval sebelumnya belum selesai')) {
        throw errValidate(REQUEST_APPROVAL_MSG.LEVEL_SEBELUMNYA);
    }
    if (msg.includes('tugas approval tidak ditemukan')) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_FOUND);
    }
    throw err;
}

/** Pesan sukses menurut keputusan. */
export function decisionMessage(keputusan: Keputusan): string {
    if (keputusan === 'approve') return 'Purchase Request disetujui.';
    if (keputusan === 'reject') return 'Purchase Request ditolak.';
    return 'Purchase Request dikembalikan untuk revisi.';
}
