import type { Knex } from 'knex';
import {
    buildCustomGoogleFontStack,
    FW_FONT_CUSTOM_LIST_META,
    isSafeGoogleFontFamilyName,
    parseGoogleFontNameFromStack,
} from './fwGoogleFontFamily.js';
import {
    FW_ACCENT_CATALOG_META,
    FW_ACCENT_META_DEFAULTS,
    FW_SOFT_ACCENT_ROLES,
    FW_SOFT_MODE_OPTIONS,
    catalogFromMetaValues,
    softMetaKey,
    softValuesFromMeta,
    type FwAccentCatalogEntry,
} from './fwAccentAppearance.js';
import {
    buildHeaderAppearanceCssVars,
    FW_HEADER_BG_ANGLE_OPTIONS,
    FW_HEADER_BG_MODE_META,
    FW_HEADER_BG_MODE_OPTIONS,
    FW_HEADER_COLOR_DEFAULTS,
} from './fwHeaderAppearance.js';
import {
    FW_HEADER_NEW_TAB_POSITION_META,
    FW_HEADER_NEW_TAB_POSITION_OPTIONS,
    FW_HEADER_TABS_DEFAULTS,
    FW_HEADER_TABS_KEEP_ALIVE_META,
    FW_HEADER_TABS_KEEP_ALIVE_OPTIONS,
    FW_HEADER_TABS_VISIBLE_META,
    FW_HEADER_TABS_VISIBLE_OPTIONS,
    coerceHeaderTabsVisible,
    headerTabsPrefsFromMetaValues,
    resolveTabsKeepAlive,
    type FwHeaderTabsPrefs,
} from './fwHeaderTabsAppearance.js';
import {
    buildSidebarAppearanceCssVars,
    FW_SIDEBAR_BG_ANGLE_OPTIONS,
    FW_SIDEBAR_BG_MODE_META,
    FW_SIDEBAR_BG_MODE_OPTIONS,
    FW_SIDEBAR_COLOR_DEFAULTS,
} from './fwSidebarAppearance.js';
import {
    FW_TW_THEME_DEFAULTS,
    FW_TW_THEME_KEYS,
    type FwTwTheme,
    htmlThemeDataAttributes,
    themeFromMetaValues,
    TW_TOKEN_OPTIONS,
    type TwTokenOption,
} from './fwTwAppearanceTokens.js';
import {
    FW_FORM_BORDER_STYLE_OPTIONS,
    FW_FORM_BORDER_WIDTH_OPTIONS,
    FW_FORM_BUTTON_SIZE_META,
    FW_FORM_BUTTON_SIZE_OPTIONS,
    FW_FORM_CONTROL_DENSITY_META,
    FW_FORM_CONTROL_DENSITY_OPTIONS,
    FW_FORM_CONTROL_RADIUS_META,
    FW_FORM_CONTROL_RADIUS_OPTIONS,
    FW_FORM_INPUT_SIZE_META,
    FW_FORM_INPUT_SIZE_OPTIONS,
    FW_FORM_STATES,
    FW_FORM_STATE_HINTS,
    FW_FORM_STATE_LABELS,
    FW_FORM_STYLE_META_DEFAULTS,
    formStateMetaKey,
    formStyleFromMetaValues,
    formStyleToCssVars,
    type FwFormStyleConfig,
} from './fwFormAppearance.js';
import {
    FW_TABLE_CELL_HEIGHT_META,
    FW_TABLE_CELL_HEIGHT_OPTIONS,
    FW_TABLE_FONT_SIZE_META,
    FW_TABLE_FONT_SIZE_OPTIONS,
    FW_TABLE_HEADER_BG_DARK_META,
    FW_TABLE_HEADER_BG_META,
    FW_TABLE_PAGE_SIZE_DEFAULT_META,
    FW_TABLE_PAGE_SIZE_DEFAULT_OPTIONS,
    FW_TABLE_PAGINATOR_VARIANT_META,
    FW_TABLE_PAGINATOR_VARIANT_OPTIONS,
    FW_TABLE_ROW_HOVER_META,
    FW_TABLE_ROW_HOVER_OPTIONS,
    FW_TABLE_SORT_ENABLED_META,
    FW_TABLE_SORT_ENABLED_OPTIONS,
    FW_TABLE_STRIPED_META,
    FW_TABLE_STRIPED_OPTIONS,
    FW_TABLE_STYLE_DEFAULTS,
    FW_TABLE_VERTICAL_BORDER_META,
    FW_TABLE_VERTICAL_BORDER_OPTIONS,
    tableStyleFromMetaValues,
    tableStyleToCssVars,
    type FwTableStyleConfig,
} from './fwTableAppearance.js';

export type { FwFormStyleConfig, FwHeaderTabsPrefs, FwTableStyleConfig };
export {
    FW_FORM_BUTTON_SIZE_META,
    FW_FORM_CONTROL_DENSITY_META,
    FW_FORM_CONTROL_RADIUS_META,
    FW_FORM_INPUT_SIZE_META,
    FW_FORM_STATES,
    formStateMetaKey,
    formStyleFromMetaValues,
    formStyleToCssVars,
    FW_HEADER_NEW_TAB_POSITION_META,
    FW_HEADER_TABS_KEEP_ALIVE_META,
    FW_HEADER_TABS_VISIBLE_META,
    FW_TABLE_CELL_HEIGHT_META,
    FW_TABLE_FONT_SIZE_META,
    FW_TABLE_HEADER_BG_DARK_META,
    FW_TABLE_HEADER_BG_META,
    FW_TABLE_PAGE_SIZE_DEFAULT_META,
    FW_TABLE_PAGINATOR_VARIANT_META,
    FW_TABLE_ROW_HOVER_META,
    FW_TABLE_SORT_ENABLED_META,
    FW_TABLE_SORT_ENABLED_OPTIONS,
    FW_TABLE_STRIPED_META,
    FW_TABLE_VERTICAL_BORDER_META,
    FW_TABLE_VERTICAL_BORDER_OPTIONS,
    headerTabsPrefsFromMetaValues,
    tableStyleFromMetaValues,
    tableStyleToCssVars,
};

/** meta_key bentuk ikon menu sidebar (global, bukan per modul). */
export const FW_SIDEBAR_ICON_SHAPE_META_KEY = 'ui-sidebar-icon-shape';

/** Opsi bentuk ikon sidebar (form konfigurasi). */
export const FW_SIDEBAR_ICON_SHAPE_OPTIONS = [
    { label: 'Polos', value: 'plain' },
    { label: 'Lingkaran (border)', value: 'circle' },
    { label: 'Kotak lembut (border)', value: 'rounded' },
];

