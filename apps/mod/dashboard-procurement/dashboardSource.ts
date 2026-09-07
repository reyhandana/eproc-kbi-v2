/**
 * Resolver sumber data dashboard-procurement (live | dummy) + guard production.
 */

/** Nama sumber data dashboard. */
export type DashboardDataSource = 'live' | 'dummy';

/** Dummy/demo diizinkan di server hanya non-prod + flag env. */
export function isDashboardDummyAllowedOnServer(): boolean {
    if (process.env.NODE_ENV === 'production') return false;
    return (
        String(process.env.FW_DASHBOARD_DUMMY_ENABLED ?? '')
            .trim()
            .toLowerCase() === 'true'
    );
}

/**
 * Tentukan sumber data dari params request.
 * @throws Error ERR_VALIDATE_422 jika demo diminta di production
 */
export function resolveDashboardDataSource(params: Record<string, unknown>): DashboardDataSource {
    const raw = String(params.data_source ?? params.source ?? 'live')
        .trim()
        .toLowerCase();
    const source: DashboardDataSource = raw === 'dummy' || raw === 'demo' ? 'dummy' : 'live';
    if (source === 'dummy' && !isDashboardDummyAllowedOnServer()) {
        const err = new Error('Data demo dashboard tidak tersedia di lingkungan ini.');
        (err as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw err;
    }
    return source;
}
