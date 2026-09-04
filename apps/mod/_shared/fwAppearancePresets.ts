import { FW_APPEARANCE_FIELDS } from './fwAppearanceConfig.js';

/** Satu preset tema (nilai lengkap per meta_key). */
export type FwAppearancePreset = {
    id: string;
    label: string;
    description: string;
    /** Warna swatch kartu preset di UI. */
    swatch: string;
    values: Record<string, string>;
};

/**
 * Gabungkan override dengan default field fw_meta.
 *
 * @param overrides Nilai meta_key yang ingin ditimpa
 */
export function buildAppearancePresetValues(overrides: Record<string, string>): Record<string, string> {
    const values: Record<string, string> = {};
    for (const field of FW_APPEARANCE_FIELDS) {
        values[field.meta_key] = overrides[field.meta_key] ?? field.default_value;
    }
    return values;
}

function definePreset(
    id: string,
    label: string,
    description: string,
    swatch: string,
    overrides: Record<string, string>,
): FwAppearancePreset {
    return {
        id,
        label,
        description,
        swatch,
        values: buildAppearancePresetValues(overrides),
    };
}

/** Lima contoh tema siap pakai — SSOT preset konfigurasi tampilan. */
export const FW_APPEARANCE_PRESETS: FwAppearancePreset[] = [
    definePreset(
        'default-blue',
        'Biru Standar',
        'Tema default produk: sidebar gelap gradasi, aksen biru.',
        '#2563eb',
        {},
    ),
    definePreset(
        'light-office',
        'Kantor Terang',
        'Sidebar putih, area kerja terang, cocok ruang terbuka.',
        '#f8fafc',
        {
            'ui-tw-primary': 'blue-600',
            'ui-tw-secondary': 'slate-500',
            'ui-tw-surface': 'white',
            'ui-tw-surface-muted': 'slate-50',
            'ui-tw-border': 'slate-200',
            'ui-tw-text': 'slate-900',
            'ui-tw-text-muted': 'slate-500',
            'ui-sidebar-bg-mode': 'solid',
            'ui-sidebar-bg': '#ffffff',
            'ui-sidebar-bg-end': '#f1f5f9',
            'ui-sidebar-bg-angle': '180',
            'ui-sidebar-text': '#181c32',
            'ui-sidebar-text-muted': '#7e8299',
            'ui-sidebar-icon': '#a1a5b7',
            'ui-sidebar-icon-active': '#2563eb',
            'ui-sidebar-hover': '#f1f5f9',
            'ui-sidebar-active-bg': '#eff6ff',
            'ui-sidebar-active-text': '#2563eb',
            'ui-sidebar-active-indicator': '#2563eb',
            'ui-sidebar-border': '#e2e8f0',
            'ui-sidebar-icon-shape': 'rounded',
            'ui-header-bg-mode': 'solid',
            'ui-header-bg': '#ffffff',
            'ui-header-bg-end': '#ffffff',
            'ui-header-bg-angle': '180',
            'ui-header-bg-left': '#ffffff',
            'ui-header-text': '#181c32',
            'ui-header-text-muted': '#64748b',
            'ui-header-border': '#e2e8f0',
            'ui-header-bg-toggle': '#f1f5f9',
            'ui-header-shadow': '0 1px 2px rgba(15, 23, 42, 0.06)',
            'ui-table-header-bg': '#f8fafc',
        },
    ),
    definePreset(
        'emerald',
        'Hijau Zamrud',
        'Aksen hijau, sidebar gelap kehijauan, nuansa segar.',
        '#059669',
        {
            'ui-tw-primary': 'emerald-600',
            'ui-tw-secondary': 'slate-500',
            'ui-tw-success': 'green-600',
            'ui-tw-info': 'teal-600',
            'ui-tw-surface': 'white',
            'ui-tw-surface-muted': 'emerald-50',
            'ui-tw-border': 'emerald-200',
            'ui-tw-text': 'slate-900',
            'ui-tw-text-muted': 'slate-600',
            'ui-sidebar-bg-mode': 'gradient',
            'ui-sidebar-bg': '#064e3b',
            'ui-sidebar-bg-end': '#047857',
            'ui-sidebar-bg-angle': '180',
            'ui-sidebar-text': '#ecfdf5',
            'ui-sidebar-text-muted': '#a7f3d0',
            'ui-sidebar-icon': '#6ee7b7',
            'ui-sidebar-icon-active': '#34d399',
            'ui-sidebar-hover': '#065f46',
            'ui-sidebar-active-bg': '#065f46',
            'ui-sidebar-active-text': '#ffffff',
            'ui-sidebar-active-indicator': '#10b981',
            'ui-sidebar-border': '#047857',
            'ui-sidebar-icon-shape': 'circle',
            'ui-header-bg-mode': 'gradient',
            'ui-header-bg': '#065f46',
            'ui-header-bg-end': '#064e3b',
            'ui-header-bg-angle': '135',
            'ui-header-bg-left': '#047857',
            'ui-header-text': '#ecfdf5',
            'ui-header-text-muted': '#a7f3d0',
            'ui-header-border': '#059669',
            'ui-header-bg-toggle': '#047857',
            'ui-table-header-bg': '#ecfdf5',
        },
    ),
    definePreset(
        'slate-minimal',
        'Slate Minimal',
        'Netral abu-abu, header datar, tampilan ringkas.',
        '#475569',
        {
            'ui-tw-primary': 'slate-700',
            'ui-tw-secondary': 'slate-500',
            'ui-tw-success': 'green-600',
            'ui-tw-danger': 'red-600',
            'ui-tw-warn': 'amber-500',
            'ui-tw-info': 'slate-500',
            'ui-tw-surface': 'white',
            'ui-tw-surface-muted': 'slate-50',
            'ui-tw-border': 'slate-200',
            'ui-tw-text': 'slate-900',
            'ui-tw-text-muted': 'slate-500',
            'ui-sidebar-bg-mode': 'solid',
            'ui-sidebar-bg': '#f8fafc',
            'ui-sidebar-bg-end': '#f1f5f9',
            'ui-sidebar-text': '#0f172a',
            'ui-sidebar-text-muted': '#64748b',
            'ui-sidebar-icon': '#94a3b8',
            'ui-sidebar-icon-active': '#334155',
            'ui-sidebar-hover': '#f1f5f9',
            'ui-sidebar-active-bg': '#e2e8f0',
            'ui-sidebar-active-text': '#0f172a',
            'ui-sidebar-active-indicator': '#475569',
            'ui-sidebar-border': '#e2e8f0',
            'ui-sidebar-icon-shape': 'plain',
            'ui-header-bg-mode': 'solid',
            'ui-header-bg': '#ffffff',
            'ui-header-bg-end': '#ffffff',
            'ui-header-bg-left': '#f8fafc',
            'ui-header-text': '#0f172a',
            'ui-header-text-muted': '#64748b',
            'ui-header-border': '#e2e8f0',
            'ui-header-bg-toggle': '#f1f5f9',
            'ui-header-shadow': 'none',
            'ui-table-vertical-border': '0',
            'ui-table-sort-enabled': '1',
            'ui-table-header-bg': '#f1f5f9',
        },
    ),
    definePreset(
        'corporate-navy',
        'Navy Korporat',
        'Sidebar navy gelap, aksen indigo, gaya institusi.',
        '#1e3a8a',
        {
            'ui-tw-primary': 'indigo-600',
            'ui-tw-secondary': 'slate-400',
            'ui-tw-info': 'blue-500',
            'ui-tw-surface': 'white',
            'ui-tw-surface-muted': 'slate-100',
            'ui-tw-border': 'slate-200',
            'ui-tw-text': 'slate-900',
            'ui-tw-text-muted': 'slate-500',
            'ui-sidebar-bg-mode': 'gradient',
            'ui-sidebar-bg': '#0f172a',
            'ui-sidebar-bg-end': '#1e3a8a',
            'ui-sidebar-bg-angle': '135',
            'ui-sidebar-text': '#e2e8f0',
            'ui-sidebar-text-muted': '#94a3b8',
            'ui-sidebar-icon': '#64748b',
            'ui-sidebar-icon-active': '#818cf8',
            'ui-sidebar-hover': '#1e293b',
            'ui-sidebar-active-bg': '#1e293b',
            'ui-sidebar-active-text': '#ffffff',
            'ui-sidebar-active-indicator': '#6366f1',
            'ui-sidebar-border': '#334155',
            'ui-sidebar-icon-shape': 'rounded',
            'ui-header-bg-mode': 'gradient',
            'ui-header-bg': '#1e293b',
            'ui-header-bg-end': '#0f172a',
            'ui-header-bg-angle': '90',
            'ui-header-bg-left': '#312e81',
            'ui-header-text': '#f1f5f9',
            'ui-header-text-muted': '#94a3b8',
            'ui-header-border': '#334155',
            'ui-header-bg-toggle': '#312e81',
            'ui-table-vertical-border': '1',
            'ui-table-sort-enabled': '1',
            'ui-table-header-bg': '#e0e7ff',
        },
    ),
];

/** Daftar preset untuk API modul konfigurasi-tampilan. */
export function listAppearancePresets(): FwAppearancePreset[] {
    return FW_APPEARANCE_PRESETS.map((p) => ({
        id: p.id,
        label: p.label,
        description: p.description,
        swatch: p.swatch,
        values: { ...p.values },
    }));
}

/** Cari preset by id. */
export function getAppearancePresetById(id: string): FwAppearancePreset | undefined {
    return FW_APPEARANCE_PRESETS.find((p) => p.id === id);
}