/** Satu field konfigurasi tampilan (disimpan di fw_meta.meta_key). */
export type FwAppearanceField = {
    meta_key: string;
    label: string;
    hint?: string;
    input: 'text' | 'font' | 'select' | 'tw_token' | 'color';
    css_var?: string;
    select_options?: TwTokenOption[];
    default_value: string;
    section:
        | 'semantic'
        | 'surface'
        | 'sidebar'
        | 'header'
        | 'typography'
        | 'table'
        | 'form'
        | 'branding'
        | 'global';
};

/** meta_key path logo aplikasi (sidebar/header) — disimpan di data/app/public/photo. */
export const FW_LOGO_APP_META_KEY = 'ui-logo-app';

/** meta_key path logo pendek (sidebar collapsed) — disimpan di data/app/public/photo. */
export const FW_LOGO_APP_SHORT_META_KEY = 'ui-logo-app-short';

/** meta_key path logo halaman login — disimpan di data/app/public/photo. */
export const FW_LOGO_LOGIN_META_KEY = 'ui-logo-login';

/** meta_key path favicon browser. */
export const FW_FAVICON_META_KEY = 'ui-favicon';

/** meta_key path latar halaman login kustom. */
export const FW_LOGIN_BG_META_KEY = 'ui-login-bg';

/** meta_key nama tampilan aplikasi (kosong = pakai APP_NAME env). */
export const FW_APP_DISPLAY_NAME_META = 'ui-app-display-name';

/** meta_key aksen warna halaman login. */
export const FW_LOGIN_ACCENT_META = 'ui-login-accent';

/** meta_key latar kartu form login. */
export const FW_LOGIN_PANEL_BG_META = 'ui-login-panel-bg';

/** meta_key tagline / subtitle kartu login. */
export const FW_LOGIN_TAGLINE_META = 'ui-login-tagline';

/** meta_key judul blok dukungan di footer login. */
export const FW_LOGIN_SUPPORT_TITLE_META = 'ui-login-support-title';

/** meta_key teks dukungan di footer login. */
export const FW_LOGIN_SUPPORT_TEXT_META = 'ui-login-support-text';

/** meta_key URL tautan footer login. */
export const FW_LOGIN_FOOTER_URL_META = 'ui-login-footer-url';

/** meta_key label tautan footer login. */
export const FW_LOGIN_FOOTER_LABEL_META = 'ui-login-footer-label';

/** meta_key lebar logo aplikasi. */
export const FW_LOGO_APP_WIDTH_META = 'ui-logo-app-width';

/** meta_key tinggi logo aplikasi. */
export const FW_LOGO_APP_HEIGHT_META = 'ui-logo-app-height';

/** meta_key lebar logo pendek (sidebar collapsed). */
export const FW_LOGO_APP_SHORT_WIDTH_META = 'ui-logo-app-short-width';

/** meta_key tinggi logo pendek (sidebar collapsed). */
export const FW_LOGO_APP_SHORT_HEIGHT_META = 'ui-logo-app-short-height';

/** meta_key lebar logo login. */
export const FW_LOGO_LOGIN_WIDTH_META = 'ui-logo-login-width';

/** meta_key tinggi logo login. */
export const FW_LOGO_LOGIN_HEIGHT_META = 'ui-logo-login-height';

/** meta_key mode tampilan logo aplikasi (sidebar/header). */
export const FW_LOGO_APP_DISPLAY_META = 'ui-logo-app-display';

/** meta_key mode tampilan logo halaman login. */
export const FW_LOGO_LOGIN_DISPLAY_META = 'ui-logo-login-display';

/** Opsi tampilan logo: hanya gambar atau dengan teks brand. */
export const FW_LOGO_DISPLAY_OPTIONS = [
    { label: 'Logo + teks', value: 'logo-text' },
    { label: 'Logo saja', value: 'logo-only' },
];

/** Meta key path aset branding yang dikelola lewat upload. */
export const FW_BRANDING_PATH_META_KEYS = [
    FW_LOGO_APP_META_KEY,
    FW_LOGO_APP_SHORT_META_KEY,
    FW_LOGO_LOGIN_META_KEY,
    FW_FAVICON_META_KEY,
    FW_LOGIN_BG_META_KEY,
] as const;

/** Payload branding untuk boot / halaman login. */
export type FwBrandingBootPayload = {
    logo_app: string;
    logo_app_short: string;
    logo_login: string;
    logo_app_width: string;
    logo_app_height: string;
    logo_app_short_width: string;
    logo_app_short_height: string;
    logo_login_width: string;
    logo_login_height: string;
    logo_app_display: 'logo-text' | 'logo-only';
    logo_login_display: 'logo-text' | 'logo-only';
    app_display_name: string;
    favicon: string;
    login_bg: string;
    login_accent: string;
    login_panel_bg: string;
    login_tagline: string;
    login_support_title: string;
    login_support_text: string;
    login_footer_url: string;
    login_footer_label: string;
    /** Stack font dari ui-font-family (untuk halaman login publik). */
    font_family: string;
};

/** Normalisasi mode tampilan logo (logo saja vs logo + teks). */
export function normalizeLogoDisplayMode(value: unknown): 'logo-text' | 'logo-only' {
    return String(value ?? 'logo-text').trim().toLowerCase() === 'logo-only' ? 'logo-only' : 'logo-text';
}

/** Grup meta di fw_meta (kode_parent). */
export const FW_UI_APPEARANCE_GROUP_KODE = '900';

/** meta_key padding area konten modul (`.fw-content`). */
export const FW_CONTENT_PADDING_META = 'ui-content-padding';

/** Opsi padding konten modul (form konfigurasi). */
export const FW_CONTENT_PADDING_OPTIONS = [
    { label: 'Tanpa (0)', value: '0' },
    { label: 'Kompak (0.5rem)', value: '0.5rem' },
    { label: 'Normal (1rem)', value: '1rem' },
    { label: 'Luas (1.5rem)', value: '1.5rem' },
    { label: 'Sangat luas (2rem)', value: '2rem' },
];

/** meta_key radius sudut global (Card, Dialog, shell). */
export const FW_RADIUS_META = 'ui-radius';

