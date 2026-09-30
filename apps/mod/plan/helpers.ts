import type { Knex } from 'knex';
import {
    extractExtensions,
    type EprocFlags,
} from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Mode ikatan pagu plan (dibaca request). */
export type PlanBinding = 'strict' | 'loose' | 'multiple';

/** Tipe plan yang boleh disimpan di baris (bukan none). */
export type PlanTipe = 'rup' | 'rkat' | 'rkap';

/** Status header plan (legacy; UI paket memakai PlanItemStatus). */
export type PlanStatus =
    | 'draft'
    | 'menunggu_approval'
    | 'aktif'
    | 'ditolak'
    | 'arsip';

/** Status satu paket RUP di plan_item. */
export type PlanItemStatus =
    | 'draft'
    | 'menunggu_approval'
    | 'disetujui'
    | 'ditolak'
    | 'dikembalikan'
    | 'final';

/** Pesan validasi domain plan untuk pengguna. */
export const PLAN_MSG = {
    NOT_FOUND: 'Data plan tidak ditemukan.',
    NOT_AVAILABLE: 'Data plan belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    PLAN_DISABLED: 'Plan dinonaktifkan (plan_type=none).',
    TIPE_MISMATCH: 'Jenis plan tidak sesuai konfigurasi organisasi.',
    STATUS_EDIT: 'Plan hanya dapat diubah saat berstatus draf atau ditolak.',
    STATUS_ITEM: 'Item hanya dapat diubah saat plan masih draf.',
    STATUS_SUBMIT: 'Hanya plan berstatus draf yang dapat diajukan.',
    STATUS_FINAL: 'Paket plan final tidak dapat diubah.',
    STATUS_KIRIM: 'Hanya paket berstatus draf atau dikembalikan yang dapat diajukan untuk persetujuan.',
    STATUS_HAPUS: 'Paket yang sedang diproses atau sudah disetujui tidak dapat dihapus.',
    STATUS_MENUNGGU: 'Paket sedang menunggu persetujuan dan tidak dapat diubah.',
    STATUS_DITOLAK: 'Paket yang ditolak tidak dapat diubah. Buat paket baru bila masih diperlukan.',
    STATUS_DISETUJUI: 'Paket yang sudah disetujui hanya dapat dilihat dan tidak dapat diubah.',
    PAGU_LOCKED: 'Pagu tidak dapat diubah karena sudah terikat request.',
    KIRIM_INCOMPLETE: 'Lengkapi unit pengusul, jenis pengadaan, metode, dan pagu sebelum mengajukan persetujuan.',
    ITEM_EMPTY: 'Tambahkan minimal satu item pagu sebelum mengajukan plan.',
    PAGU_INVALID: 'Nilai pagu harus angka lebih besar atau sama dengan nol.',
    TAHUN_INVALID: 'Tahun plan tidak valid.',
    IMPORT_STUB: 'Impor E-RKAP belum aktif (Fase 2).',
    MATRIX_MISSING: 'Alur persetujuan plan belum diatur di master alur sistem. Hubungi administrator.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Nilai plan_binding yang diizinkan. */
export const PLAN_BINDINGS = ['strict', 'loose', 'multiple'] as const;

/** Tipe plan tersimpan di DB. */
export const PLAN_TIPES = ['rup', 'rkat', 'rkap'] as const;

/** Status yang boleh diedit header/item. */
export const PLAN_EDITABLE_STATUS: readonly PlanStatus[] = ['draft', 'ditolak'];

/** Nilai status paket yang diizinkan. */
export const PLAN_ITEM_STATUSES = [
    'draft',
    'menunggu_approval',
    'disetujui',
    'ditolak',
    'dikembalikan',
    'final',
] as const;

/** Status paket yang boleh diubah (disetujui hanya dilihat). */
export const PLAN_ITEM_EDITABLE: readonly PlanItemStatus[] = ['draft', 'dikembalikan'];

/** Status paket yang boleh diajukan (ulang) untuk persetujuan. */
export const PLAN_ITEM_SUBMITTABLE: readonly PlanItemStatus[] = ['draft', 'dikembalikan'];

/** Status paket yang boleh dihapus. */
export const PLAN_ITEM_DELETABLE: readonly PlanItemStatus[] = ['draft', 'dikembalikan', 'ditolak'];

/** Status paket yang muncul di picklist request/paket. */
export const REQUEST_PLAN_PICKLIST_STATUS: PlanItemStatus = 'disetujui';

/** level_sort unit pengusul RUP: Direktorat / Kantor Cabang (level 1 di pohon organisasi; Direksi = 0). */
export const PLAN_UNIT_LEVEL_SORT = 1;

/** Kolom urut daftar paket yang diizinkan (kunci dari UI → kolom SQL). */
export const PLAN_SORT_COLUMNS = {
    nama: 'ri.plan_item_nama',
    unit: 'ri.plan_item_unit',
    jenis: 'jp.jenis_pengadaan_nama',
    jadwal: 'ri.plan_item_tgl_mulai_pengadaan',
    pagu: 'ri.plan_item_pagu',
    status: 'ri.plan_item_status',
} as const;

/** Urutan daftar paket: kunci whitelist + arah; tidak dikenal → null (pakai urutan default). */
export function resolvePlanSort(
    field: unknown,
    order: unknown,
    hasJenisJoin: boolean,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(PLAN_SORT_COLUMNS, key)) {
        return null;
    }
    if (key === 'jenis' && !hasJenisJoin) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: PLAN_SORT_COLUMNS[key as keyof typeof PLAN_SORT_COLUMNS], dir };
}

