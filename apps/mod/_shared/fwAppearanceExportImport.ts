import type { Knex } from 'knex';
import { FW_APPEARANCE_FIELDS, loadAppearanceValuesByKey } from './fwAppearanceConfig.js';
import { loadBrandingPaths, saveBrandingPaths } from './fwBrandingService.js';
import { saveAppearanceConfig } from './fwMetaService.js';

/** Identitas skema dokumen export/import konfigurasi tampilan. */
export const FW_APPEARANCE_EXPORT_SCHEMA = 'fw-appearance-config';

/** Versi format JSON yang didukung saat ini. */
export const FW_APPEARANCE_EXPORT_VERSION = 1;

/** Bentuk dokumen export konfigurasi tampilan. */
export type FwAppearanceExportDocument = {
    schema: typeof FW_APPEARANCE_EXPORT_SCHEMA;
    version: typeof FW_APPEARANCE_EXPORT_VERSION;
    exported_at: string;
    label?: string;
    values: Record<string, string>;
    branding: {
        logo_app: string;
        logo_app_short: string;
        logo_login: string;
        favicon: string;
        login_bg: string;
    };
};

function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Normalisasi path logo relatif dari JSON import (tanpa traversal). */
export function normalizeBrandingPathImport(raw: unknown): string {
    const s = trim(raw).replace(/\\/g, '/');
    if (!s) {
        return '';
    }
    if (s.includes('..') || s.startsWith('/')) {
        throw new Error('ERR_VALIDATE_422: Path logo tidak valid.');
    }
    if (s.length > 500) {
        throw new Error('ERR_VALIDATE_422: Path logo terlalu panjang.');
    }
    return s;
}

/** Parse payload import (string JSON atau objek) ke dokumen terstruktur. */
export function parseAppearanceImportPayload(raw: unknown): FwAppearanceExportDocument {
    let payload: unknown = raw;
    if (payload === undefined || payload === null || payload === '') {
        throw new Error('ERR_VALIDATE_422: Payload JSON wajib diisi.');
    }
    if (typeof payload === 'string') {
        try {
            payload = JSON.parse(payload) as unknown;
        } catch {
            throw new Error('ERR_VALIDATE_422: Format JSON tidak valid.');
        }
    }
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
        throw new Error('ERR_VALIDATE_422: Format JSON tidak valid.');
    }

    const doc = payload as Record<string, unknown>;
    const schema = trim(doc.schema);
    if (schema !== FW_APPEARANCE_EXPORT_SCHEMA) {
        throw new Error('ERR_VALIDATE_422: Skema konfigurasi tampilan tidak dikenali.');
    }

    const version = Number(doc.version);
    if (!Number.isFinite(version) || version !== FW_APPEARANCE_EXPORT_VERSION) {
        throw new Error('ERR_VALIDATE_422: Versi konfigurasi tampilan tidak didukung.');
    }

    const valuesRaw = doc.values;
    if (typeof valuesRaw !== 'object' || valuesRaw === null || Array.isArray(valuesRaw)) {
        throw new Error('ERR_VALIDATE_422: Bagian values wajib berupa objek.');
    }

    const allowed = new Set(FW_APPEARANCE_FIELDS.map((f) => f.meta_key));
    const values: Record<string, string> = {};
    for (const [key, val] of Object.entries(valuesRaw as Record<string, unknown>)) {
        const metaKey = trim(key);
        if (!metaKey || !allowed.has(metaKey)) {
            continue;
        }
        values[metaKey] = trim(val);
    }

    const brandingRaw =
        typeof doc.branding === 'object' && doc.branding !== null && !Array.isArray(doc.branding)
            ? (doc.branding as Record<string, unknown>)
            : {};

    const branding = {
        logo_app: normalizeBrandingPathImport(brandingRaw.logo_app),
        logo_app_short: normalizeBrandingPathImport(brandingRaw.logo_app_short),
        logo_login: normalizeBrandingPathImport(brandingRaw.logo_login),
        favicon: normalizeBrandingPathImport(brandingRaw.favicon),
        login_bg: normalizeBrandingPathImport(brandingRaw.login_bg),
    };

    const label = trim(doc.label);

    return {
        schema: FW_APPEARANCE_EXPORT_SCHEMA,
        version: FW_APPEARANCE_EXPORT_VERSION,
        exported_at: trim(doc.exported_at) || new Date().toISOString(),
        ...(label ? { label } : {}),
        values,
        branding,
    };
}

/** Bangun dokumen export dari nilai fw_meta saat ini. */
export async function buildAppearanceExportDocument(
    knex: Knex,
    label?: string,
): Promise<FwAppearanceExportDocument> {
    const values = await loadAppearanceValuesByKey(knex);
    const paths = await loadBrandingPaths(knex);
    const trimmedLabel = trim(label);

    return {
        schema: FW_APPEARANCE_EXPORT_SCHEMA,
        version: FW_APPEARANCE_EXPORT_VERSION,
        exported_at: new Date().toISOString(),
        ...(trimmedLabel ? { label: trimmedLabel } : {}),
        values,
        branding: {
            logo_app: paths.app,
            logo_app_short: paths['app-short'],
            logo_login: paths.login,
            favicon: paths.favicon,
            login_bg: paths['login-bg'],
        },
    };
}

/** Terapkan dokumen import ke fw_meta (nilai tampilan + path logo). */
export async function applyAppearanceImportDocument(
    knex: Knex,
    userId: string,
    doc: FwAppearanceExportDocument,
) {
    const items = Object.entries(doc.values).map(([meta_key, value]) => ({
        meta_key,
        value,
    }));

    await saveAppearanceConfig(knex, userId, items);
    await saveBrandingPaths(knex, userId, {
        logo_app: doc.branding.logo_app,
        logo_app_short: doc.branding.logo_app_short,
        logo_login: doc.branding.logo_login,
        favicon: doc.branding.favicon,
        login_bg: doc.branding.login_bg,
    });

    const { loadAppearanceBootPayload } = await import('./fwAppearanceConfig.js');
    return await loadAppearanceBootPayload(knex);
}