/** Opsi radius global (form konfigurasi). */
export const FW_RADIUS_OPTIONS = [
    { label: 'Tajam (0)', value: '0' },
    { label: 'Kecil (6px)', value: '6px' },
    { label: 'Normal (10px)', value: '10px' },
    { label: 'Lunak (14px)', value: '14px' },
    { label: 'Membulat (16px)', value: '16px' },
];

/** meta_key tinggi bar header. */
export const FW_HEADER_HEIGHT_META = 'ui-header-height';

/** meta_key modul pembuka default sistem. Kosong = tetap pakai dashboard bila grup dan param10 kosong. */
export const FW_STARTUP_MODULE_META = 'ui-startup-module-id';

/** Opsi tinggi header (form konfigurasi). */
export const FW_HEADER_HEIGHT_OPTIONS = [
    { label: 'Ringkas (48px)', value: '48px' },
    { label: 'Normal (56px)', value: '56px' },
    { label: 'Luas (64px)', value: '64px' },
    { label: 'Sangat luas (72px)', value: '72px' },
];

/** meta_key tinggi footer shell. */
export const FW_FOOTER_HEIGHT_META = 'ui-footer-height';

/** Opsi tinggi footer (form konfigurasi). */
export const FW_FOOTER_HEIGHT_OPTIONS = [
    { label: 'Ringkas (32px)', value: '32px' },
    { label: 'Normal (40px)', value: '40px' },
    { label: 'Luas (48px)', value: '48px' },
];

/** meta_key lebar panel filter kanan. */
export const FW_FILTER_PANEL_WIDTH_META = 'ui-filter-panel-width';

/** Opsi lebar panel filter (form konfigurasi). */
export const FW_FILTER_PANEL_WIDTH_OPTIONS = [
    { label: 'Sempit (260px)', value: '260px' },
    { label: 'Normal (300px)', value: '300px' },
    { label: 'Lebar (340px)', value: '340px' },
    { label: 'Sangat lebar (380px)', value: '380px' },
];

/** meta_key bayangan sidebar (box-shadow). */
export const FW_SIDEBAR_SHADOW_META = 'ui-sidebar-shadow';

/** meta_key default tema organisasi (bila user belum memilih). */
export const FW_DEFAULT_THEME_MODE_META = 'ui-default-theme-mode';

/** Opsi default tema organisasi. */
export const FW_DEFAULT_THEME_MODE_OPTIONS = [
    { label: 'Terang (light)', value: 'light' },
    { label: 'Gelap (dark)', value: 'dark' },
    { label: 'Ikuti sistem', value: 'system' },
];

/** meta_key default layout menu organisasi (bila user belum set meta.menu_layout). */
export const FW_DEFAULT_MENU_LAYOUT_META = 'ui-default-menu-layout';

/** Opsi default layout menu. */
export const FW_DEFAULT_MENU_LAYOUT_OPTIONS = [
    { label: 'Vertikal (sidebar)', value: 'vertical' },
    { label: 'Horizontal (menu atas)', value: 'horizontal' },
];

/** Default organisasi dari meta (boot). */
export type FwUiDefaultsBootPayload = {
    theme_mode: 'light' | 'dark' | 'system';
    menu_layout: 'vertical' | 'horizontal';
};

/** Normalisasi default tema organisasi. */
export function normalizeDefaultThemeMode(value: unknown): 'light' | 'dark' | 'system' {
    const s = String(value ?? 'light').trim().toLowerCase();
    if (s === 'dark' || s === 'system') {
        return s;
    }
    return 'light';
}

/** Normalisasi default layout menu organisasi. */
export function normalizeDefaultMenuLayout(value: unknown): 'vertical' | 'horizontal' {
    return String(value ?? 'vertical').trim().toLowerCase() === 'horizontal' ? 'horizontal' : 'vertical';
}

/** Bangun payload default organisasi dari map meta. */
export function buildUiDefaultsBootPayload(
    valuesByKey: Record<string, string | null | undefined>,
): FwUiDefaultsBootPayload {
    return {
        theme_mode: normalizeDefaultThemeMode(valuesByKey[FW_DEFAULT_THEME_MODE_META]),
        menu_layout: normalizeDefaultMenuLayout(valuesByKey[FW_DEFAULT_MENU_LAYOUT_META]),
    };
}

