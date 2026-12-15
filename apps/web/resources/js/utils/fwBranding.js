/** Branding default bila boot / API belum tersedia. */
export const FW_BRANDING_DEFAULTS = {
    logo_app: '',
    logo_app_short: '',
    logo_login: '',
    logo_app_width: '40px',
    logo_app_height: '40px',
    logo_app_short_width: '36px',
    logo_app_short_height: '36px',
    logo_login_width: '40px',
    logo_login_height: '40px',
    logo_app_display: 'logo-text',
    logo_login_display: 'logo-text',
    app_display_name: '',
    favicon: '',
    login_bg: '',
    login_accent: '#1f4e9c',
    login_panel_bg: '#ffffff',
    login_tagline: '',
    login_support_title: 'Tim Dukungan',
    login_support_text: 'Ada kendala akses? Hubungi administrator sistem.',
    login_footer_url: 'https://www.ptkbi.com',
    login_footer_label: 'ptkbi.com',
    font_family: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
};

/** URL gambar logo branding (endpoint publik Node). */
export function brandLogoSrc(variant, cacheKey = '') {
    if (variant !== 'app' && variant !== 'app-short' && variant !== 'login') {
        return '';
    }
    const q = cacheKey !== '' && cacheKey != null ? `?v=${encodeURIComponent(String(cacheKey))}` : '';
    return `/api/branding/logo/${variant}${q}`;
}

/** URL favicon publik. */
export function brandFaviconSrc(cacheKey = '') {
    const q = cacheKey !== '' && cacheKey != null ? `?v=${encodeURIComponent(String(cacheKey))}` : '';
    return `/api/branding/favicon${q}`;
}

/** URL latar login kustom publik. */
export function brandLoginBgSrc(cacheKey = '') {
    const q = cacheKey !== '' && cacheKey != null ? `?v=${encodeURIComponent(String(cacheKey))}` : '';
    return `/api/branding/login-bg${q}`;
}

/** Normalisasi mode tampilan logo. */
export function normalizeLogoDisplayMode(value) {
    return String(value ?? 'logo-text').trim().toLowerCase() === 'logo-only' ? 'logo-only' : 'logo-text';
}

/** Apakah teks brand ditampilkan di samping logo. */
export function brandShowsText(displayMode) {
    return normalizeLogoDisplayMode(displayMode) !== 'logo-only';
}

/** Nama tampilan efektif: override meta atau fallback env/boot. */
export function resolveAppDisplayName(branding, fallbackName) {
    const override = String(branding?.app_display_name ?? '').trim();
    if (override) {
        return override;
    }
    const fb = String(fallbackName ?? '').trim();
    return fb || 'E-Proc KBI';
}

/** Normalisasi objek branding dari boot atau API publik. */
export function normalizeBranding(raw) {
    if (!raw || typeof raw !== 'object') {
        return { ...FW_BRANDING_DEFAULTS };
    }
    return {
        logo_app: String(raw.logo_app ?? '').trim(),
        logo_app_short: String(raw.logo_app_short ?? '').trim(),
        logo_login: String(raw.logo_login ?? '').trim(),
        logo_app_width: String(raw.logo_app_width ?? '40px').trim() || '40px',
        logo_app_height: String(raw.logo_app_height ?? '40px').trim() || '40px',
        logo_app_short_width: String(raw.logo_app_short_width ?? '36px').trim() || '36px',
        logo_app_short_height: String(raw.logo_app_short_height ?? '36px').trim() || '36px',
        logo_login_width: String(raw.logo_login_width ?? '40px').trim() || '40px',
        logo_login_height: String(raw.logo_login_height ?? '40px').trim() || '40px',
        logo_app_display: normalizeLogoDisplayMode(raw.logo_app_display),
        logo_login_display: normalizeLogoDisplayMode(raw.logo_login_display),
        app_display_name: String(raw.app_display_name ?? '').trim(),
        favicon: String(raw.favicon ?? '').trim(),
        login_bg: String(raw.login_bg ?? '').trim(),
        login_accent: ((a) => (!a || a.toLowerCase() === '#8a7ef0' ? FW_BRANDING_DEFAULTS.login_accent : a))(String(raw.login_accent ?? '').trim()),
        login_panel_bg: String(raw.login_panel_bg ?? '').trim() || FW_BRANDING_DEFAULTS.login_panel_bg,
        login_tagline: String(raw.login_tagline ?? '').trim(),
        login_support_title:
            String(raw.login_support_title ?? '').trim() || FW_BRANDING_DEFAULTS.login_support_title,
        login_support_text:
            String(raw.login_support_text ?? '').trim() || FW_BRANDING_DEFAULTS.login_support_text,
        login_footer_url:
            String(raw.login_footer_url ?? '').trim() || FW_BRANDING_DEFAULTS.login_footer_url,
        login_footer_label:
            String(raw.login_footer_label ?? '').trim() || FW_BRANDING_DEFAULTS.login_footer_label,
        font_family: String(raw.font_family ?? '').trim() || FW_BRANDING_DEFAULTS.font_family,
    };
}

/**
 * Terapkan judul dokumen + favicon dari branding boot/login.
 *
 * @param {ReturnType<typeof normalizeBranding>} branding
 * @param {string} fallbackAppName
 */
export function applyDocumentBranding(branding, fallbackAppName = 'E-Proc KBI') {
    if (typeof document === 'undefined') {
        return;
    }
    const name = resolveAppDisplayName(branding, fallbackAppName);
    if (name) {
        document.title = name;
    }

    const favPath = String(branding?.favicon ?? '').trim();
    const href = favPath ? brandFaviconSrc(favPath) : '';
    let link = document.querySelector('link[data-fw-favicon="1"]');
    if (!href) {
        if (link) {
            link.remove();
        }
        return;
    }
    if (!link) {
        link = document.createElement('link');
        link.setAttribute('data-fw-favicon', '1');
        link.rel = 'icon';
        document.head.appendChild(link);
    }
    link.href = href;
}
