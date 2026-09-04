/**
 * Warna sidebar terpisah dari token Tailwind (latar utama / PrimeVue).
 * Nilai hex + opsi gradasi latar sidebar.
 */

export const FW_SIDEBAR_BG_MODE_META = 'ui-sidebar-bg-mode';

export const FW_SIDEBAR_BG_MODE_OPTIONS = [
    { label: 'Warna datar', value: 'solid' },
    { label: 'Gradasi', value: 'gradient' },
];

export const FW_SIDEBAR_BG_ANGLE_OPTIONS = [
    { label: 'Ke bawah', value: '180' },
    { label: 'Ke atas', value: '0' },
    { label: 'Ke kanan', value: '90' },
    { label: 'Ke kiri', value: '270' },
    { label: 'Diagonal', value: '135' },
    { label: 'Diagonal ↗', value: '45' },
];

/** Default hex sidebar (gelap terpisah dari latar putih aplikasi). */
export const FW_SIDEBAR_COLOR_DEFAULTS: Record<string, string> = {
    [FW_SIDEBAR_BG_MODE_META]: 'gradient',
    'ui-sidebar-bg': '#1e1e2d',
    'ui-sidebar-bg-end': '#27273a',
    'ui-sidebar-bg-angle': '180',
    'ui-sidebar-text': '#f1f5f9',
    'ui-sidebar-text-muted': '#a1a5b7',
    'ui-sidebar-icon': '#7e8299',
    'ui-sidebar-icon-active': '#3b82f6',
    'ui-sidebar-hover': '#2b2b40',
    'ui-sidebar-active-bg': '#2b2b40',
    'ui-sidebar-active-text': '#ffffff',
    'ui-sidebar-active-indicator': '#3b82f6',
    'ui-sidebar-border': '#323248',
    'ui-sidebar-shadow': '0 0 28px 0 rgba(82, 63, 105, 0.05)',
};

/** meta_key warna sidebar → variabel CSS. */
export const FW_SIDEBAR_CSS_VAR_MAP: Record<string, string> = {
    'ui-sidebar-text': '--fw-sidebar-text',
    'ui-sidebar-text-muted': '--fw-sidebar-text-muted',
    'ui-sidebar-icon': '--fw-sidebar-icon',
    'ui-sidebar-icon-active': '--fw-sidebar-icon-active',
    'ui-sidebar-hover': '--fw-sidebar-hover',
    'ui-sidebar-active-bg': '--fw-sidebar-active-bg',
    'ui-sidebar-active-text': '--fw-sidebar-active-text',
    'ui-sidebar-active-indicator': '--fw-sidebar-active-indicator',
    'ui-sidebar-border': '--fw-sidebar-border',
    'ui-sidebar-shadow': '--fw-sidebar-shadow',
};

/**
 * @param {unknown} value
 * @param {string} fallback
 */
export function normalizeHexColor(value: unknown, fallback: string): string {
    let s = String(value ?? '').trim();
    if (!s) {
        return fallback;
    }
    if (!s.startsWith('#')) {
        s = `#${s}`;
    }
    const short = /^#([0-9A-Fa-f]{3})$/;
    const long = /^#([0-9A-Fa-f]{6})$/;
    const m3 = short.exec(s);
    if (m3) {
        const h = m3[1];
        return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase();
    }
    const m6 = long.exec(s);
    if (m6) {
        return `#${m6[1].toLowerCase()}`;
    }
    return fallback;
}

/**
 * Bangun background sidebar (solid atau linear-gradient).
 *
 * @param {Record<string, string | null | undefined>} values
 */
export function resolveSidebarBackground(values: Record<string, string | null | undefined>): {
    solid: string;
    background: string;
} {
    const mode = String(values[FW_SIDEBAR_BG_MODE_META] ?? FW_SIDEBAR_COLOR_DEFAULTS[FW_SIDEBAR_BG_MODE_META])
        .trim()
        .toLowerCase();
    const start = normalizeHexColor(
        values['ui-sidebar-bg'],
        FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-bg'],
    );
    const end = normalizeHexColor(
        values['ui-sidebar-bg-end'],
        FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-bg-end'],
    );
    const angleRaw = String(values['ui-sidebar-bg-angle'] ?? FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-bg-angle']).trim();
    const angle = /^\d+$/.test(angleRaw) ? angleRaw : '180';

    if (mode === 'gradient') {
        return {
            solid: start,
            background: `linear-gradient(${angle}deg, ${start} 0%, ${end} 100%)`,
        };
    }
    return { solid: start, background: start };
}

/**
 * CSS variables sidebar dari fw_meta (hex + gradasi).
 *
 * @param {Record<string, string | null | undefined>} values
 */
export function buildSidebarAppearanceCssVars(
    values: Record<string, string | null | undefined>,
): Record<string, string> {
    const { solid, background } = resolveSidebarBackground(values);
    const out: Record<string, string> = {
        '--fw-bg-sidebar': solid,
        '--fw-sidebar-background': background,
        '--fw-sidebar-section-text':
            normalizeHexColor(
                values['ui-sidebar-text-muted'],
                FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-text-muted'],
            ),
    };

    for (const [metaKey, cssVar] of Object.entries(FW_SIDEBAR_CSS_VAR_MAP)) {
        const fallback = FW_SIDEBAR_COLOR_DEFAULTS[metaKey] ?? '#000000';
        // Box-shadow: nilai CSS mentah, bukan hex
        if (cssVar === '--fw-sidebar-shadow') {
            const raw = String(values[metaKey] ?? fallback).trim();
            if (raw) {
                out[cssVar] = raw;
            }
            continue;
        }
        out[cssVar] = normalizeHexColor(values[metaKey], fallback);
    }

    return out;
}