/** Daftar field UI — SSOT. Warna = token Tailwind (`blue-600`, dll.). */
export const FW_APPEARANCE_FIELDS: FwAppearanceField[] = [
    {
        meta_key: FW_TW_THEME_KEYS.primary,
        label: 'Primary',
        hint: 'Aksen utama — tombol primary PrimeVue, indikator aktif menu',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.primary,
        section: 'semantic',
    },
    {
        meta_key: FW_TW_THEME_KEYS.secondary,
        label: 'Secondary',
        hint: 'Tombol severity secondary PrimeVue, ikon sidebar — bukan surface',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.secondary,
        section: 'semantic',
    },
    {
        meta_key: FW_TW_THEME_KEYS.success,
        label: 'Success',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.success,
        section: 'semantic',
    },
    {
        meta_key: FW_TW_THEME_KEYS.danger,
        label: 'Danger',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.danger,
        section: 'semantic',
    },
    {
        meta_key: FW_TW_THEME_KEYS.warn,
        label: 'Warn',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.warn,
        section: 'semantic',
    },
    {
        meta_key: FW_TW_THEME_KEYS.info,
        label: 'Info',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.info,
        section: 'semantic',
    },
    ...FW_SOFT_ACCENT_ROLES.map((role) => ({
        meta_key: softMetaKey(role),
        label: `Soft — ${role.charAt(0).toUpperCase()}${role.slice(1)}`,
        hint: 'Latar lembut dari aksen (highlight, badge soft). Kosong = otomatis dari warna solid.',
        input: 'select' as const,
        select_options: FW_SOFT_MODE_OPTIONS,
        default_value: FW_ACCENT_META_DEFAULTS[softMetaKey(role)],
        section: 'semantic' as const,
    })),
    {
        meta_key: FW_ACCENT_CATALOG_META,
        label: 'Katalog aksen kustom',
        hint: 'JSON daftar aksen tambahan (dikelola lewat UI, jangan edit manual kecuali perlu).',
        input: 'text',
        default_value: FW_ACCENT_META_DEFAULTS[FW_ACCENT_CATALOG_META],
        section: 'semantic',
    },
    {
        meta_key: FW_TW_THEME_KEYS.surface,
        label: 'Surface (latar)',
        hint: 'Area utama & kartu — bukan sidebar',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.surface,
        section: 'surface',
    },
    {
        meta_key: FW_TW_THEME_KEYS.surfaceMuted,
        label: 'Surface muted',
        hint: 'Latar area utama (halaman modul)',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.surfaceMuted,
        section: 'surface',
    },
    {
        meta_key: FW_TW_THEME_KEYS.border,
        label: 'Border',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.border,
        section: 'surface',
    },
    {
        meta_key: FW_TW_THEME_KEYS.text,
        label: 'Text',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.text,
        section: 'surface',
    },
    {
        meta_key: FW_TW_THEME_KEYS.textMuted,
        label: 'Text muted',
        input: 'tw_token',
        select_options: TW_TOKEN_OPTIONS,
        default_value: FW_TW_THEME_DEFAULTS.textMuted,
        section: 'surface',
    },
    {
        meta_key: FW_SIDEBAR_BG_MODE_META,
        label: 'Latar Sidebar',
        hint: 'Datar atau gradasi — terpisah dari warna latar aplikasi',
        input: 'select',
        select_options: FW_SIDEBAR_BG_MODE_OPTIONS,
        default_value: FW_SIDEBAR_COLOR_DEFAULTS[FW_SIDEBAR_BG_MODE_META],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-bg',
        label: 'Warna Awal',
        hint: 'Warna datar, atau awal gradasi',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-bg'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-bg-end',
        label: 'Warna Akhir',
        hint: 'Hanya dipakai jika mode Gradasi',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-bg-end'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-bg-angle',
        label: 'Arah Gradasi',
        input: 'select',
        select_options: FW_SIDEBAR_BG_ANGLE_OPTIONS,
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-bg-angle'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-width',
        label: 'Lebar Sidebar',
        hint: 'Contoh: 265px',
        input: 'text',
        css_var: '--fw-sidebar-width',
        default_value: '265px',
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-collapsed-width',
        label: 'Lebar Sidebar (Ringkas)',
        hint: 'Contoh: 75px',
        input: 'text',
        css_var: '--fw-sidebar-collapsed-width',
        default_value: '75px',
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-icon-size',
        label: 'Ukuran Ikon Menu',
        hint: 'Contoh: 1.125rem atau 18px',
        input: 'text',
        css_var: '--fw-sidebar-icon-size',
        default_value: '1.125rem',
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-font-size',
        label: 'Ukuran Font Menu',
        hint: 'Contoh: 13px',
        input: 'text',
        css_var: '--fw-sidebar-font-size',
        default_value: '13px',
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-border',
        label: 'Warna Garis Tepi Sidebar',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-border'],
        section: 'sidebar',
    },
    {
        meta_key: FW_SIDEBAR_SHADOW_META,
        label: 'Bayangan Sidebar (Box-shadow)',
        hint: 'Contoh: 0 0 28px 0 rgba(82, 63, 105, 0.05) — tulis none untuk tanpa bayangan',
        input: 'text',
        css_var: '--fw-sidebar-shadow',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS[FW_SIDEBAR_SHADOW_META],
        section: 'sidebar',
    },
    {
        meta_key: FW_SIDEBAR_ICON_SHAPE_META_KEY,
        label: 'Bentuk Ikon Menu Sidebar',
        hint: 'Seragam untuk semua item menu.',
        input: 'select',
        select_options: FW_SIDEBAR_ICON_SHAPE_OPTIONS,
        default_value: 'plain',
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-text',
        label: 'Teks menu sidebar',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-text'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-text-muted',
        label: 'Teks sekunder sidebar',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-text-muted'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-icon',
        label: 'Ikon menu (biasa)',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-icon'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-icon-active',
        label: 'Ikon menu (aktif)',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-icon-active'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-hover',
        label: 'Latar hover menu',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-hover'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-active-bg',
        label: 'Latar item aktif',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-active-bg'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-active-text',
        label: 'Teks item aktif',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-active-text'],
        section: 'sidebar',
    },
    {
        meta_key: 'ui-sidebar-active-indicator',
        label: 'Garis indikator aktif',
        input: 'color',
        default_value: FW_SIDEBAR_COLOR_DEFAULTS['ui-sidebar-active-indicator'],
        section: 'sidebar',
    },
    {
        meta_key: FW_HEADER_BG_MODE_META,
        label: 'Latar Header (Bar Atas)',
        hint: 'Datar atau gradasi — terpisah dari token Surface',
        input: 'select',
        select_options: FW_HEADER_BG_MODE_OPTIONS,
        default_value: FW_HEADER_COLOR_DEFAULTS[FW_HEADER_BG_MODE_META],
        section: 'header',
    },
    {
        meta_key: 'ui-header-bg',
        label: 'Warna Awal',
        hint: 'Bar header utama; awal gradasi bila mode Gradasi',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-bg'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-bg-end',
        label: 'Warna Akhir',
        hint: 'Hanya dipakai jika mode Gradasi',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-bg-end'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-bg-angle',
        label: 'Arah Gradasi Header',
        input: 'select',
        select_options: FW_HEADER_BG_ANGLE_OPTIONS,
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-bg-angle'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-bg-left',
        label: 'Latar Area Brand',
        hint: 'Strip logo / menu horizontal',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-bg-left'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-text',
        label: 'Teks Header',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-text'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-text-muted',
        label: 'Teks Sekunder Header',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-text-muted'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-border',
        label: 'Garis Tepi Header',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-border'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-bg-toggle',
        label: 'Latar Tombol Toggle Menu',
        input: 'color',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-bg-toggle'],
        section: 'header',
    },
    {
        meta_key: 'ui-header-shadow',
        label: 'Bayangan Header (Box-shadow)',
        hint: 'Contoh: 0 1px 3px rgba(0,0,0,0.04)',
        input: 'text',
        default_value: FW_HEADER_COLOR_DEFAULTS['ui-header-shadow'],
        section: 'header',
    },
    {
        meta_key: FW_HEADER_HEIGHT_META,
        label: 'Tinggi Header',
        hint: 'Tinggi bar atas (logo, aksi, tab modul)',
        input: 'select',
        select_options: FW_HEADER_HEIGHT_OPTIONS,
        css_var: '--fw-header-height',
        default_value: '56px',
        section: 'header',
    },
    {
        meta_key: FW_HEADER_TABS_VISIBLE_META,
        label: 'Strip Tab Modul',
        hint: 'Jika disembunyikan, gunakan tombol daftar tab di sebelah notifikasi',
        input: 'select',
        select_options: FW_HEADER_TABS_VISIBLE_OPTIONS,
        default_value: FW_HEADER_TABS_DEFAULTS[FW_HEADER_TABS_VISIBLE_META],
        section: 'header',
    },
    {
        meta_key: FW_HEADER_NEW_TAB_POSITION_META,
        label: 'Posisi Tab Modul Baru',
        hint: 'Saat membuka menu/modul baru di area tab',
        input: 'select',
        select_options: FW_HEADER_NEW_TAB_POSITION_OPTIONS,
        default_value: FW_HEADER_TABS_DEFAULTS[FW_HEADER_NEW_TAB_POSITION_META],
        section: 'header',
    },
    {
        meta_key: FW_HEADER_TABS_KEEP_ALIVE_META,
        label: 'Simpan State Tab Modul',
        hint: 'Hanya berlaku jika strip tab modul ditampilkan. Jika strip disembunyikan, state tab otomatis nonaktif',
        input: 'select',
        select_options: FW_HEADER_TABS_KEEP_ALIVE_OPTIONS,
        default_value: FW_HEADER_TABS_DEFAULTS[FW_HEADER_TABS_KEEP_ALIVE_META],
        section: 'header',
    },
    {
        meta_key: FW_STARTUP_MODULE_META,
        label: 'Modul pembuka (default sistem)',
        hint: 'Dipakai hanya jika modul pembuka grup dan First Load pengguna kosong. Kosongkan agar tetap membuka Dashboard.',
        input: 'text',
        default_value: '',
        section: 'header',
    },
    {
        meta_key: 'ui-font-family',
        label: 'Font Family Aplikasi',
        input: 'font',
        css_var: '--fw-font',
        default_value: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        section: 'typography',
    },
    {
        meta_key: FW_FONT_CUSTOM_LIST_META,
        label: 'Daftar Google Font kustom',
        hint: 'JSON array nama font — dikelola UI, tidak ditampilkan sebagai field terpisah',
        input: 'text',
        default_value: '[]',
        section: 'typography',
    },
    {
        meta_key: 'ui-font-size-app',
        label: 'Ukuran Font Dasar Aplikasi',
        hint: 'Contoh: 14px',
        input: 'text',
        css_var: '--fw-font-size-base',
        default_value: '14px',
        section: 'typography',
    },
    {
        meta_key: 'ui-font-size-md',
        label: 'Ukuran Font Modul (Medium)',
        hint: 'Contoh: 13px',
        input: 'text',
        css_var: '--fw-font-size-md',
        default_value: '13px',
        section: 'typography',
    },
    {
        meta_key: FW_CONTENT_PADDING_META,
        label: 'Padding Area Modul',
        hint: 'Jarak tepi area konten (di luar isi modul) saat tab modul terbuka',
        input: 'select',
        select_options: FW_CONTENT_PADDING_OPTIONS,
        css_var: '--fw-content-padding',
        default_value: '1rem',
        section: 'typography',
    },
    {
        meta_key: FW_RADIUS_META,
        label: 'Radius Sudut Global',
        hint: 'Card, dialog, dan elemen shell — mengalahkan data-style setelah diterapkan',
        input: 'select',
        select_options: FW_RADIUS_OPTIONS,
        css_var: '--fw-radius',
        default_value: '10px',
        section: 'global',
    },
    {
        meta_key: FW_FOOTER_HEIGHT_META,
        label: 'Tinggi Footer',
        hint: 'Tinggi bilah footer bawah shell',
        input: 'select',
        select_options: FW_FOOTER_HEIGHT_OPTIONS,
        css_var: '--fw-footer-height',
        default_value: '40px',
        section: 'global',
    },
    {
        meta_key: FW_FILTER_PANEL_WIDTH_META,
        label: 'Lebar Panel Filter',
        hint: 'Drawer / panel filter kanan (AppFilterPanel)',
        input: 'select',
        select_options: FW_FILTER_PANEL_WIDTH_OPTIONS,
        css_var: '--fw-filter-panel-width',
        default_value: '300px',
        section: 'global',
    },
    {
        meta_key: FW_DEFAULT_THEME_MODE_META,
        label: 'Default tema (organisasi)',
        hint: 'Dipakai hanya jika pengguna belum pernah memilih terang/gelap sendiri',
        input: 'select',
        select_options: FW_DEFAULT_THEME_MODE_OPTIONS,
        default_value: 'light',
        section: 'global',
    },
    {
        meta_key: FW_DEFAULT_MENU_LAYOUT_META,
        label: 'Default layout menu (organisasi)',
        hint: 'Dipakai jika profil pengguna belum mengatur layout menu',
        input: 'select',
        select_options: FW_DEFAULT_MENU_LAYOUT_OPTIONS,
        default_value: 'vertical',
        section: 'global',
    },
    {
        meta_key: FW_TABLE_VERTICAL_BORDER_META,
        label: 'Garis tabel',
        hint: 'Horizontal saja (modern) atau grid penuh dengan garis vertikal antarkolom',
        input: 'select',
        select_options: FW_TABLE_VERTICAL_BORDER_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_VERTICAL_BORDER_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_SORT_ENABLED_META,
        label: 'Sorting kolom',
        hint: 'Global: aktifkan fitur sort. Per kolom: atribut sortable pada Column / AppColumn',
        input: 'select',
        select_options: FW_TABLE_SORT_ENABLED_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_SORT_ENABLED_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_HEADER_BG_META,
        label: 'Warna latar header tabel',
        hint: 'Baris judul kolom di AppTable (mode terang)',
        input: 'color',
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_HEADER_BG_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_HEADER_BG_DARK_META,
        label: 'Warna header tabel (gelap)',
        hint: 'Kosong = mengikuti latar permukaan gelap aplikasi',
        input: 'color',
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_HEADER_BG_DARK_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_STRIPED_META,
        label: 'Zebra baris tabel',
        hint: 'Selang-seling warna latar baris di AppTable',
        input: 'select',
        select_options: FW_TABLE_STRIPED_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_STRIPED_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_ROW_HOVER_META,
        label: 'Hover baris tabel',
        hint: 'Sorot baris saat kursor di atasnya',
        input: 'select',
        select_options: FW_TABLE_ROW_HOVER_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_ROW_HOVER_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_FONT_SIZE_META,
        label: 'Ukuran font tabel',
        hint: 'Kosong = mengikuti ukuran font body aplikasi',
        input: 'select',
        select_options: FW_TABLE_FONT_SIZE_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_FONT_SIZE_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_PAGINATOR_VARIANT_META,
        label: 'Variasi paginasi',
        hint: 'Gaya default AppPaginatorBar di modul',
        input: 'select',
        select_options: FW_TABLE_PAGINATOR_VARIANT_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_PAGINATOR_VARIANT_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_PAGE_SIZE_DEFAULT_META,
        label: 'Default baris per halaman',
        hint: 'Nilai awal untuk modul yang memakai useFwTablePagination',
        input: 'select',
        select_options: FW_TABLE_PAGE_SIZE_DEFAULT_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_PAGE_SIZE_DEFAULT_META],
        section: 'table',
    },
    {
        meta_key: FW_TABLE_CELL_HEIGHT_META,
        label: 'Tinggi sel',
        hint: 'Tinggi baris isi tabel (AppTable)',
        input: 'select',
        select_options: FW_TABLE_CELL_HEIGHT_OPTIONS,
        default_value: FW_TABLE_STYLE_DEFAULTS[FW_TABLE_CELL_HEIGHT_META],
        section: 'table',
    },
    {
        meta_key: FW_FORM_CONTROL_RADIUS_META,
        label: 'Radius sudut kontrol',
        hint: 'Bentuk sudut input dan button — serasi untuk semua kontrol form',
        input: 'select',
        select_options: FW_FORM_CONTROL_RADIUS_OPTIONS,
        default_value: FW_FORM_STYLE_META_DEFAULTS[FW_FORM_CONTROL_RADIUS_META],
        section: 'form',
    },
    {
        meta_key: FW_FORM_CONTROL_DENSITY_META,
        label: 'Densitas kontrol',
        hint: 'Ukuran switch dan checkbox (tidak mengubah padding input teks)',
        input: 'select',
        select_options: FW_FORM_CONTROL_DENSITY_OPTIONS,
        default_value: FW_FORM_STYLE_META_DEFAULTS[FW_FORM_CONTROL_DENSITY_META],
        section: 'form',
    },
    {
        meta_key: FW_FORM_INPUT_SIZE_META,
        label: 'Ukuran Input',
        hint: 'Skala visual input/select/textarea (prop size small/normal/large ikut skala ini)',
        input: 'select',
        select_options: FW_FORM_INPUT_SIZE_OPTIONS,
        default_value: FW_FORM_STYLE_META_DEFAULTS[FW_FORM_INPUT_SIZE_META],
        section: 'form',
    },
    {
        meta_key: FW_FORM_BUTTON_SIZE_META,
        label: 'Ukuran Button',
        hint: 'Skala visual semua Button (prop size small/normal/large ikut skala ini)',
        input: 'select',
        select_options: FW_FORM_BUTTON_SIZE_OPTIONS,
        default_value: FW_FORM_STYLE_META_DEFAULTS[FW_FORM_BUTTON_SIZE_META],
        section: 'form',
    },
    ...FW_FORM_STATES.flatMap((state) => {
        const label = FW_FORM_STATE_LABELS[state];
        const hint = FW_FORM_STATE_HINTS[state];
        return [
            {
                meta_key: formStateMetaKey(state, 'border-width'),
                label: `${label} — ketebalan border`,
                hint,
                input: 'select' as const,
                select_options: FW_FORM_BORDER_WIDTH_OPTIONS,
                default_value: FW_FORM_STYLE_META_DEFAULTS[formStateMetaKey(state, 'border-width')],
                section: 'form' as const,
            },
            {
                meta_key: formStateMetaKey(state, 'border-style'),
                label: `${label} — gaya garis border`,
                input: 'select' as const,
                select_options: FW_FORM_BORDER_STYLE_OPTIONS,
                default_value: FW_FORM_STYLE_META_DEFAULTS[formStateMetaKey(state, 'border-style')],
                section: 'form' as const,
            },
            {
                meta_key: formStateMetaKey(state, 'border-color'),
                label: `${label} — warna border`,
                hint:
                    state === 'focus'
                        ? 'Kosong = mengikuti token Primary (mode terang)'
                        : 'Kosong = mengikuti token Border tema (mode terang)',
                input: 'color' as const,
                default_value: '',
                section: 'form' as const,
            },
            {
                meta_key: formStateMetaKey(state, 'bg'),
                label: `${label} — latar`,
                hint:
                    state === 'disabled'
                        ? 'Kosong = mengikuti token Surface muted (mode terang)'
                        : state === 'readonly'
                          ? 'Kosong = sama dengan latar normal / Surface'
                          : 'Kosong = mengikuti token Surface (mode terang)',
                input: 'color' as const,
                default_value: '',
                section: 'form' as const,
            },
        ];
    }),
    {
        meta_key: FW_APP_DISPLAY_NAME_META,
        label: 'Nama tampilan aplikasi',
        hint: 'Kosong = memakai nama dari konfigurasi server (APP_NAME)',
        input: 'text',
        default_value: '',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_APP_DISPLAY_META,
        label: 'Tampilan logo aplikasi',
        hint: 'Logo saja atau logo dengan nama aplikasi di sampingnya',
        input: 'select',
        select_options: FW_LOGO_DISPLAY_OPTIONS,
        default_value: 'logo-text',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_LOGIN_DISPLAY_META,
        label: 'Tampilan logo login',
        hint: 'Logo saja atau logo dengan nama aplikasi di sampingnya',
        input: 'select',
        select_options: FW_LOGO_DISPLAY_OPTIONS,
        default_value: 'logo-text',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_APP_WIDTH_META,
        label: 'Lebar logo aplikasi',
        hint: 'Logo sidebar dan header (mis. 40px)',
        input: 'text',
        default_value: '40px',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_APP_HEIGHT_META,
        label: 'Tinggi logo aplikasi',
        hint: 'Logo sidebar dan header (mis. 40px)',
        input: 'text',
        default_value: '40px',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_APP_SHORT_WIDTH_META,
        label: 'Lebar logo pendek',
        hint: 'Logo saat sidebar dilipat / collapsed (mis. 36px)',
        input: 'text',
        default_value: '36px',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_APP_SHORT_HEIGHT_META,
        label: 'Tinggi logo pendek',
        hint: 'Logo saat sidebar dilipat / collapsed (mis. 36px)',
        input: 'text',
        default_value: '36px',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_LOGIN_WIDTH_META,
        label: 'Lebar logo login',
        hint: 'Logo di halaman login (mis. 40px)',
        input: 'text',
        default_value: '40px',
        section: 'branding',
    },
    {
        meta_key: FW_LOGO_LOGIN_HEIGHT_META,
        label: 'Tinggi logo login',
        hint: 'Logo di halaman login (mis. 40px)',
        input: 'text',
        default_value: '40px',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_ACCENT_META,
        label: 'Aksen halaman login',
        hint: 'Tombol masuk, tautan, dan highlight captcha',
        input: 'color',
        default_value: '#8a7ef0',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_PANEL_BG_META,
        label: 'Latar kartu login',
        hint: 'Warna panel formulir masuk',
        input: 'color',
        default_value: '#ffffff',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_TAGLINE_META,
        label: 'Tagline login',
        hint: 'Teks di bawah judul “Selamat datang kembali”. Kosong = deskripsi default aplikasi',
        input: 'text',
        default_value: '',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_SUPPORT_TITLE_META,
        label: 'Judul dukungan login',
        hint: 'Blok bantuan di footer halaman masuk',
        input: 'text',
        default_value: 'Tim Dukungan',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_SUPPORT_TEXT_META,
        label: 'Teks dukungan login',
        input: 'text',
        default_value: 'Ada kendala akses? Hubungi administrator sistem.',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_FOOTER_URL_META,
        label: 'URL tautan footer login',
        input: 'text',
        default_value: 'https://www.integra.id',
        section: 'branding',
    },
    {
        meta_key: FW_LOGIN_FOOTER_LABEL_META,
        label: 'Label tautan footer login',
        input: 'text',
        default_value: 'integra.id',
        section: 'branding',
    },
];

