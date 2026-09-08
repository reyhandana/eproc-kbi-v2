import type { Knex } from 'knex';
import {
    extractExtensions,
    type EprocFlags,
} from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Mode ikatan pagu rencana (dibaca usulan). */
export type PlanBinding = 'strict' | 'loose' | 'multiple';

/** Tipe rencana yang boleh disimpan di baris (bukan none). */
export type RencanaTipe = 'rup' | 'rkat' | 'rkap';

/** Status header rencana (legacy; UI paket memakai RencanaItemStatus). */
export type RencanaStatus =
    | 'draft'
    | 'menunggu_approval'
    | 'aktif'
    | 'ditolak'
    | 'arsip';

/** Status satu paket RUP di rencana_item. */
export type RencanaItemStatus = 'draft' | 'dikirim' | 'final';

/** Pesan validasi domain rencana untuk pengguna. */
export const RENCANA_MSG = {
    NOT_FOUND: 'Data rencana tidak ditemukan.',
    NOT_AVAILABLE: 'Data rencana belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PLAN_DISABLED: 'Rencana dinonaktifkan (plan_type=none).',
    TIPE_MISMATCH: 'Jenis rencana tidak sesuai konfigurasi organisasi.',
    STATUS_EDIT: 'Rencana hanya dapat diubah saat berstatus draf atau ditolak.',
    STATUS_ITEM: 'Item hanya dapat diubah saat rencana masih draf.',
    STATUS_SUBMIT: 'Hanya rencana berstatus draf yang dapat diajukan.',
    STATUS_FINAL: 'Paket rencana final tidak dapat diubah.',
    STATUS_KIRIM: 'Hanya paket berstatus draf yang dapat dikirim.',
    STATUS_HAPUS: 'Hanya paket berstatus draf yang dapat dihapus.',
    PAGU_LOCKED: 'Pagu tidak dapat diubah karena sudah terikat usulan.',
    KIRIM_INCOMPLETE: 'Lengkapi unit pengusul, jenis pengadaan, dan metode sebelum mengirim.',
    ITEM_EMPTY: 'Tambahkan minimal satu item pagu sebelum mengajukan rencana.',
    PAGU_INVALID: 'Nilai pagu harus angka lebih besar atau sama dengan nol.',
    TAHUN_INVALID: 'Tahun rencana tidak valid.',
    IMPORT_STUB: 'Impor E-RKAP belum aktif (Fase 2).',
    MATRIX_MISSING: 'Matrix approval rencana belum dikonfigurasi. Hubungi administrator.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Nilai plan_binding yang diizinkan. */
export const PLAN_BINDINGS = ['strict', 'loose', 'multiple'] as const;

/** Tipe rencana tersimpan di DB. */
export const RENCANA_TIPES = ['rup', 'rkat', 'rkap'] as const;

/** Status yang boleh diedit header/item. */
export const RENCANA_EDITABLE_STATUS: readonly RencanaStatus[] = ['draft', 'ditolak'];

/** Nilai status paket yang diizinkan. */
export const RENCANA_ITEM_STATUSES = ['draft', 'dikirim', 'final'] as const;

/** Status paket yang boleh diubah (bukan final). */
export const RENCANA_ITEM_EDITABLE: readonly RencanaItemStatus[] = ['draft', 'dikirim'];

/** Status paket yang muncul di picklist usulan. */
export const USULAN_RENCANA_PICKLIST_STATUS: RencanaItemStatus = 'dikirim';

/** Default plan_binding bila kunci absen. */
export const DEFAULT_PLAN_BINDING: PlanBinding = 'loose';

/** Gate mutate: plan_type=none → 422. */
export function assertPlanMutateAllowed(flags: EprocFlags): void {
    if (flags.plan_type === 'none') {
        throw errValidate(RENCANA_MSG.PLAN_DISABLED);
    }
}

/** Pastikan tipe insert/update sama dengan flag aktif (bukan none). */
export function assertRencanaTipeMatchesFlag(flags: EprocFlags, tipe: string): asserts tipe is RencanaTipe {
    const t = String(tipe ?? '').trim().toLowerCase();
    if (flags.plan_type === 'none') {
        throw errValidate(RENCANA_MSG.PLAN_DISABLED);
    }
    if (!(RENCANA_TIPES as readonly string[]).includes(t)) {
        throw errValidate(RENCANA_MSG.TIPE_MISMATCH);
    }
    if (t !== flags.plan_type) {
        throw errValidate(RENCANA_MSG.TIPE_MISMATCH);
    }
}

/** Stub impor E-RKAP — selalu 422 Fase 2. */
export function assertImportStub(): never {
    throw errValidate(RENCANA_MSG.IMPORT_STUB);
}

/** Parse plan_binding dari object ekstensi / JSON mentah. */
export function parsePlanBinding(raw: unknown): PlanBinding {
    let obj: unknown = raw;
    if (typeof raw === 'string') {
        try {
            obj = JSON.parse(raw) as unknown;
        } catch {
            return DEFAULT_PLAN_BINDING;
        }
    }
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
        return DEFAULT_PLAN_BINDING;
    }
    const value = (obj as Record<string, unknown>).plan_binding;
    if (typeof value === 'string' && (PLAN_BINDINGS as readonly string[]).includes(value)) {
        return value as PlanBinding;
    }
    return DEFAULT_PLAN_BINDING;
}