/** Default plan_binding bila kunci absen. */
export const DEFAULT_PLAN_BINDING: PlanBinding = 'loose';

/** Gate mutate: plan_type=none → 422. */
export function assertPlanMutateAllowed(flags: EprocFlags): void {
    if (flags.plan_type === 'none') {
        throw errValidate(PLAN_MSG.PLAN_DISABLED);
    }
}

/** Pastikan tipe insert/update sama dengan flag aktif (bukan none). */
export function assertPlanTipeMatchesFlag(flags: EprocFlags, tipe: string): asserts tipe is PlanTipe {
    const t = String(tipe ?? '').trim().toLowerCase();
    if (flags.plan_type === 'none') {
        throw errValidate(PLAN_MSG.PLAN_DISABLED);
    }
    if (!(PLAN_TIPES as readonly string[]).includes(t)) {
        throw errValidate(PLAN_MSG.TIPE_MISMATCH);
    }
    if (t !== flags.plan_type) {
        throw errValidate(PLAN_MSG.TIPE_MISMATCH);
    }
}

/** Stub impor E-RKAP — selalu 422 Fase 2. */
export function assertImportStub(): never {
    throw errValidate(PLAN_MSG.IMPORT_STUB);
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

/** Ubah error approval matrix menjadi pesan user-facing plan. */
export function mapApprovalMatrixError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (
        msg.includes('matrix approval tidak ditemukan') ||
        msg.includes('level approval tidak ditemukan')
    ) {
        throw errValidate(PLAN_MSG.MATRIX_MISSING);
    }
    if (msg.startsWith('ERR_VALIDATE_422:')) {
        const detail = msg.replace(/^ERR_VALIDATE_422:\s*/i, '').trim();
        throw errValidate(detail || PLAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = PLAN_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = PLAN_MSG.REQUIRED_FIELD): string {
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
        throw errValidate(PLAN_MSG.TAHUN_INVALID);
    }
    return n;
}

/** Pagu numerik ≥ 0. */
export function requirePagu(value: unknown): number {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(PLAN_MSG.PAGU_INVALID);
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
    throw errValidate(PLAN_MSG.CHECK_FAILED);
}

/** Unique / CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/** Parse status paket; nilai tidak dikenal → 422. */
export function parseItemStatus(value: unknown): PlanItemStatus {
    const s = String(value ?? '').trim().toLowerCase();
    if ((PLAN_ITEM_STATUSES as readonly string[]).includes(s)) {
        return s as PlanItemStatus;
    }
    throw errValidate(PLAN_MSG.CHECK_FAILED);
}

/** Tolak ubah bila status tidak boleh diedit (menunggu, ditolak, disetujui, final). */
export function assertItemEditable(status: unknown): void {
    const s = parseItemStatus(status);
    if ((PLAN_ITEM_EDITABLE as readonly string[]).includes(s)) {
        return;
    }
    if (s === 'menunggu_approval') {
        throw errValidate(PLAN_MSG.STATUS_MENUNGGU);
    }
    if (s === 'ditolak') {
        throw errValidate(PLAN_MSG.STATUS_DITOLAK);
    }
    if (s === 'disetujui') {
        throw errValidate(PLAN_MSG.STATUS_DISETUJUI);
    }
    throw errValidate(PLAN_MSG.STATUS_FINAL);
}

/** Ajukan persetujuan hanya dari draft atau dikembalikan. */
export function assertItemCanSubmit(status: unknown): void {
    if (!(PLAN_ITEM_SUBMITTABLE as readonly string[]).includes(parseItemStatus(status))) {
        throw errValidate(PLAN_MSG.STATUS_KIRIM);
    }
}

/** Hapus hanya draft, dikembalikan, atau ditolak. */
export function assertItemCanDelete(status: unknown): void {
    if (!(PLAN_ITEM_DELETABLE as readonly string[]).includes(parseItemStatus(status))) {
        throw errValidate(PLAN_MSG.STATUS_HAPUS);
    }
}

/** Tolak ubah pagu bila saldo sudah beda (reserve request). */
export function assertPaguUnlocked(pagu: unknown, saldo: unknown): void {
    if (Number(pagu) !== Number(saldo)) {
        throw errValidate(PLAN_MSG.PAGU_LOCKED);
    }
}

/** Syarat ajukan persetujuan: unit pengusul + jenis + metode + pagu > 0. */
export function assertKirimComplete(row: {
    plan_item_unit?: unknown;
    jenis_pengadaan_id?: unknown;
    metode_id?: unknown;
    plan_item_pagu?: unknown;
}): void {
    requireText(row.plan_item_unit, PLAN_MSG.KIRIM_INCOMPLETE);
    requireUuid(row.jenis_pengadaan_id, PLAN_MSG.KIRIM_INCOMPLETE);
    requireUuid(row.metode_id, PLAN_MSG.KIRIM_INCOMPLETE);
    if (!(Number(row.plan_item_pagu) > 0)) {
        throw errValidate(PLAN_MSG.KIRIM_INCOMPLETE);
    }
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
        throw errValidate(PLAN_MSG.CHECK_FAILED);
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
        throw errValidate(PLAN_MSG.CHECK_FAILED);
    }
    return n;
}