const META_KEYS = [
    ...FW_APPEARANCE_FIELDS.map((f) => f.meta_key),
    ...FW_BRANDING_PATH_META_KEYS,
];

/** Opsi font untuk Select di modul konfigurasi. */
export const FW_FONT_FAMILY_OPTIONS = [
    {
        label: 'Plus Jakarta Sans (Google · default)',
        value: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        source: 'google' as const,
    },
    {
        label: 'Inter (Google)',
        value: 'Inter, system-ui, sans-serif',
        source: 'google' as const,
    },
    {
        label: 'Roboto (Google)',
        value: 'Roboto, system-ui, sans-serif',
        source: 'google' as const,
    },
    {
        label: 'Open Sans (Google)',
        value: "'Open Sans', system-ui, sans-serif",
        source: 'google' as const,
    },
    {
        label: 'Segoe UI / System',
        value: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        source: 'system' as const,
    },
    {
        label: 'Georgia (serif)',
        value: "Georgia, 'Times New Roman', serif",
        source: 'system' as const,
    },
];

/** Set nilai font preset yang diizinkan. */
const FW_FONT_FAMILY_ALLOWED = new Set(FW_FONT_FAMILY_OPTIONS.map((o) => o.value));

/** Default stack font aplikasi. */
export const FW_FONT_FAMILY_DEFAULT = FW_FONT_FAMILY_OPTIONS[0].value;

