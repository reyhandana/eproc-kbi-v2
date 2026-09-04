/**
 * Token warna Tailwind untuk Konfigurasi Tampilan (fw_meta).
 * Nilai disimpan sebagai token utilitas (mis. `blue-600`, `slate-500`) — bukan hex.
 */
import {
    buildTwTokenKeys,
    sortTwTokenKeys,
    FW_TW_PALETTE_EXTRAS,
    FW_TW_PALETTE_FAMILIES,
    FW_TW_PALETTE_SHADES,
} from './fwTwColorPalette.js';

export type TwToken = string;

/** Opsi select { label, value } */
export type TwTokenOption = { label: string; value: TwToken };

/** Utilitas per token (class Tailwind lengkap, aman untuk JIT). */
export type TwTokenBundle = {
    text: string;
    bg: string;
    border: string;
};

/** Satu entri bundle untuk token Tailwind. */
function bundleForKey(token: string): TwTokenBundle {
    return {
        text: `text-${token}`,
        bg: `bg-${token}`,
        border: `border-${token}`,
    };
}

/** Semua token palet Tailwind yang diizinkan (harus ada di fw-appearance-theme.css). */
export const TW_TOKEN_KEYS: string[] = buildTwTokenKeys();

/** Token → class utility (generated). */
export const TW_TOKEN_BUNDLES: Record<string, TwTokenBundle> = Object.fromEntries(
    TW_TOKEN_KEYS.map((key) => [key, bundleForKey(key)]),
);

function optionsFromTokens(tokens: TwToken[]): TwTokenOption[] {
    return sortTwTokenKeys(tokens).map((value) => ({
        value,
        label: value,
    }));
}

/** Opsi warna lengkap untuk semua field `tw_token` di konfigurasi. */
export const TW_TOKEN_OPTIONS: TwTokenOption[] = optionsFromTokens(TW_TOKEN_KEYS);

/** @deprecated Gunakan TW_TOKEN_OPTIONS — dipertahankan untuk impor lama. */
export const TW_PRIMARY_OPTIONS = TW_TOKEN_OPTIONS;
/** @deprecated */
export const TW_NEUTRAL_OPTIONS = TW_TOKEN_OPTIONS;
/** @deprecated */
export const TW_SECONDARY_OPTIONS = TW_TOKEN_OPTIONS;
/** @deprecated */
export const TW_SUCCESS_OPTIONS = TW_TOKEN_OPTIONS;
/** @deprecated */
export const TW_DANGER_OPTIONS = TW_TOKEN_OPTIONS;
/** @deprecated */
export const TW_WARN_OPTIONS = TW_TOKEN_OPTIONS;
/** @deprecated */
export const TW_INFO_OPTIONS = TW_TOKEN_OPTIONS;

/** Kunci fw_meta untuk token semantik. */
export const FW_TW_THEME_KEYS = {
    primary: 'ui-tw-primary',
    secondary: 'ui-tw-secondary',
    success: 'ui-tw-success',
    danger: 'ui-tw-danger',
    warn: 'ui-tw-warn',
    info: 'ui-tw-info',
    surface: 'ui-tw-surface',
    surfaceMuted: 'ui-tw-surface-muted',
    border: 'ui-tw-border',
    text: 'ui-tw-text',
    textMuted: 'ui-tw-text-muted',
} as const;

export type FwTwTheme = Record<keyof typeof FW_TW_THEME_KEYS, TwToken>;

export const FW_TW_THEME_DEFAULTS: FwTwTheme = {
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

/** Normalisasi token; fallback jika nilai lama/hex tidak dikenal. */
export function normalizeTwToken(value: unknown, fallback: TwToken): TwToken {
    const s = String(value ?? '').trim();
    if (TW_TOKEN_BUNDLES[s]) {
        return s;
    }
    return fallback;
}

export function bundleForToken(token: TwToken): TwTokenBundle {
    return TW_TOKEN_BUNDLES[token] ?? TW_TOKEN_BUNDLES[FW_TW_THEME_DEFAULTS.primary];
}

/** Bangun map tema dari nilai fw_meta (meta_key → token). */
export function themeFromMetaValues(values: Record<string, string | null | undefined>): FwTwTheme {
    const theme = { ...FW_TW_THEME_DEFAULTS };
    for (const [role, metaKey] of Object.entries(FW_TW_THEME_KEYS) as [keyof FwTwTheme, string][]) {
        const raw = values[metaKey];
        if (raw != null && String(raw).trim() !== '') {
            theme[role] = normalizeTwToken(raw, FW_TW_THEME_DEFAULTS[role]);
        }
    }
    return theme;
}

/** Class modifier pada `<html>` untuk aturan di fw-appearance-theme.css. */
export function htmlThemeDataAttributes(theme: FwTwTheme): Record<string, string> {
    return {
        'data-fw-tw-primary': theme.primary,
        'data-fw-tw-secondary': theme.secondary,
        'data-fw-tw-success': theme.success,
        'data-fw-tw-danger': theme.danger,
        'data-fw-tw-warn': theme.warn,
        'data-fw-tw-info': theme.info,
        'data-fw-tw-surface': theme.surface,
        'data-fw-tw-surface-muted': theme.surfaceMuted,
        'data-fw-tw-border': theme.border,
        'data-fw-tw-text': theme.text,
        'data-fw-tw-text-muted': theme.textMuted,
    };
}

/** Class Tailwind pada root sidebar (layout). */
export function resolveSidebarRootClasses(theme: FwTwTheme): string[] {
    const surface = bundleForToken(theme.surface);
    const border = bundleForToken(theme.border);
    const text = bundleForToken(theme.text);
    return [surface.bg, border.border, 'border-r', text.text].filter(Boolean);
}

/** Class Tailwind untuk area konten utama. */
export function resolveShellMainClasses(theme: FwTwTheme): string[] {
    const muted = bundleForToken(theme.surfaceMuted);
    const text = bundleForToken(theme.text);
    return [muted.bg, text.text].filter(Boolean);
}

export { FW_TW_PALETTE_EXTRAS, FW_TW_PALETTE_FAMILIES, FW_TW_PALETTE_SHADES };
