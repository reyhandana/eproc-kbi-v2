import type { EprocFlags } from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Status header prinsip / anggaran. */
export type PrakondisiStatus =
    | 'draft'
    | 'koreksi'
    | 'menunggu_approval'
    | 'ditandatangani'
    | 'rejected';

/** Kapabilitas prakondisi yang bisa di-toggle tenant. */
export type PrakondisiFlagKey = 'prinsip' | 'anggaran';

/** Pesan validasi domain prakondisi untuk pengguna. */
export const PRAKONDISI_MSG = {
    NOT_FOUND: 'Data prakondisi tidak ditemukan.',
    NOT_AVAILABLE: 'Data prakondisi belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PRINSIP_DISABLED: 'Izin prinsip nonaktif untuk organisasi ini.',
    ANGGARAN_DISABLED: 'Persetujuan anggaran nonaktif untuk organisasi ini.',
    STATUS_EDIT: 'Data hanya dapat diubah saat berstatus draf atau koreksi.',
    STATUS_SUBMIT: 'Hanya data berstatus draf atau koreksi yang dapat diajukan.',
    STATUS_DOKUMEN: 'Dokumen hanya dapat diubah saat data masih dapat diedit.',
    JUDUL_REQUIRED: 'Judul wajib diisi.',
    DOKUMEN_REQUIRED: 'Jenis dan tautan dokumen wajib diisi.',
    NILAI_INVALID: 'Nilai harus angka lebih besar atau sama dengan nol.',
    MATRIX_MISSING: 'Matrix approval belum dikonfigurasi. Hubungi administrator.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Status yang boleh diedit header/dokumen. */
export const PRAKONDISI_EDITABLE_STATUS: readonly PrakondisiStatus[] = ['draft', 'koreksi'];

/** Status yang boleh diajukan. */
export const PRAKONDISI_SUBMITTABLE_STATUS: readonly PrakondisiStatus[] = ['draft', 'koreksi'];

/** Gate mutate: flag prinsip/anggaran harus on. */
export function assertFlagEnabled(flags: EprocFlags, key: PrakondisiFlagKey): void {
    if (key === 'prinsip' && !flags.prinsip_enabled) {
        throw errValidate(PRAKONDISI_MSG.PRINSIP_DISABLED);
    }
    if (key === 'anggaran' && !flags.anggaran_enabled) {
        throw errValidate(PRAKONDISI_MSG.ANGGARAN_DISABLED);
    }
}

/** Map status instance approval → status prakondisi. */
export function mapInstanceStatusToPrakondisi(instanceStatus: string): PrakondisiStatus | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') {
        return 'ditandatangani';
    }
    if (s === 'ditolak') {
        return 'rejected';
    }
    if (s === 'dikembalikan') {
        return 'koreksi';
    }
    return null;
}

/** Ubah error approval matrix menjadi pesan user-facing prakondisi. */
export function mapApprovalMatrixError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (
        msg.includes('matrix approval tidak ditemukan') ||
        msg.includes('level approval tidak ditemukan')
    ) {
        throw errValidate(PRAKONDISI_MSG.MATRIX_MISSING);
    }
    if (msg.startsWith('ERR_VALIDATE_422:')) {
        const detail = msg.replace(/^ERR_VALIDATE_422:\s*/i, '').trim();
        throw errValidate(detail || PRAKONDISI_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = PRAKONDISI_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = PRAKONDISI_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** Angka opsional (null bila kosong); validasi ≥ 0 bila ada. */
export function parseOptionalNumber(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(PRAKONDISI_MSG.NILAI_INVALID);
    }
    return n;
}

/** Unique / CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}
