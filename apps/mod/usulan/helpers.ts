import type { Knex } from 'knex';
import {
    extractExtensions,
    type EprocFlags,
} from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Mode ikatan pagu (dibaca dari ekstensi tenant_config). */
export type PlanBinding = 'strict' | 'loose' | 'multiple';

/** Status header usulan. */
export type UsulanStatus =
    | 'draft'
    | 'dikirim'
    | 'pending'
    | 'disetujui'
    | 'ditolak'
    | 'dikembalikan';

/** Hasil validasi pagu sebelum submit. */
export type PaguCheckResult = {
    /** Lolos (strict) atau diizinkan (loose). */
    ok: boolean;
    /** Blokir keras (422). */
    block: boolean;
    /** Peringatan non-blokir (loose). */
    warning?: string;
    /** Apakah saldo harus direservasi pada submit. */
    shouldReserve: boolean;
};

/** Pesan validasi domain usulan untuk pengguna. */
export const USULAN_MSG = {
    NOT_FOUND: 'Data usulan tidak ditemukan.',
    NOT_AVAILABLE: 'Data usulan belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    EMBEDDED_INACTIVE: 'Bentuk surat tertanam belum aktif.',
    STATUS_EDIT: 'Usulan hanya dapat diubah saat berstatus draf atau dikembalikan.',
    STATUS_SUBMIT: 'Hanya usulan berstatus draf atau dikembalikan yang dapat diajukan.',
    STATUS_MUTATE_CHILD: 'Lampiran, tim, atau undangan vendor hanya dapat diubah saat usulan masih dapat diedit.',
    JUSTIFIKASI_REQUIRED: 'Justifikasi penunjukan wajib diisi untuk metode penunjukan langsung.',
    METODE_REQUIRED: 'Metode pengadaan wajib dipilih.',
    HPS_REQUIRED: 'Nilai HPS wajib diisi.',
    HPS_INVALID: 'Nilai HPS harus angka lebih besar atau sama dengan nol.',
    JUDUL_REQUIRED: 'Judul usulan wajib diisi.',
    RENCANA_ITEM_REQUIRED: 'Item rencana wajib dipilih untuk mode ikatan ketat.',
    RENCANA_ITEM_NOT_FOUND: 'Item rencana tidak ditemukan.',
    PAGU_EXCEEDED: 'Nilai HPS melebihi sisa pagu item rencana.',
    MULTIPLE_MVP: 'Ikatan multi-item belum didukung penuh; pilih satu item rencana.',
    VENDOR_INACTIVE: 'Hanya penyedia berstatus aktif yang dapat diundang.',
    VENDOR_NOT_FOUND: 'Data penyedia tidak ditemukan.',
    DOKUMEN_REQUIRED: 'Jenis dan tautan lampiran wajib diisi.',
    TIM_REQUIRED: 'Daftar anggota tim tidak valid.',
    MATRIX_MISSING: 'Matrix approval usulan belum dikonfigurasi. Hubungi administrator.',
    PRINSIP_REQUIRED: 'Izin prinsip wajib dipilih untuk organisasi ini.',
    ANGGARAN_REQUIRED: 'Persetujuan anggaran wajib dipilih untuk organisasi ini.',
    PRINSIP_NOT_SIGNED: 'Izin prinsip belum ditandatangani atau tidak ditemukan.',
    ANGGARAN_NOT_SIGNED: 'Persetujuan anggaran belum ditandatangani atau tidak ditemukan.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Nilai plan_binding yang diizinkan. */
export const PLAN_BINDINGS = ['strict', 'loose', 'multiple'] as const;

/** Status yang boleh diedit header/detail/anak. */
export const USULAN_EDITABLE_STATUS: readonly UsulanStatus[] = ['draft', 'dikembalikan'];

/** Status yang boleh diajukan ulang/submit. */
export const USULAN_SUBMITTABLE_STATUS: readonly UsulanStatus[] = ['draft', 'dikembalikan'];

/** Default plan_binding bila kunci absen. */
export const DEFAULT_PLAN_BINDING: PlanBinding = 'loose';

/** Gate MVP: hanya standalone_form; embedded → 422. */
export function assertStandaloneRequestForm(flags: EprocFlags): void {
    if (flags.request_form === 'embedded_in_letter') {
        throw errValidate(USULAN_MSG.EMBEDDED_INACTIVE);
    }
    if (flags.request_form !== 'standalone_form') {
        throw errValidate(USULAN_MSG.EMBEDDED_INACTIVE);
    }
}

/** Wajibkan FK prinsip/anggaran bila flag tenant aktif. */
export function assertPrakondisiRefs(
    flags: EprocFlags,
    prinsipId: string | null,
    anggaranId: string | null,
): void {
    if (flags.prinsip_enabled && !prinsipId) {
        throw errValidate(USULAN_MSG.PRINSIP_REQUIRED);
    }
    if (flags.anggaran_enabled && !anggaranId) {
        throw errValidate(USULAN_MSG.ANGGARAN_REQUIRED);
    }
}

/** Pastikan baris prinsip/anggaran ada dan berstatus ditandatangani bila wajib/terisi. */
export async function verifyPrakondisiSigned(
    knex: Knex,
    tenantId: string,
    flags: EprocFlags,
    prinsipId: string | null,
    anggaranId: string | null,
): Promise<void> {
    const needPrinsip = flags.prinsip_enabled || Boolean(prinsipId);
    const needAnggaran = flags.anggaran_enabled || Boolean(anggaranId);

    if (needPrinsip) {
        if (!prinsipId) {
            throw errValidate(USULAN_MSG.PRINSIP_REQUIRED);
        }
        if (await knex.schema.hasTable('prinsip')) {
            const row = await knex('prinsip')
                .where({ prinsip_id: prinsipId, tenant_id: tenantId })
                .first();
            if (!row || String((row as { prinsip_status?: string }).prinsip_status) !== 'ditandatangani') {
                throw errValidate(USULAN_MSG.PRINSIP_NOT_SIGNED);
            }
        }
    }

    if (needAnggaran) {
        if (!anggaranId) {
            throw errValidate(USULAN_MSG.ANGGARAN_REQUIRED);
        }
        if (await knex.schema.hasTable('anggaran')) {
            const row = await knex('anggaran')
                .where({ anggaran_id: anggaranId, tenant_id: tenantId })
                .first();
            if (!row || String((row as { anggaran_status?: string }).anggaran_status) !== 'ditandatangani') {
                throw errValidate(USULAN_MSG.ANGGARAN_NOT_SIGNED);
            }
        }
    }
}

/** Pastikan status boleh diedit. */
export function assertEditableStatus(
    status: unknown,
    message: string = USULAN_MSG.STATUS_EDIT,
): void {
    const s = String(status ?? '') as UsulanStatus;
    if (!(USULAN_EDITABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(message);
    }
}

/** Heuristik metode penunjukan dari kode metode. */
export function isMetodePenunjukan(metodeKode: unknown): boolean {
    const kode = String(metodeKode ?? '').trim().toLowerCase();
    if (kode === '') {
        return false;
    }
    return kode.includes('penunjukan');
}

/** Justifikasi wajib bila metode penunjukan. */
export function assertJustifikasiIfPenunjukan(metodeKode: unknown, justifikasi: unknown): void {
    if (!isMetodePenunjukan(metodeKode)) {
        return;
    }
    const text = String(justifikasi ?? '').trim();
    if (text === '') {
        throw errValidate(USULAN_MSG.JUSTIFIKASI_REQUIRED);
    }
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

/** Ambang HPS untuk sisip anggota kepatuhan otomatis; null = off. */
export function parseTimOtomatisAmbang(raw: unknown): number | null {
    let obj: unknown = raw;
    if (typeof raw === 'string') {
        try {
            obj = JSON.parse(raw) as unknown;
        } catch {
            return null;
        }
    }
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
        return null;
    }
    const value = (obj as Record<string, unknown>).usulan_hps_tim_otomatis;
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        return null;
    }
    return n;
}

/** Muat ambang tim otomatis dari tenant_config. */
export async function loadTimOtomatisAmbang(knex: Knex, tenantId: string): Promise<number | null> {
    const id = String(tenantId ?? '').trim();
    if (id === '') {
        return null;
    }
    try {
        const row = await knex('tenant_config').where({ tenant_id: id }).first();
        if (!row) {
            return null;
        }
        const ext = extractExtensions((row as { tenant_config_json?: unknown }).tenant_config_json);
        return parseTimOtomatisAmbang(ext);
    } catch {
        return null;
    }
}

/**
 * Validasi ikatan pagu saat submit.
 * - plan_type=none → skip
 * - strict: wajib item + HPS ≤ saldo; reserve
 * - loose: izinkan tanpa item / HPS > saldo (peringatan); reserve hanya bila item + HPS ≤ saldo
 * - multiple (MVP): sama strict terhadap satu item (atau pesan multi belum penuh bila payload multi)
 */
export function validatePaguBinding(opts: {
    planType: string;
    planBinding: PlanBinding;
    hps: number;
    rencanaItemId: string | null;
    saldo: number | null;
    /** Payload multi-item (MVP: tolak bila >1). */
    multipleItemIds?: string[];
}): PaguCheckResult {
    const planType = String(opts.planType ?? '').trim().toLowerCase();
    if (planType === 'none' || planType === '') {
        return { ok: true, block: false, shouldReserve: false };
    }

    const binding = opts.planBinding;
    const multi = (opts.multipleItemIds ?? []).map((x) => String(x ?? '').trim()).filter(Boolean);
    if (binding === 'multiple' && multi.length > 1) {
        return {
            ok: false,
            block: true,
            shouldReserve: false,
            warning: USULAN_MSG.MULTIPLE_MVP,
        };
    }

    // MVP multiple: perlakukan seperti strict terhadap satu item
    const effective: PlanBinding = binding === 'multiple' ? 'strict' : binding;
    const itemId = opts.rencanaItemId ? String(opts.rencanaItemId).trim() : '';
    const saldo = opts.saldo === null || opts.saldo === undefined ? null : Number(opts.saldo);
    const hps = Number(opts.hps);

    if (effective === 'strict') {
        if (itemId === '') {
            return { ok: false, block: true, shouldReserve: false, warning: USULAN_MSG.RENCANA_ITEM_REQUIRED };
        }
        if (saldo === null || !Number.isFinite(saldo)) {
            return { ok: false, block: true, shouldReserve: false, warning: USULAN_MSG.RENCANA_ITEM_NOT_FOUND };
        }
        if (hps > saldo) {
            return { ok: false, block: true, shouldReserve: false, warning: USULAN_MSG.PAGU_EXCEEDED };
        }
        return { ok: true, block: false, shouldReserve: true };
    }

    // loose
    if (itemId === '') {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: 'Item rencana belum dipilih (mode longgar).',
        };
    }
    if (saldo === null || !Number.isFinite(saldo)) {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: 'Item rencana tidak ditemukan; pengajuan dilanjutkan tanpa reservasi pagu.',
        };
    }
    if (hps > saldo) {
        return {
            ok: true,
            block: false,
            shouldReserve: false,
            warning: USULAN_MSG.PAGU_EXCEEDED,
        };
    }
    return { ok: true, block: false, shouldReserve: true };
}

