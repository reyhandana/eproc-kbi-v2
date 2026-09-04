/**
 * Utilitas token Tailwind (frontend) — selaras apps/mod/_shared/fwTwAppearanceTokens.ts
 */
import { buildTwTokenKeys, sortTwTokenKeys } from '@/utils/fwTwColorPalette';

/** @type {string[]} */
export const TW_TOKEN_KEYS = buildTwTokenKeys();

/** @type {Record<string, { text: string, bg: string, border: string }>} */
export const TW_TOKEN_BUNDLES = Object.fromEntries(
    TW_TOKEN_KEYS.map((key) => [
        key,
        {
            text: `text-${key}`,
            bg: `bg-${key}`,
            border: `border-${key}`,
        },
    ]),
);

/** Opsi dropdown konfigurasi (seluruh palet). */
export const TW_TOKEN_OPTIONS = sortTwTokenKeys(TW_TOKEN_KEYS).map((value) => ({
    value,
    label: value,
}));

export const FW_TW_THEME_DEFAULTS = {
    primary: 'blue-600',
    secondary: 'slate-500',
    success: 'green-600',
    danger: 'red-600',
    warn: 'amber-500',
    info: 'cyan-600',
    surface: 'white',
    surfaceMuted: 'slate-100',
    border: 'slate-200',
    text: 'slate-900',
    textMuted: 'slate-500',
};

const ATTR_MAP = {
    primary: 'data-fw-tw-primary',
    secondary: 'data-fw-tw-secondary',
    success: 'data-fw-tw-success',
    danger: 'data-fw-tw-danger',
    warn: 'data-fw-tw-warn',
    info: 'data-fw-tw-info',
    surface: 'data-fw-tw-surface',
    surfaceMuted: 'data-fw-tw-surface-muted',
    border: 'data-fw-tw-border',
    text: 'data-fw-tw-text',
    textMuted: 'data-fw-tw-text-muted',
};

/** @param {unknown} value @param {string} fallback */
export function normalizeTwToken(value, fallback) {
    const s = String(value ?? '').trim();
    return TW_TOKEN_BUNDLES[s] ? s : fallback;
}

/** @param {Record<string, string|null|undefined>} [values] */
export function themeFromFormValues(values = {}) {
    const theme = { ...FW_TW_THEME_DEFAULTS };
    const keyByMeta = {
        'ui-tw-primary': 'primary',
        'ui-tw-secondary': 'secondary',
        'ui-tw-success': 'success',
        'ui-tw-danger': 'danger',
        'ui-tw-warn': 'warn',
        'ui-tw-info': 'info',
        'ui-tw-surface': 'surface',
        'ui-tw-surface-muted': 'surfaceMuted',
        'ui-tw-border': 'border',
        'ui-tw-text': 'text',
        'ui-tw-text-muted': 'textMuted',
    };
    for (const [metaKey, role] of Object.entries(keyByMeta)) {
        const raw = values[metaKey];
        if (raw != null && String(raw).trim() !== '') {
            theme[role] = normalizeTwToken(raw, FW_TW_THEME_DEFAULTS[role]);
        }
    }
    return theme;
}

/** @param {Record<string, string>} theme */
export function applyTwThemeDataAttributes(theme) {
    const root = document.documentElement;
    for (const attr of Object.values(ATTR_MAP)) {
        root.removeAttribute(attr);
    }
    for (const [role, attr] of Object.entries(ATTR_MAP)) {
        if (theme[role]) {
            root.setAttribute(attr, theme[role]);
        }
    }
}

/** Class layout swatch (warna lewat twTokenSwatchStyle / inline style). */
export const TW_TOKEN_SWATCH_LAYOUT_CLASS =
    'inline-block w-8 h-8 rounded-md shrink-0 border border-solid';

/** Swatch kecil di dalam Select. */
export const TW_TOKEN_SWATCH_LAYOUT_CLASS_SM =
    'inline-block w-5 h-5 rounded shrink-0 border border-solid';

/**
 * @deprecated Gunakan TW_TOKEN_SWATCH_LAYOUT_CLASS + twTokenSwatchStyle() — class bg-* dinamis tidak di-JIT.
 * @param {string} _token
 */
export function twTokenSwatchClasses(_token) {
    return TW_TOKEN_SWATCH_LAYOUT_CLASS;
}
