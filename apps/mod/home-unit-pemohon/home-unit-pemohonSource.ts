/** Sumber data yang didukung beranda pemohon. */
export type UnitPemohonHomeDataSource = 'live' | 'dummy';

/** Izinkan dataset demo hanya di server development dengan flag eksplisit. */
export function isUnitPemohonHomeDummyAllowedOnServer(): boolean {
    if (process.env.NODE_ENV === 'production') {
        return false;
    }

    return String(process.env.FW_DASHBOARD_DUMMY_ENABLED ?? '').trim().toLowerCase() === 'true';
}

/** Tentukan sumber live/demo dan tolak demo yang tidak diizinkan. */
export function resolveUnitPemohonHomeDataSource(params: Record<string, unknown>): UnitPemohonHomeDataSource {
    const raw = String(params.data_source ?? params.source ?? 'live').trim().toLowerCase();
    const source: UnitPemohonHomeDataSource = raw === 'dummy' || raw === 'demo' ? 'dummy' : 'live';
    if (source === 'dummy' && !isUnitPemohonHomeDummyAllowedOnServer()) {
        const error = new Error('Data demo dashboard tidak tersedia di lingkungan ini.');
        (error as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw error;
    }

    return source;
}