/** Hitung saldo setelah reservasi HPS. */
export function computeSaldoAfterReserve(saldo: number, hps: number): number {
    return Number(saldo) - Number(hps);
}

/** Hitung saldo setelah melepas reservasi. */
export function computeSaldoAfterRelease(saldo: number, hps: number): number {
    return Number(saldo) + Number(hps);
}

/** Map status instance approval → status usulan. */
export function mapInstanceStatusToUsulan(instanceStatus: string): UsulanStatus | null {
    const s = String(instanceStatus ?? '').trim().toLowerCase();
    if (s === 'disetujui') {
        return 'disetujui';
    }
    if (s === 'ditolak') {
        return 'ditolak';
    }
    if (s === 'dikembalikan') {
        return 'dikembalikan';
    }
    return null;
}

/** Ubah error approval matrix menjadi pesan user-facing usulan. */
export function mapApprovalMatrixError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (
        msg.includes('matrix approval tidak ditemukan') ||
        msg.includes('level approval tidak ditemukan')
    ) {
        throw errValidate(USULAN_MSG.MATRIX_MISSING);
    }
    if (msg.startsWith('ERR_VALIDATE_422:')) {
        const detail = msg.replace(/^ERR_VALIDATE_422:\s*/i, '').trim();
        throw errValidate(detail || USULAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = USULAN_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = USULAN_MSG.REQUIRED_FIELD): string {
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

/** HPS numerik ≥ 0 wajib. */
export function requireHps(value: unknown): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(USULAN_MSG.HPS_REQUIRED);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(USULAN_MSG.HPS_INVALID);
    }
    return n;
}

/** HPS opsional (null bila kosong). */
export function parseOptionalHps(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(USULAN_MSG.HPS_INVALID);
    }
    return n;
}

/** Unique / CHECK Postgres. */
export function isPgCheckViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23514';
}

/** Unique violation Postgres. */
export function isPgUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}
