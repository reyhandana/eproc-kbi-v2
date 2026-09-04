/**
 * Soft severity + katalog aksen kustom (fw_meta).
 * Soft: kosong = otomatis dari solid; "0.12" = opacity; "#hex" = warna kustom.
 * Katalog: JSON array di meta_key ui-accent-catalog.
 */

import { normalizeTwToken, TW_TOKEN_OPTIONS, type TwToken } from './fwTwAppearanceTokens.js';

/** meta_key JSON katalog aksen kustom. */
export const FW_ACCENT_CATALOG_META = 'ui-accent-catalog';

/** Role severity yang punya soft. */
export const FW_SOFT_ACCENT_ROLES = [
    'primary',
    'secondary',
    'success',
    'danger',
    'warn',
    'info',
] as const;

export type FwSoftAccentRole = (typeof FW_SOFT_ACCENT_ROLES)[number];

/** meta_key soft per role (mis. ui-soft-primary). */
export function softMetaKey(role: FwSoftAccentRole): string {
    return `ui-soft-${role}`;
}

/** Opacity default saat soft = otomatis. */
export const FW_SOFT_OPACITY_DEFAULTS: Record<FwSoftAccentRole, number> = {
    primary: 0.12,
    secondary: 0.12,
    success: 0.15,
    danger: 0.15,
    warn: 0.15,
    info: 0.15,
};

/** CSS var solid / soft untuk severity framework. */
export const FW_SOFT_CSS_VAR: Record<
    FwSoftAccentRole,
    { solid: string; soft: string }
> = {
    primary: { solid: '--fw-accent', soft: '--fw-accent-soft' },
    secondary: { solid: '--fw-secondary', soft: '--fw-secondary-soft' },
    success: { solid: '--fw-success', soft: '--fw-success-soft' },
    danger: { solid: '--fw-danger', soft: '--fw-danger-soft' },
    warn: { solid: '--fw-warn', soft: '--fw-warn-soft' },
    info: { solid: '--fw-info', soft: '--fw-info-soft' },
};

/** Opsi select mode soft di form konfigurasi. */
export const FW_SOFT_MODE_OPTIONS = [
    { label: 'Otomatis (dari warna solid)', value: '' },
    { label: '8%', value: '0.08' },
    { label: '12%', value: '0.12' },
    { label: '15%', value: '0.15' },
    { label: '20%', value: '0.2' },
    { label: '25%', value: '0.25' },
    { label: 'Warna kustom…', value: '__custom__' },
];

/** Satu entri katalog aksen kustom. */
export type FwAccentCatalogEntry = {
    /** id kebab-case unik (jadi --fw-accent-{id}). */
    id: string;
    label: string;
    /** Token Tailwind (mis. violet-600). */
    token: TwToken;
    /**
     * Soft: '' / undefined = otomatis;
     * "0.12" = opacity; "#rrggbb" = warna kustom.
     */
    soft?: string;
};

/** Katalog default (contoh awal — bisa diubah/dihapus di UI). */
export const FW_ACCENT_CATALOG_DEFAULTS: FwAccentCatalogEntry[] = [
    { id: 'violet', label: 'Violet', token: 'violet-600', soft: '' },
    { id: 'teal', label: 'Teal', token: 'teal-600', soft: '' },
    { id: 'rose', label: 'Rose', token: 'rose-500', soft: '' },
    { id: 'orange', label: 'Orange', token: 'orange-500', soft: '' },
];

/** Apakah string tampak seperti warna CSS (hex / rgb / named singkat). */
export function looksLikeCssColor(raw: unknown): boolean {
    const s = String(raw ?? '').trim();
    if (!s || s === '__custom__') {
        return false;
    }
    if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) {
        return true;
    }
    if (/^(rgb|hsl)a?\(/i.test(s)) {
        return true;
    }
    return false;
}

