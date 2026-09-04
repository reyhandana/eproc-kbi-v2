import type { Knex } from 'knex';

/** Feature flag konfigurasi tenant eProcurement. */
export type EprocFlags = {
    plan_type: 'none' | 'rup' | 'rkat' | 'rkap';
    request_form: 'standalone_form' | 'embedded_in_letter';
    verification_model: 'drt_simple' | 'compliance_review' | 'staged_onboarding';
    contract_closure_pattern: 'legal_handoff' | 'po_spk_agreement_bast' | 'simple_spk';
    require_ba_approval: boolean;
};

/** Nilai default feature flag tenant sebelum tenant_config (Plan 04). */
export function defaultFlags(): EprocFlags {
    return {
        plan_type: 'none',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
    };
}

/** Muat feature flag tenant — sementara default; Plan 04 akan baca tenant_config. */
export async function loadFlags(_knex: Knex, _tenantId: string): Promise<EprocFlags> {
    // Plan 04: ganti body agar baca tenant_config via knex + tenantId.
    return defaultFlags();
}
