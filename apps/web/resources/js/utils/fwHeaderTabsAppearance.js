/** Preferensi tab modul — selaras apps/mod/_shared/fwHeaderTabsAppearance.ts */

export const FW_HEADER_TABS_VISIBLE_META = 'ui-header-tabs-visible';
export const FW_HEADER_NEW_TAB_POSITION_META = 'ui-header-new-tab-position';
export const FW_HEADER_TABS_KEEP_ALIVE_META = 'ui-header-tabs-keep-alive';

export const FW_HEADER_TABS_VISIBLE_OPTIONS = [
    { label: 'Tampilkan strip tab di atas konten', value: '1' },
    { label: 'Sembunyikan — daftar tab lewat tombol di header', value: '0' },
];

export const FW_HEADER_NEW_TAB_POSITION_OPTIONS = [
    { label: 'Di kanan (tab terakhir)', value: 'right' },
    { label: 'Di kiri (tab pertama)', value: 'left' },
];

export const FW_HEADER_TABS_KEEP_ALIVE_OPTIONS = [
    { label: 'Nonaktif — muat ulang saat pindah modul', value: '0' },
    { label: 'Aktif — simpan state tab terbuka', value: '1' },
];

export const FW_HEADER_TABS_DEFAULTS = {
    [FW_HEADER_TABS_VISIBLE_META]: '1',
    [FW_HEADER_NEW_TAB_POSITION_META]: 'right',
    [FW_HEADER_TABS_KEEP_ALIVE_META]: '0',
};

/** Fallback definisi field (UI + simpan) bila belum ada di fw_meta. */
export const FW_HEADER_TAB_FIELD_DEFS = [
    {
        meta_key: FW_HEADER_TABS_VISIBLE_META,
        label: 'Strip tab modul',
        hint: 'Jika disembunyikan, gunakan tombol daftar tab di sebelah notifikasi',
        input: 'select',
        select_options: FW_HEADER_TABS_VISIBLE_OPTIONS,
        default_value: '1',
    },
    {
        meta_key: FW_HEADER_NEW_TAB_POSITION_META,
        label: 'Posisi tab modul baru',
        hint: 'Saat membuka menu/modul baru di area tab',
        input: 'select',
        select_options: FW_HEADER_NEW_TAB_POSITION_OPTIONS,
        default_value: 'right',
    },
    {
        meta_key: FW_HEADER_TABS_KEEP_ALIVE_META,
        label: 'Simpan state tab modul',
        hint: 'Hanya berlaku jika strip tab modul ditampilkan. Jika strip disembunyikan, state tab otomatis nonaktif.',
        input: 'select',
        select_options: FW_HEADER_TABS_KEEP_ALIVE_OPTIONS,
        default_value: '0',
    },
];

/** Normalisasi flag boolean meta (keep-alive). Default nonaktif. */
export function coerceHeaderTabsFlag(value) {
    if (value === false || value === 0) {
        return false;
    }
    if (value === true || value === 1) {
        return true;
    }
    const s = String(value ?? '').trim().toLowerCase();
    if (s === '0' || s === 'false' || s === 'no' || s === 'off') {
        return false;
    }
    if (s === '1' || s === 'true' || s === 'yes' || s === 'on') {
        return true;
    }
    return false;
}

/** Normalisasi nilai tabsVisible dari boot (boolean, angka, string). Default tampil. */
export function coerceHeaderTabsVisible(value) {
    if (value === false || value === 0) {
        return false;
    }
    const s = String(value ?? '').trim().toLowerCase();
    if (s === '0' || s === 'false' || s === 'no' || s === 'off') {
        return false;
    }
    return true;
}

/**
 * Keep-alive hanya aktif bila strip tab tampil.
 * @param {*} keepAliveRaw
 * @param {boolean} tabsVisible
 */
export function resolveTabsKeepAlive(keepAliveRaw, tabsVisible) {
    return Boolean(tabsVisible) && coerceHeaderTabsFlag(keepAliveRaw);
}

/**
 * @param {Record<string, string|null|undefined>} valuesByKey
 * @returns {{ tabsVisible: boolean, newTabPosition: 'left'|'right', tabsKeepAlive: boolean }}
 */
export function headerTabsPrefsFromMetaValues(valuesByKey) {
    const visibleRaw =
        valuesByKey[FW_HEADER_TABS_VISIBLE_META] ?? FW_HEADER_TABS_DEFAULTS[FW_HEADER_TABS_VISIBLE_META];
    const posRaw =
        valuesByKey[FW_HEADER_NEW_TAB_POSITION_META] ??
        FW_HEADER_TABS_DEFAULTS[FW_HEADER_NEW_TAB_POSITION_META];
    const keepAliveRaw =
        valuesByKey[FW_HEADER_TABS_KEEP_ALIVE_META] ??
        FW_HEADER_TABS_DEFAULTS[FW_HEADER_TABS_KEEP_ALIVE_META];
    const pos = String(posRaw).trim().toLowerCase() === 'left' ? 'left' : 'right';
    const tabsVisible = String(visibleRaw).trim() !== '0';
    return {
        tabsVisible,
        newTabPosition: pos,
        tabsKeepAlive: resolveTabsKeepAlive(keepAliveRaw, tabsVisible),
    };
}

/**
 * @param {Record<string, unknown>|null|undefined} config
 */
export function headerTabsPrefsFromAuthConfig(config) {
    const fromBoot = config?.ui_header_prefs;
    if (fromBoot && typeof fromBoot === 'object') {
        const tabsVisible = coerceHeaderTabsVisible(fromBoot.tabsVisible);
        return {
            tabsVisible,
            newTabPosition: fromBoot.newTabPosition === 'left' ? 'left' : 'right',
            tabsKeepAlive: resolveTabsKeepAlive(fromBoot.tabsKeepAlive, tabsVisible),
        };
    }
    return headerTabsPrefsFromMetaValues({});
}