/**
 * Normalisasi nilai Font Family — preset whitelist atau stack Google Font kustom aman.
 * @param {unknown} value
 */
export function normalizeAppearanceFontFamily(value: unknown): string {
    const stack = String(value ?? '').trim();
    if (FW_FONT_FAMILY_ALLOWED.has(stack)) {
        return stack;
    }
    // Stack kustom: 'Nama Font', system-ui, sans-serif
    const fromStack = parseGoogleFontNameFromStack(stack);
    if (fromStack) {
        return buildCustomGoogleFontStack(fromStack) ?? FW_FONT_FAMILY_DEFAULT;
    }
    // Nama mentah dari form (belum di-stack)
    if (isSafeGoogleFontFamilyName(stack)) {
        return buildCustomGoogleFontStack(stack) ?? FW_FONT_FAMILY_DEFAULT;
    }
    return FW_FONT_FAMILY_DEFAULT;
}

export type { FwTwTheme };
export { FW_TW_THEME_DEFAULTS, FW_TW_THEME_KEYS, htmlThemeDataAttributes, themeFromMetaValues };

/** Baris fw_meta untuk satu field. */
export type FwAppearanceFieldRow = FwAppearanceField & {
    meta_id: number | null;
    value: string;
};

/**
 * Map nilai meta_key → CSS custom properties (ukuran/font saja).
 */
