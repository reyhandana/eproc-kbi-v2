/**
 * Fallback preset tema (mirror SSOT: apps/mod/_shared/fwAppearancePresets.ts).
 * Dipakai bila API belum mengembalikan `presets`.
 */

/** @typedef {{ id: string, label: string, description: string, swatch: string, values: Record<string, string> }} FwAppearancePreset */

/** @type {FwAppearancePreset[]} */
export const FW_APPEARANCE_PRESETS_FALLBACK = [
    {
        id: 'default-blue',
        label: 'Biru Standar',
        description: 'Tema default produk: sidebar gelap gradasi, aksen biru.',
        swatch: '#2563eb',
        values: {},
    },
    {
        id: 'light-office',
        label: 'Kantor Terang',
        description: 'Sidebar putih, area kerja terang.',
        swatch: '#f8fafc',
        values: {
            'ui-tw-primary': 'blue-600',
            'ui-sidebar-bg-mode': 'solid',
            'ui-sidebar-bg': '#ffffff',
            'ui-sidebar-text': '#181c32',
            'ui-header-bg-mode': 'solid',
            'ui-header-bg': '#ffffff',
            'ui-header-text': '#181c32',
        },
    },
    {
        id: 'emerald',
        label: 'Hijau Zamrud',
        description: 'Aksen hijau, sidebar gelap kehijauan.',
        swatch: '#059669',
        values: {
            'ui-tw-primary': 'emerald-600',
            'ui-sidebar-bg': '#064e3b',
            'ui-sidebar-bg-end': '#047857',
        },
    },
    {
        id: 'slate-minimal',
        label: 'Slate Minimal',
        description: 'Netral abu-abu, tampilan ringkas.',
        swatch: '#475569',
        values: {
            'ui-tw-primary': 'slate-700',
            'ui-sidebar-bg': '#f8fafc',
            'ui-header-bg': '#ffffff',
        },
    },
    {
        id: 'corporate-navy',
        label: 'Navy Korporat',
        description: 'Sidebar navy, aksen indigo.',
        swatch: '#1e3a8a',
        values: {
            'ui-tw-primary': 'indigo-600',
            'ui-sidebar-bg': '#0f172a',
            'ui-sidebar-bg-end': '#1e3a8a',
        },
    },
];
