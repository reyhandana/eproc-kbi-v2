/** Preferensi tab modul di bar header / area konten (fw_meta). */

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

export const FW_HEADER_TABS_DEFAULTS: Record<string, string> = {
    [FW_HEADER_TABS_VISIBLE_META]: '1',
    [FW_HEADER_NEW_TAB_POSITION_META]: 'right',
    [FW_HEADER_TABS_KEEP_ALIVE_META]: '0',
};

export type FwHeaderTabsPrefs = {
    tabsVisible: boolean;
    newTabPosition: 'left' | 'right';
    /**
     * Cache instance modul tab terbuka.
     * Hanya efektif jika strip tab tampil (`tabsVisible`); jika strip disembunyikan selalu false.
     */
    tabsKeepAlive: boolean;
};

/** Normalisasi flag boolean meta (keep-alive). Default nonaktif. */
export function coerceHeaderTabsFlag(value: unknown): boolean {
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

/** Normalisasi nilai tabsVisible (boolean, angka, string meta). Default tampil. */
export function coerceHeaderTabsVisible(value: unknown): boolean {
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
 * @param keepAliveRaw nilai meta / boot keep-alive
 * @param tabsVisible strip tab terlihat
 */
export function resolveTabsKeepAlive(keepAliveRaw: unknown, tabsVisible: boolean): boolean {
    return Boolean(tabsVisible) && coerceHeaderTabsFlag(keepAliveRaw);
}

/** Normalisasi preferensi tab dari nilai meta / boot. */
export function headerTabsPrefsFromMetaValues(
    valuesByKey: Record<string, string | null | undefined>,
): FwHeaderTabsPrefs {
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