/** Parse opacity 0–1 dari string meta ("0.12", "12%", "12"). */
export function parseSoftOpacity(raw: unknown): number | null {
    const s = String(raw ?? '').trim();
    if (!s || looksLikeCssColor(s) || s === '__custom__') {
        return null;
    }
    if (s.endsWith('%')) {
        const n = Number.parseFloat(s.slice(0, -1));
        if (!Number.isFinite(n)) {
            return null;
        }
        return Math.min(1, Math.max(0, n / 100));
    }
    const n = Number.parseFloat(s);
    if (!Number.isFinite(n)) {
        return null;
    }
    // Angka > 1 dianggap persen (mis. 12 → 0.12)
    if (n > 1) {
        return Math.min(1, Math.max(0, n / 100));
    }
    return Math.min(1, Math.max(0, n));
}

/** Normalisasi id aksen (kebab-case aman untuk CSS var). */
export function normalizeAccentId(raw: unknown): string {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
}

/** Parse JSON katalog dari meta_value. */
export function parseAccentCatalog(raw: unknown): FwAccentCatalogEntry[] {
    let data: unknown = raw;
    if (typeof data === 'string') {
        const t = data.trim();
        if (!t) {
            return [];
        }
        try {
            data = JSON.parse(t) as unknown;
        } catch {
            return [...FW_ACCENT_CATALOG_DEFAULTS];
        }
    }
    if (!Array.isArray(data)) {
        return [...FW_ACCENT_CATALOG_DEFAULTS];
    }
    const out: FwAccentCatalogEntry[] = [];
    const seen = new Set<string>();
    for (const row of data) {
        if (!row || typeof row !== 'object') {
            continue;
        }
        const r = row as Record<string, unknown>;
        const id = normalizeAccentId(r.id);
        if (!id || seen.has(id)) {
            continue;
        }
        // Hindari bentrok dengan role framework
        if ((FW_SOFT_ACCENT_ROLES as readonly string[]).includes(id)) {
            continue;
        }
        seen.add(id);
        const token = normalizeTwToken(r.token, 'slate-600');
        const label = String(r.label ?? id).trim() || id;
        const soft = String(r.soft ?? '').trim();
        out.push({ id, label, token, soft });
    }
    return out;
}

/** Serialisasi katalog ke string JSON untuk fw_meta. */
export function serializeAccentCatalog(entries: FwAccentCatalogEntry[]): string {
    return JSON.stringify(
        entries.map((e) => ({
            id: normalizeAccentId(e.id),
            label: String(e.label ?? '').trim() || e.id,
            token: normalizeTwToken(e.token, 'slate-600'),
            soft: String(e.soft ?? '').trim(),
        })),
    );
}

/** Map soft meta_key → nilai mentah dari fw_meta. */
export function softValuesFromMeta(
    valuesByKey: Record<string, string | null | undefined>,
): Record<FwSoftAccentRole, string> {
    const out = {} as Record<FwSoftAccentRole, string>;
    for (const role of FW_SOFT_ACCENT_ROLES) {
        out[role] = String(valuesByKey[softMetaKey(role)] ?? '').trim();
    }
    return out;
}

/** Katalog dari map meta (default jika kosong/invalid). */
export function catalogFromMetaValues(
    valuesByKey: Record<string, string | null | undefined>,
): FwAccentCatalogEntry[] {
    const raw = valuesByKey[FW_ACCENT_CATALOG_META];
    if (raw == null || String(raw).trim() === '') {
        return [...FW_ACCENT_CATALOG_DEFAULTS];
    }
    return parseAccentCatalog(raw);
}

/** Nilai default meta soft + katalog. */
export const FW_ACCENT_META_DEFAULTS: Record<string, string> = {
    ...Object.fromEntries(FW_SOFT_ACCENT_ROLES.map((role) => [softMetaKey(role), ''])),
    [FW_ACCENT_CATALOG_META]: serializeAccentCatalog(FW_ACCENT_CATALOG_DEFAULTS),
};

export { TW_TOKEN_OPTIONS };
