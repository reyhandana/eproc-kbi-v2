import process from 'node:process';

/** Parse boolean env — selaras `parseBool` di env.ts / realtimeConfig.ts. */
function parseBool(raw: string | undefined, def: boolean): boolean {
    if (raw === undefined || raw.trim() === '') {
        return def;
    }

    return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

/** Konfigurasi modul dev-db-explorer — transport sensitif terpisah dari FW_ENCRYPT global. */
export type DbExplorerConfig = {
    /** Wajib enkripsi payload (_e=1) untuk action sensitif bila kunci tersedia; error jika kunci kosong. */
    sensitiveEncryptRequired: boolean;
};

/** Muat konfigurasi DB Explorer dari env (`FW_DB_EXPLORER_*`). */
export function loadDbExplorerConfig(): DbExplorerConfig {
    return {
        sensitiveEncryptRequired: parseBool(process.env.FW_DB_EXPLORER_SENSITIVE_ENCRYPT, false),
    };
}

/** Apakah server punya kunci AES valid untuk enkripsi payload. */
export function hasServerEncryptKeyConfigured(): boolean {
    const key = (process.env.FW_ENCRYPT_KEY ?? '').trim();

    return /^[0-9a-fA-F]{64}$/.test(key);
}