/** Kode paket RUP: RUP-{tahun}-{urut 4 digit}, mis. RUP-2026-0018. */
export function formatPlanKode(tahun: number, urut: number): string {
    return `RUP-${tahun}-${String(urut).padStart(4, '0')}`;
}

/** Deskripsi satu baris audit paket untuk daftar "Aktivitas Terakhir". */
export type AktivitasInfo = { judul: string; ikon: string; nada: 'info' | 'success' | 'danger' | 'warn' };

/** Petakan aksi audit (dan status sesudahnya) menjadi judul + ikon + nada tampilan. */
export function describeAktivitas(aksi: unknown, sesudah: unknown): AktivitasInfo {
    const a = String(aksi ?? '').trim();
    const status =
        sesudah !== null && typeof sesudah === 'object'
            ? String((sesudah as Record<string, unknown>).plan_item_status ?? '')
            : '';
    if (a === 'insert') return { judul: 'Paket RUP dibuat', ikon: 'pi pi-plus', nada: 'info' };
    if (a === 'update') return { judul: 'Data RUP diperbarui', ikon: 'pi pi-pencil', nada: 'info' };
    if (a === 'submit') return { judul: 'Diajukan untuk persetujuan', ikon: 'pi pi-send', nada: 'warn' };
    if (a === 'approval_approve') {
        return status === 'disetujui'
            ? { judul: 'Status diubah menjadi Disetujui', ikon: 'pi pi-check-circle', nada: 'success' }
            : { judul: 'Langkah persetujuan disetujui', ikon: 'pi pi-check', nada: 'success' };
    }
    if (a === 'approval_reject') {
        return { judul: 'Status diubah menjadi Ditolak', ikon: 'pi pi-times-circle', nada: 'danger' };
    }
    if (a === 'approval_kembali') {
        return { judul: 'Status diubah menjadi Revisi', ikon: 'pi pi-exclamation-circle', nada: 'danger' };
    }
    return { judul: 'Aktivitas paket', ikon: 'pi pi-circle', nada: 'info' };
}
