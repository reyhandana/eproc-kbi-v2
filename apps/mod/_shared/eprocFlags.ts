import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';

/** Feature flag konfigurasi tenant eProcurement. */
export type EprocFlags = {
    plan_type: 'none' | 'rup' | 'rkat' | 'rkap';
    request_form: 'standalone_form' | 'embedded_in_letter';
    verification_model: 'drt_simple' | 'compliance_review' | 'staged_onboarding';
    contract_closure_pattern: 'legal_handoff' | 'po_spk_agreement_bast' | 'simple_spk';
    require_ba_approval: boolean;
    prinsip_enabled: boolean;
    anggaran_enabled: boolean;
    inventory_enabled: boolean;
    customer_enabled: boolean;
    tte_enabled: boolean;
    blast_vendor_enabled: boolean;
    /** Modul cluster e-katalog (marketplace / RFQ / kontrak katalog). */
    katalog_enabled: boolean;
    /** Ambang persen kelengkapan terverifikasi untuk aktivasi pertama penyedia. */
    vendor_activation_min_percent: number;
};

/** Enum plan_type yang diizinkan. */
export const PLAN_TYPES = ['none', 'rup', 'rkat', 'rkap'] as const;
/** Enum request_form yang diizinkan. */
export const REQUEST_FORMS = ['standalone_form', 'embedded_in_letter'] as const;
/** Enum verification_model yang diizinkan. */
export const VERIFICATION_MODELS = ['drt_simple', 'compliance_review', 'staged_onboarding'] as const;
/** Enum contract_closure_pattern yang diizinkan. */
export const CONTRACT_CLOSURE_PATTERNS = [
    'legal_handoff',
    'po_spk_agreement_bast',
    'simple_spk',
] as const;

/** Nama field inti EprocFlags (bukan ekstensi). */
export const EPROC_FLAG_KEYS = [
    'plan_type',
    'request_form',
    'verification_model',
    'contract_closure_pattern',
    'require_ba_approval',
    'prinsip_enabled',
    'anggaran_enabled',
    'inventory_enabled',
    'customer_enabled',
    'tte_enabled',
    'blast_vendor_enabled',
    'katalog_enabled',
    'vendor_activation_min_percent',
] as const;

/** Nilai default feature flag tenant. */
export function defaultFlags(): EprocFlags {
    return {
        plan_type: 'none',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
        prinsip_enabled: false,
        anggaran_enabled: false,
        inventory_enabled: false,
        customer_enabled: false,
        tte_enabled: false,
        blast_vendor_enabled: false,
        /** Default on agar cluster e-katalog MVP tetap jalan tanpa ubah config. */
        katalog_enabled: true,
        vendor_activation_min_percent: 90,
    };
}

/** Cek nilai ada di daftar enum. */
function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
    return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

/**
 * Parse JSON mentah menjadi EprocFlags.
 * null = gagal (bukan object / enum invalid) → pemanggil pakai defaultFlags().
 */
