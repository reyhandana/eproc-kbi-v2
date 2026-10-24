/**
 * Resolver sumber data dashboard kontrak (live | dummy) + guard production.
 */

/** Nama sumber data dashboard. */
export type ContractDashboardDataSource = 'live' | 'dummy';

/** Dummy diizinkan hanya di luar production dan bila flag env menyala. */
export function isDashboardDummyAllowedOnServer(): boolean {
    if (process.env.NODE_ENV === 'production') return false;
    return String(process.env.FW_DASHBOARD_DUMMY_ENABLED ?? '').trim().toLowerCase() === 'true';
}

/**
 * Tentukan sumber dari params. Alias `demo` menjadi dummy.
 * Permintaan dummy di production ditolak.
 */
export function resolveDashboardDataSource(params: Record<string, unknown>): ContractDashboardDataSource {
    const raw = String(params.data_source ?? params.source ?? 'live').trim().toLowerCase();
    const source: ContractDashboardDataSource = raw === 'dummy' || raw === 'demo' ? 'dummy' : 'live';
    if (source === 'dummy' && !isDashboardDummyAllowedOnServer()) {
        const err = new Error('Data demo dashboard tidak tersedia di lingkungan ini.');
        (err as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw err;
    }
    return source;
}
