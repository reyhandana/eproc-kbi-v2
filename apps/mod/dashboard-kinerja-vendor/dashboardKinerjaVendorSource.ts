/** Resolver live/dummy dashboard kinerja penyedia dengan guard production. */

/** Sumber data yang didukung modul. */
export type KinerjaDataSource = 'live' | 'dummy';

/** Dummy hanya diizinkan oleh flag eksplisit pada server non-production. */
export function isKinerjaDummyAllowed(): boolean {
    return process.env.NODE_ENV !== 'production'
        && String(process.env.FW_DASHBOARD_DUMMY_ENABLED ?? '').trim().toLowerCase() === 'true';
}

/** Resolve sumber data dan tolak permintaan dummy yang tidak diizinkan. */
export function resolveKinerjaDataSource(params: Record<string, unknown>): KinerjaDataSource {
    const raw = String(params.data_source ?? params.source ?? 'live').trim().toLowerCase();
    const source: KinerjaDataSource = raw === 'dummy' || raw === 'demo' ? 'dummy' : 'live';
    if (source === 'dummy' && !isKinerjaDummyAllowed()) {
        const error = new Error('Data demo dashboard tidak tersedia di lingkungan ini.');
        (error as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw error;
    }
    return source;
}