export function appearanceValuesToCssVars(
    valuesByKey: Record<string, string | null | undefined>,
): Record<string, string> {
    const out: Record<string, string> = {
        ...buildSidebarAppearanceCssVars(valuesByKey),
        ...buildHeaderAppearanceCssVars(valuesByKey),
    };
    for (const field of FW_APPEARANCE_FIELDS) {
        if (!field.css_var) {
            continue;
        }
        const raw = valuesByKey[field.meta_key];
        let val = raw != null && String(raw).trim() !== '' ? String(raw).trim() : field.default_value;
        if (field.meta_key === 'ui-font-family') {
            val = normalizeAppearanceFontFamily(val);
        }
        if (val) {
            out[field.css_var] = val;
        }
    }
    return out;
}

/** Normalisasi nilai bentuk ikon sidebar. */
export function normalizeSidebarIconShape(value: unknown): 'plain' | 'circle' | 'rounded' {
    const s = String(value ?? 'plain').toLowerCase();
    if (s === 'circle' || s === 'rounded') {
        return s;
    }
    return 'plain';
}

export type FwAppearanceBootPayload = {
    css_vars: Record<string, string>;
    ui_tw_theme: FwTwTheme;
    ui_sidebar_icon_shape: 'plain' | 'circle' | 'rounded';
    ui_header_prefs: FwHeaderTabsPrefs;
    ui_table_style: FwTableStyleConfig;
    ui_form_style: FwFormStyleConfig;
    /** Soft per severity (nilai mentah: '', opacity, atau warna). */
    ui_soft: Record<string, string>;
    /** Katalog aksen kustom. */
    ui_accent_catalog: FwAccentCatalogEntry[];
    ui_branding: FwBrandingBootPayload;
    /** Default tema & layout menu organisasi. */
    ui_defaults: FwUiDefaultsBootPayload;
    /** module_id default sistem; kosong = tidak mengatur (dashboard tetap fallback). */
    ui_startup_module_id: string;
};

