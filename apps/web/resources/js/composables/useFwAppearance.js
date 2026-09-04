import { computed, nextTick } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { FW_TW_THEME_DEFAULTS, themeFromFormValues } from '@/utils/fwTwAppearance';
import { applyUnifiedAppearanceTheme } from '@/utils/fwUnifiedTheme';
import { ensureFwGoogleFontFromCssVars } from '@/utils/fwGoogleFontLoader';

/**
 * Terapkan CSS variables layout (ukuran/font).
 *
 * @param {Record<string, string>|null|undefined} cssVars
 */
export function applyFwAppearanceCssVars(cssVars) {
    if (!cssVars || typeof cssVars !== 'object') {
        return;
    }
    const root = document.documentElement;
    for (const [key, val] of Object.entries(cssVars)) {
        if (!key.startsWith('--') || val == null || String(val).trim() === '') {
            continue;
        }
        root.style.setProperty(key, String(val).trim());
    }
    ensureFwGoogleFontFromCssVars(cssVars);
}

/**
 * Satu pintu: tema warna + layout + style form + soft/katalog aksen.
 *
 * @param {{ ui_css_vars?: Record<string, string>, css_vars?: Record<string, string>, ui_tw_theme?: Record<string, string>, ui_form_style?: Record<string, unknown>, ui_soft?: Record<string, string>, ui_accent_catalog?: unknown[] }} payload
 */
export function applyFwAppearanceConfig(payload) {
    const layoutCssVars = payload?.ui_css_vars ?? payload?.css_vars ?? {};
    /** Konfigurasi form & kontrol (radius, densitas, border, latar per state). */
    const formStyle = payload?.ui_form_style ?? null;
    /** Soft per severity + katalog aksen kustom. */
    const soft = payload?.ui_soft ?? null;
    const catalog = payload?.ui_accent_catalog ?? null;
    let theme = { ...FW_TW_THEME_DEFAULTS };
    if (payload?.ui_tw_theme && typeof payload.ui_tw_theme === 'object') {
        theme = { ...theme, ...payload.ui_tw_theme };
    }

    // Load Google Font segera (sebelum nextTick) agar teks tidak FOUT lama
    ensureFwGoogleFontFromCssVars(layoutCssVars);

    void nextTick(() => {
        applyUnifiedAppearanceTheme(theme, { layoutCssVars, formStyle, soft, catalog });
    });
}

/**
 * @param {import('pinia').Store} authStore
 */
export function applyFwAppearanceFromAuthConfig(authStore) {
    applyFwAppearanceConfig({
        css_vars: authStore?.config?.ui_css_vars,
        ui_tw_theme: authStore?.config?.ui_tw_theme,
        ui_form_style: authStore?.config?.ui_form_style,
        ui_soft: authStore?.config?.ui_soft,
        ui_accent_catalog: authStore?.config?.ui_accent_catalog,
    });
}

/**
 * Tema aktif dari boot (untuk pratinjau di modul konfigurasi).
 */
export function useFwAppearanceTheme() {
    const auth = useAuthStore();
    const theme = computed(() => ({
        ...FW_TW_THEME_DEFAULTS,
        ...(auth.config?.ui_tw_theme ?? {}),
    }));
    return { theme };
}

export { themeFromFormValues };
