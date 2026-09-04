/**
 * Warna header — mirror frontend dari apps/mod/_shared/fwHeaderAppearance.ts
 */

import { FW_SIDEBAR_BG_ANGLE_OPTIONS, FW_SIDEBAR_BG_MODE_OPTIONS, normalizeHexColor } from '@/utils/fwSidebarAppearance.js';

export const FW_HEADER_BG_MODE_META = 'ui-header-bg-mode';

export const FW_HEADER_BG_MODE_OPTIONS = FW_SIDEBAR_BG_MODE_OPTIONS;
export const FW_HEADER_BG_ANGLE_OPTIONS = FW_SIDEBAR_BG_ANGLE_OPTIONS;

export const FW_HEADER_COLOR_DEFAULTS = {
    [FW_HEADER_BG_MODE_META]: 'gradient',
    'ui-header-bg': '#1e293b',
    'ui-header-bg-end': '#0f172a',
    'ui-header-bg-angle': '135',
    'ui-header-bg-left': '#334155',
    'ui-header-text': '#f1f5f9',
    'ui-header-text-muted': '#94a3b8',
    'ui-header-border': '#475569',
    'ui-header-bg-toggle': '#334155',
    'ui-header-shadow': '0 1px 3px rgba(0, 0, 0, 0.04)',
};

const FW_HEADER_CSS_VAR_MAP = {
    'ui-header-bg-left': '--fw-bg-header-left',
    'ui-header-text': '--fw-header-text',
    'ui-header-text-muted': '--fw-header-text-muted',
    'ui-header-border': '--fw-header-border',
    'ui-header-bg-toggle': '--fw-bg-header-toggle',
    'ui-header-shadow': '--fw-header-shadow',
};

/** @param {Record<string, string | null | undefined>} values */
export function resolveHeaderBackground(values) {
    const mode = String(values[FW_HEADER_BG_MODE_META] ?? FW_HEADER_COLOR_DEFAULTS[FW_HEADER_BG_MODE_META])
        .trim()
        .toLowerCase();
    const start = normalizeHexColor(values['ui-header-bg'], FW_HEADER_COLOR_DEFAULTS['ui-header-bg']);
    const end = normalizeHexColor(values['ui-header-bg-end'], FW_HEADER_COLOR_DEFAULTS['ui-header-bg-end']);
    const angleRaw = String(values['ui-header-bg-angle'] ?? FW_HEADER_COLOR_DEFAULTS['ui-header-bg-angle']).trim();
    const angle = /^\d+$/.test(angleRaw) ? angleRaw : '135';

    if (mode === 'gradient') {
        return {
            solid: start,
            background: `linear-gradient(${angle}deg, ${start} 0%, ${end} 100%)`,
        };
    }
    return { solid: start, background: start };
}

/** @param {Record<string, string | null | undefined>} values */
export function buildHeaderAppearanceCssVars(values) {
    const { background } = resolveHeaderBackground(values);
    const out = {
        '--fw-bg-header': background,
        '--fw-header-background': background,
    };

    for (const [metaKey, cssVar] of Object.entries(FW_HEADER_CSS_VAR_MAP)) {
        const fallback = FW_HEADER_COLOR_DEFAULTS[metaKey] ?? '#000000';
        if (cssVar === '--fw-header-shadow') {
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
