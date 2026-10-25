/** Resolver live/dummy dashboard harga dengan guard production. */

/** Sumber data yang didukung modul. */
export type HargaDataSource = 'live' | 'dummy';

/** Dummy hanya diizinkan oleh flag eksplisit pada server non-production. */
export function isHargaDummyAllowed(): boolean {
    return process.env.NODE_ENV !== 'production'
        && String(process.env.FW_DASHBOARD_DUMMY_ENABLED ?? '').trim().toLowerCase() === 'true';
}

/** Resolve sumber data dan tolak dummy yang tidak diizinkan. */
export function resolveHargaDataSource(params: Record<string, unknown>): HargaDataSource {
    const raw = String(params.data_source ?? params.source ?? 'live').trim().toLowerCase();
    const source: HargaDataSource = raw === 'dummy' || raw === 'demo' ? 'dummy' : 'live';
    if (source === 'dummy' && !isHargaDummyAllowed()) {
        const error = new Error('Data demo dashboard tidak tersedia di lingkungan ini.');
        (error as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw error;
    }
    return source;
}