export function parseFlagsFromJson(raw: unknown): EprocFlags | null {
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
    const src = obj as Record<string, unknown>;
    const base = defaultFlags();

    const planType = src.plan_type === undefined ? base.plan_type : src.plan_type;
    const requestForm = src.request_form === undefined ? base.request_form : src.request_form;
    const verificationModel =
        src.verification_model === undefined ? base.verification_model : src.verification_model;
    const contractClosure =
        src.contract_closure_pattern === undefined
            ? base.contract_closure_pattern
            : src.contract_closure_pattern;
    const requireBa =
        src.require_ba_approval === undefined ? base.require_ba_approval : src.require_ba_approval;
    const prinsipEnabled =
        src.prinsip_enabled === undefined ? base.prinsip_enabled : src.prinsip_enabled;
    const anggaranEnabled =
        src.anggaran_enabled === undefined ? base.anggaran_enabled : src.anggaran_enabled;
    const inventoryEnabled =
        src.inventory_enabled === undefined ? base.inventory_enabled : src.inventory_enabled;
    const customerEnabled =
        src.customer_enabled === undefined ? base.customer_enabled : src.customer_enabled;
    const tteEnabled = src.tte_enabled === undefined ? base.tte_enabled : src.tte_enabled;
    const blastEnabled =
        src.blast_vendor_enabled === undefined ? base.blast_vendor_enabled : src.blast_vendor_enabled;
    const katalogEnabled =
        src.katalog_enabled === undefined ? base.katalog_enabled : src.katalog_enabled;
    const activationMin = parseActivationMin(src.vendor_activation_min_percent, base.vendor_activation_min_percent);

    if (!isOneOf(planType, PLAN_TYPES)) {
        return null;
    }
    if (!isOneOf(requestForm, REQUEST_FORMS)) {
        return null;
    }
    if (!isOneOf(verificationModel, VERIFICATION_MODELS)) {
        return null;
    }
    if (!isOneOf(contractClosure, CONTRACT_CLOSURE_PATTERNS)) {
        return null;
    }
    if (typeof requireBa !== 'boolean') {
        return null;
    }
    if (typeof prinsipEnabled !== 'boolean') {
        return null;
    }
    if (typeof anggaranEnabled !== 'boolean') {
        return null;
    }
    if (typeof inventoryEnabled !== 'boolean') {
        return null;
    }
    if (typeof customerEnabled !== 'boolean') {
        return null;
    }
    if (typeof tteEnabled !== 'boolean') {
        return null;
    }
    if (typeof blastEnabled !== 'boolean') {
        return null;
    }
    if (typeof katalogEnabled !== 'boolean') {
        return null;
    }

    return {
        plan_type: planType,
        request_form: requestForm,
        verification_model: verificationModel,
        contract_closure_pattern: contractClosure,
        require_ba_approval: requireBa,
        prinsip_enabled: prinsipEnabled,
        anggaran_enabled: anggaranEnabled,
        inventory_enabled: inventoryEnabled,
        customer_enabled: customerEnabled,
        tte_enabled: tteEnabled,
        blast_vendor_enabled: blastEnabled,
        katalog_enabled: katalogEnabled,
        vendor_activation_min_percent: activationMin,
    };
}

/** Ambang 0–100. Nilai kosong atau rusak memakai default agar flag lain tidak gagal. */
function parseActivationMin(value: unknown, fallback: number): number {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) return fallback;
    return Math.round(n);
}

/** Ambil kunci di luar EprocFlags dari object JSON. */
export function extractExtensions(raw: unknown): Record<string, unknown> {
    let obj: unknown = raw;
    if (typeof raw === 'string') {
        try {
            obj = JSON.parse(raw) as unknown;
        } catch {
            return {};
        }
    }
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
        return {};
    }
    const src = obj as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(src)) {
        if (!(EPROC_FLAG_KEYS as readonly string[]).includes(key)) {
            out[key] = value;
        }
    }
    return out;
}

/**
 * Validasi payload mutasi menjadi EprocFlags.
 * Lempar Error ERR_VALIDATE_422 bila enum/boolean tidak valid (pesan ramah).
 */
export function assertValidFlags(input: unknown): EprocFlags {
    const parsed = parseFlagsFromJson(input);
    if (!parsed) {
        throw errValidate(
            'Nilai konfigurasi tidak valid. Periksa jenis rencana, bentuk usulan, verifikasi vendor, pola kontrak, flag BA, prakondisi, inventory, dan customer.',
        );
    }
    return parsed;
}

/** Gabung flags + ekstensi menjadi JSON siap simpan. */
export function buildTenantConfigJson(
    flags: EprocFlags,
    extensions: Record<string, unknown> = {},
): Record<string, unknown> {
    const cleanExt: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(extensions)) {
        if (!(EPROC_FLAG_KEYS as readonly string[]).includes(key)) {
            cleanExt[key] = value;
        }
    }
    return { ...cleanExt, ...flags };
}

/** Muat feature flag dari tenant_config per instansi actor; fallback defaultFlags(). */
export async function loadFlags(knex: Knex, instansiId: string): Promise<EprocFlags> {
    const id = String(instansiId ?? '').trim();
    if (id === '') {
        return defaultFlags();
    }

    try {
        const row = await knex('tenant_config').where({ instansi_id: id }).first();
        if (!row) {
            return defaultFlags();
        }
        const parsed = parseFlagsFromJson(row.tenant_config_json);
        return parsed ?? defaultFlags();
    } catch {
        // Tabel belum ada / error baca → perilaku aman seperti sebelum onboarding
        return defaultFlags();
    }
}
