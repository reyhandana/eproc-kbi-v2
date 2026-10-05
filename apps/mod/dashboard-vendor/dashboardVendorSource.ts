/**
 * Resolver sumber data dashboard vendor (live | dummy) + guard production.
 * Pola sama dengan apps/mod/dev-ref-dashboard-customer/dashboardSource.ts — rule fw/13-dashboard-data-source.md.
 */

/** Nama sumber data dashboard. */
export type VendorDashDataSource = 'live' | 'dummy';

/** Dummy/demo diizinkan di server hanya non-prod + flag env. */
export function isDashboardVendorDummyAllowedOnServer(): boolean {
    if (process.env.NODE_ENV === 'production') return false;
    return (
        String(process.env.FW_DASHBOARD_DUMMY_ENABLED ?? '')
            .trim()
            .toLowerCase() === 'true'
    );
}

/**
 * Tentukan sumber data dari params request (default live). Alias: `demo` → `dummy`.
 * @throws Error ERR_VALIDATE_422 jika demo diminta di production
 */
export function resolveDashboardVendorDataSource(
    params: Record<string, unknown>,
): VendorDashDataSource {
    const raw = String(params.data_source ?? params.source ?? 'live')
        .trim()
        .toLowerCase();
    const source: VendorDashDataSource = raw === 'dummy' || raw === 'demo' ? 'dummy' : 'live';
    if (source === 'dummy' && !isDashboardVendorDummyAllowedOnServer()) {
        const err = new Error('Data demo dashboard tidak tersedia di lingkungan ini.');
        (err as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw err;
    }
    return source;
}
