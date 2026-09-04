/**
 * Soft severity + katalog aksen (mirror apps/mod/_shared/fwAccentAppearance.ts).
 */
import { normalizeTwToken, TW_TOKEN_OPTIONS } from '@/utils/fwTwAppearance';
import { hexToRgba, twTokenToHex } from '@/utils/fwThemeResolve';

export const FW_ACCENT_CATALOG_META = 'ui-accent-catalog';

export const FW_SOFT_ACCENT_ROLES = [
    'primary',
    'secondary',
    'success',
    'danger',
    'warn',
    'info',
];

/** Label UI untuk role soft. */
export const FW_SOFT_ACCENT_LABELS = {
    primary: 'Primary',
    secondary: 'Secondary',
    success: 'Success',
    danger: 'Danger',
    warn: 'Warn',
    info: 'Info',
};

export function softMetaKey(role) {
    return `ui-soft-${role}`;
}

export const FW_SOFT_OPACITY_DEFAULTS = {
    primary: 0.12,
    secondary: 0.12,
    success: 0.15,
    danger: 0.15,
    warn: 0.15,
    info: 0.15,
};

export const FW_SOFT_CSS_VAR = {
    primary: { solid: '--fw-accent', soft: '--fw-accent-soft' },
    secondary: { solid: '--fw-secondary', soft: '--fw-secondary-soft' },
    success: { solid: '--fw-success', soft: '--fw-success-soft' },
    danger: { solid: '--fw-danger', soft: '--fw-danger-soft' },
    warn: { solid: '--fw-warn', soft: '--fw-warn-soft' },
    info: { solid: '--fw-info', soft: '--fw-info-soft' },
};

export const FW_SOFT_MODE_OPTIONS = [
    { label: 'Otomatis (dari warna solid)', value: '' },
    { label: '8%', value: '0.08' },
    { label: '12%', value: '0.12' },
    { label: '15%', value: '0.15' },
    { label: '20%', value: '0.2' },
    { label: '25%', value: '0.25' },
    { label: 'Warna kustom…', value: '__custom__' },
];

export const FW_ACCENT_CATALOG_DEFAULTS = [
    { id: 'violet', label: 'Violet', token: 'violet-600', soft: '' },
    { id: 'teal', label: 'Teal', token: 'teal-600', soft: '' },
    { id: 'rose', label: 'Rose', token: 'rose-500', soft: '' },
    { id: 'orange', label: 'Orange', token: 'orange-500', soft: '' },
];

export function looksLikeCssColor(raw) {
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

export function parseSoftOpacity(raw) {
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
    if (n > 1) {
        return Math.min(1, Math.max(0, n / 100));
    }
    return Math.min(1, Math.max(0, n));
}

export function normalizeAccentId(raw) {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
}

export function parseAccentCatalog(raw) {
    let data = raw;
    if (typeof data === 'string') {
        const t = data.trim();
        if (!t) {
            return [];
        }
        try {
            data = JSON.parse(t);
        } catch {
            return [...FW_ACCENT_CATALOG_DEFAULTS];
        }
    }
    if (!Array.isArray(data)) {
        return [...FW_ACCENT_CATALOG_DEFAULTS];
    }
    const out = [];
    const seen = new Set();
    for (const row of data) {
        if (!row || typeof row !== 'object') {
            continue;
        }
        const id = normalizeAccentId(row.id);
        if (!id || seen.has(id) || FW_SOFT_ACCENT_ROLES.includes(id)) {
            continue;
        }
        seen.add(id);
        out.push({
            id,
            label: String(row.label ?? id).trim() || id,
            token: normalizeTwToken(row.token, 'slate-600'),
            soft: String(row.soft ?? '').trim(),
        });
    }
    return out;
}

export function serializeAccentCatalog(entries) {
    return JSON.stringify(
        (entries ?? []).map((e) => ({
            id: normalizeAccentId(e.id),
            label: String(e.label ?? '').trim() || e.id,
            token: normalizeTwToken(e.token, 'slate-600'),
            soft: String(e.soft ?? '').trim(),
        })),
    );
}

/** Map soft meta_key → nilai mentah dari form/fw_meta. */
export function softValuesFromMeta(valuesByKey) {
    const out = {};
    for (const role of FW_SOFT_ACCENT_ROLES) {
        out[role] = String(valuesByKey?.[softMetaKey(role)] ?? '').trim();
    }
    return out;
}

/** Katalog dari map meta (default jika kosong/invalid). */
export function catalogFromMetaValues(valuesByKey) {
    const raw = valuesByKey?.[FW_ACCENT_CATALOG_META];
    if (raw == null || String(raw).trim() === '') {
        return [...FW_ACCENT_CATALOG_DEFAULTS];
    }
    return parseAccentCatalog(raw);
}

/**
 * Nilai soft CSS: warna kustom, atau rgba(solid, opacity).
 *
 * @param {string} solidHex
 * @param {string} softRaw
 * @param {number} defaultOpacity
 */
export function resolveSoftCssValue(solidHex, softRaw, defaultOpacity = 0.12) {
    const raw = String(softRaw ?? '').trim();
    if (looksLikeCssColor(raw)) {
        return raw;
    }
    const op = parseSoftOpacity(raw) ?? defaultOpacity;
    return hexToRgba(solidHex, op);
}

/**
 * Mode select dari nilai meta soft ('' | opacity | '__custom__').
 *
 * @param {string} softRaw
 */
export function softModeFromValue(softRaw) {
    const s = String(softRaw ?? '').trim();
    if (!s) {
        return '';
    }
    if (looksLikeCssColor(s)) {
        return '__custom__';
    }
    const known = FW_SOFT_MODE_OPTIONS.some((o) => o.value === s);
    return known ? s : parseSoftOpacity(s) != null ? s : '__custom__';
}

/**
 * CSS vars soft severity dari tema + map ui_soft.
 *
 * @param {Record<string, string>} theme ui_tw_theme
 * @param {Record<string, string>|null|undefined} softMap
 */
export function softAccentToCssVars(theme, softMap = {}) {
    const out = {};
    for (const role of FW_SOFT_ACCENT_ROLES) {
        const solidHex = twTokenToHex(theme?.[role] ?? 'slate-600');
        const softRaw = softMap?.[role] ?? '';
        const css = FW_SOFT_CSS_VAR[role];
        out[css.soft] = resolveSoftCssValue(
            solidHex,
            softRaw,
            FW_SOFT_OPACITY_DEFAULTS[role],
        );
    }
    return out;
}

/**
 * CSS vars katalog aksen kustom: --fw-accent-{id} + -soft.
 *
 * @param {Array<{ id: string, token: string, soft?: string }>|null|undefined} catalog
 */
export function accentCatalogToCssVars(catalog) {
    const out = {};
    for (const e of catalog ?? []) {
        const id = normalizeAccentId(e.id);
        if (!id) {
            continue;
        }
        const hex = twTokenToHex(e.token);
        out[`--fw-accent-${id}`] = hex;
        out[`--fw-accent-${id}-soft`] = resolveSoftCssValue(hex, e.soft, 0.14);
    }
    return out;
}

export { TW_TOKEN_OPTIONS };
