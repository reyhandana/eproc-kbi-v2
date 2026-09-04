import type { Knex } from 'knex';
import { errValidate } from './fwUserFacingErrors.js';

/** Feature flag konfigurasi tenant eProcurement. */
export type EprocFlags = {
    plan_type: 'none' | 'rup' | 'rkat' | 'rkap';
    request_form: 'standalone_form' | 'embedded_in_letter';
    verification_model: 'drt_simple' | 'compliance_review' | 'staged_onboarding';
    contract_closure_pattern: 'legal_handoff' | 'po_spk_agreement_bast' | 'simple_spk';
    require_ba_approval: boolean;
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
] as const;

/** Nilai default feature flag tenant. */
export function defaultFlags(): EprocFlags {
    return {
        plan_type: 'none',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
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

    return {
        plan_type: planType,
        request_form: requestForm,
        verification_model: verificationModel,
        contract_closure_pattern: contractClosure,
        require_ba_approval: requireBa,
    };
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
            'Nilai konfigurasi tidak valid. Periksa jenis rencana, bentuk usulan, verifikasi vendor, pola kontrak, dan flag BA.',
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

/** Muat feature flag tenant dari tenant_config; fallback defaultFlags(). */
export async function loadFlags(knex: Knex, tenantId: string): Promise<EprocFlags> {
    const id = String(tenantId ?? '').trim();
    if (id === '') {
        return defaultFlags();
    }

    try {
        const row = await knex('tenant_config').where({ tenant_id: id }).first();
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