/** Bangun payload branding dari map meta_key. */
export function buildBrandingBootPayload(
    valuesByKey: Record<string, string | null | undefined>,
): FwBrandingBootPayload {
    const trim = (v: unknown) => String(v ?? '').trim();
    return {
        logo_app: trim(valuesByKey[FW_LOGO_APP_META_KEY]),
        logo_app_short: trim(valuesByKey[FW_LOGO_APP_SHORT_META_KEY]),
        logo_login: trim(valuesByKey[FW_LOGO_LOGIN_META_KEY]),
        logo_app_width: trim(valuesByKey[FW_LOGO_APP_WIDTH_META]) || '40px',
        logo_app_height: trim(valuesByKey[FW_LOGO_APP_HEIGHT_META]) || '40px',
        logo_app_short_width: trim(valuesByKey[FW_LOGO_APP_SHORT_WIDTH_META]) || '36px',
        logo_app_short_height: trim(valuesByKey[FW_LOGO_APP_SHORT_HEIGHT_META]) || '36px',
        logo_login_width: trim(valuesByKey[FW_LOGO_LOGIN_WIDTH_META]) || '40px',
        logo_login_height: trim(valuesByKey[FW_LOGO_LOGIN_HEIGHT_META]) || '40px',
        logo_app_display: normalizeLogoDisplayMode(valuesByKey[FW_LOGO_APP_DISPLAY_META]),
        logo_login_display: normalizeLogoDisplayMode(valuesByKey[FW_LOGO_LOGIN_DISPLAY_META]),
        app_display_name: trim(valuesByKey[FW_APP_DISPLAY_NAME_META]),
        favicon: trim(valuesByKey[FW_FAVICON_META_KEY]),
        login_bg: trim(valuesByKey[FW_LOGIN_BG_META_KEY]),
        login_accent: trim(valuesByKey[FW_LOGIN_ACCENT_META]) || '#8a7ef0',
        login_panel_bg: trim(valuesByKey[FW_LOGIN_PANEL_BG_META]) || '#ffffff',
        login_tagline: trim(valuesByKey[FW_LOGIN_TAGLINE_META]),
        login_support_title: trim(valuesByKey[FW_LOGIN_SUPPORT_TITLE_META]) || 'Tim Dukungan',
        login_support_text:
            trim(valuesByKey[FW_LOGIN_SUPPORT_TEXT_META]) ||
            'Ada kendala akses? Hubungi administrator sistem.',
        login_footer_url: trim(valuesByKey[FW_LOGIN_FOOTER_URL_META]) || 'https://www.integra.id',
        login_footer_label: trim(valuesByKey[FW_LOGIN_FOOTER_LABEL_META]) || 'integra.id',
        font_family: normalizeAppearanceFontFamily(valuesByKey['ui-font-family']),
    };
}

/** Nama tampilan efektif: override meta atau fallback env/boot. */
export function resolveAppDisplayName(
    branding: Pick<FwBrandingBootPayload, 'app_display_name'> | null | undefined,
    fallbackName: string,
): string {
    const override = String(branding?.app_display_name ?? '').trim();
    if (override) {
        return override;
    }
    const fb = String(fallbackName ?? '').trim();
    return fb || 'Integra';
}

/**
 * Payload tampilan untuk boot / setelah simpan konfigurasi.
 */
export function buildAppearanceBootPayload(
    valuesByKey: Record<string, string | null | undefined>,
): FwAppearanceBootPayload {
    const ui_table_style = tableStyleFromMetaValues(valuesByKey);
    const ui_form_style = formStyleFromMetaValues(valuesByKey);
    const ui_header_prefs = headerTabsPrefsFromMetaValues(valuesByKey);
    ui_header_prefs.tabsVisible = coerceHeaderTabsVisible(ui_header_prefs.tabsVisible);
    ui_header_prefs.tabsKeepAlive = resolveTabsKeepAlive(
        ui_header_prefs.tabsKeepAlive,
        ui_header_prefs.tabsVisible,
    );
    return {
        css_vars: {
            ...appearanceValuesToCssVars(valuesByKey),
            ...tableStyleToCssVars(ui_table_style),
            ...formStyleToCssVars(ui_form_style),
        },
        ui_tw_theme: themeFromMetaValues(valuesByKey),
        ui_sidebar_icon_shape: normalizeSidebarIconShape(
            valuesByKey[FW_SIDEBAR_ICON_SHAPE_META_KEY],
        ),
        ui_header_prefs,
        ui_table_style,
        ui_form_style,
        ui_soft: softValuesFromMeta(valuesByKey),
        ui_accent_catalog: catalogFromMetaValues(valuesByKey),
        ui_branding: buildBrandingBootPayload(valuesByKey),
        ui_defaults: buildUiDefaultsBootPayload(valuesByKey),
        ui_startup_module_id: String(valuesByKey[FW_STARTUP_MODULE_META] ?? '').trim(),
    };
}

export async function loadAppearanceCssVars(knex: Knex): Promise<Record<string, string>> {
    const values = await loadAppearanceValuesByKey(knex);
    return appearanceValuesToCssVars(values);
}

export async function loadAppearanceBootPayload(knex: Knex): Promise<FwAppearanceBootPayload> {
    const values = await loadAppearanceValuesByKey(knex);
    return buildAppearanceBootPayload(values);
}

export async function loadAppearanceValuesByKey(knex: Knex): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    for (const f of FW_APPEARANCE_FIELDS) {
        map[f.meta_key] = f.default_value;
    }

    try {
        const hasTable = await knex.schema.hasTable('fw_meta');
        if (!hasTable) {
            return map;
        }

        const rows = (await knex('fw_meta')
            .where({ aktif: 1, is_item: 1 })
            .whereIn('meta_key', META_KEYS)
            .select('meta_key', 'meta_value')) as { meta_key: string; meta_value: string | null }[];

        for (const row of rows) {
            if (row.meta_key && row.meta_value != null && String(row.meta_value).trim() !== '') {
                map[row.meta_key] = String(row.meta_value).trim();
            }
        }
    } catch {
        /* tabel belum ada */
    }

    return map;
}

export async function listAppearanceConfigRows(knex: Knex): Promise<FwAppearanceFieldRow[]> {
    const values = await loadAppearanceValuesByKey(knex);

    let ids: Record<string, number> = {};
    try {
        const hasTable = await knex.schema.hasTable('fw_meta');
        if (hasTable) {
            const rows = (await knex('fw_meta')
                .whereIn('meta_key', META_KEYS)
                .select('meta_key', 'meta_id')) as { meta_key: string; meta_id: number }[];
            ids = Object.fromEntries(rows.map((r) => [r.meta_key, r.meta_id]));
        }
    } catch {
        /* ignore */
    }

    return FW_APPEARANCE_FIELDS.map((field) => ({
        ...field,
        meta_id: ids[field.meta_key] ?? null,
        value: values[field.meta_key] ?? field.default_value,
    }));
}