/** Muat plan_binding dari tenant_config (ekstensi); default loose. */
export async function loadPlanBinding(knex: Knex, tenantId: string): Promise<PlanBinding> {
    const id = String(tenantId ?? '').trim();
    if (id === '') {
        return DEFAULT_PLAN_BINDING;
    }
    try {
        const row = await knex('tenant_config').where({ tenant_id: id }).first();
        if (!row) {
            return DEFAULT_PLAN_BINDING;
        }
        const ext = extractExtensions((row as { tenant_config_json?: unknown }).tenant_config_json);
        return parsePlanBinding({ ...ext, plan_binding: ext.plan_binding });
    } catch {
        return DEFAULT_PLAN_BINDING;
    }
}

/** Ubah error approval matrix menjadi pesan user-facing rencana. */
export function mapApprovalMatrixError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (
        msg.includes('matrix approval tidak ditemukan') ||
        msg.includes('level approval tidak ditemukan')
    ) {
        throw errValidate(RENCANA_MSG.MATRIX_MISSING);
    }
    if (msg.startsWith('ERR_VALIDATE_422:')) {
        const detail = msg.replace(/^ERR_VALIDATE_422:\s*/i, '').trim();
        throw errValidate(detail || RENCANA_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = RENCANA_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = RENCANA_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}

/** Tahun anggaran (1900–2100). */
export function requireTahun(value: unknown): number {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1900 || n > 2100) {
        throw errValidate(RENCANA_MSG.TAHUN_INVALID);
    }
    return n;
}

/** Pagu numerik ≥ 0. */
export function requirePagu(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(RENCANA_MSG.PAGU_INVALID);
    }
    return n;
}

/** Kategori item opsional. */
export function parseOptionalKategori(value: unknown): 'capex' | 'opex' | null {
    const text = String(value ?? '').trim().toLowerCase();
    if (text === '') {
        return null;
    }
    if (text === 'capex' || text === 'opex') {
        return text;
    }
    throw errValidate(RENCANA_MSG.CHECK_FAILED);
}

/** Map status instance approval → status rencana. */
export function mapInstanceStatusToRencana(instanceStatus: string): RencanaStatus | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') {
        return 'aktif';
    }
    if (s === 'ditolak') {
        return 'ditolak';
    }
    if (s === 'dikembalikan') {
        return 'draft';
    }
    return null;
}

/** Unique / CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/** Parse status paket; nilai tidak dikenal → 422. */
export function parseItemStatus(value: unknown): RencanaItemStatus {
    const s = String(value ?? '').trim().toLowerCase();
    if ((RENCANA_ITEM_STATUSES as readonly string[]).includes(s)) {
        return s as RencanaItemStatus;
    }
    throw errValidate(RENCANA_MSG.CHECK_FAILED);
}

/** Tolak mutasi pada paket final. */
export function assertItemEditable(status: unknown): void {
    if (parseItemStatus(status) === 'final') {
        throw errValidate(RENCANA_MSG.STATUS_FINAL);
    }
}

/** Kirim hanya dari draft. */
export function assertItemCanSubmit(status: unknown): void {
    if (parseItemStatus(status) !== 'draft') {
        throw errValidate(RENCANA_MSG.STATUS_KIRIM);
    }
}

/** Hapus hanya draft. */
export function assertItemCanDelete(status: unknown): void {
    if (parseItemStatus(status) !== 'draft') {
        throw errValidate(RENCANA_MSG.STATUS_HAPUS);
    }
}

/** Tolak ubah pagu bila saldo sudah beda (reserve usulan). */
export function assertPaguUnlocked(pagu: unknown, saldo: unknown): void {
    if (Number(pagu) !== Number(saldo)) {
        throw errValidate(RENCANA_MSG.PAGU_LOCKED);
    }
}

/** Syarat kirim: unit pengusul + jenis + metode. */
export function assertKirimComplete(row: {
    rencana_item_unit?: unknown;
    jenis_pengadaan_id?: unknown;
    metode_id?: unknown;
}): void {
    requireText(row.rencana_item_unit, RENCANA_MSG.KIRIM_INCOMPLETE);
    requireUuid(row.jenis_pengadaan_id, RENCANA_MSG.KIRIM_INCOMPLETE);
    requireUuid(row.metode_id, RENCANA_MSG.KIRIM_INCOMPLETE);
}

/** Teks opsional; kosong → null. */
export function parseOptionalText(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return text === '' ? null : text;
}

/** UUID opsional; kosong → null. */
export function parseOptionalUuid(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (text === '') {
        return null;
    }
    return requireUuid(text);
}

/** Tanggal opsional YYYY-MM-DD. */
export function parseOptionalDate(value: unknown): string | null {
    if (value == null || value === '') {
        return null;
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString().slice(0, 10);
    }
    const text = String(value).trim();
    const m = text.match(/^(\d{4}-\d{2}-\d{2})/);
    if (!m) {
        throw errValidate(RENCANA_MSG.CHECK_FAILED);
    }
    return m[1];
}

/** Volume opsional ≥ 0. */
export function parseOptionalVolume(value: unknown): number | null {
    if (value == null || value === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(RENCANA_MSG.CHECK_FAILED);
    }
    return n;
}
