/**
 * Loader Google Fonts aman untuk Font Family Aplikasi.
 *
 * Keamanan:
 * - Preset: URL tetap di whitelist.
 * - Kustom: hanya *nama* font (divalidasi); URL disusun di kode + divalidasi ulang.
 * - Tidak memakai @import / innerHTML / URL mentah dari user.
 */

import {
    buildGoogleFontsCss2Href,
    isAllowedGoogleFontsCssUrl,
    parseGoogleFontNameFromStack,
} from '~modules/_shared/fwGoogleFontFamily.ts';

/** id elemen <link> stylesheet Google Font yang dikelola aplikasi. */
export const FW_GOOGLE_FONT_LINK_ID = 'fw-google-font-stylesheet';

/**
 * Whitelist: nilai `--fw-font` (exact) → URL CSS Google Fonts tetap.
 * @type {Readonly<Record<string, Readonly<{ id: string, label: string, cssHref: string }>>>}
 */
export const FW_GOOGLE_FONT_BY_STACK = Object.freeze({
    "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif": Object.freeze({
        id: 'plus-jakarta-sans',
        label: 'Plus Jakarta Sans',
        cssHref:
            'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap',
    }),
    'Inter, system-ui, sans-serif': Object.freeze({
        id: 'inter',
        label: 'Inter',
        cssHref:
            'https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap',
    }),
    'Roboto, system-ui, sans-serif': Object.freeze({
        id: 'roboto',
        label: 'Roboto',
        cssHref:
            'https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400;0,500;0,700;1,400&display=swap',
    }),
    "'Open Sans', system-ui, sans-serif": Object.freeze({
        id: 'open-sans',
        label: 'Open Sans',
        cssHref:
            'https://fonts.googleapis.com/css2?family=Open+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap',
    }),
});

export { isAllowedGoogleFontsCssUrl, parseGoogleFontNameFromStack };

/**
 * Ambil href stylesheet untuk stack font (preset whitelist atau kustom tervalidasi).
 * @param {string|null|undefined} fontFamilyStack
 * @returns {string|null}
 */
export function resolveGoogleFontCssHref(fontFamilyStack) {
    const stack = String(fontFamilyStack ?? '').trim();
    if (!stack) {
        return null;
    }
    const entry = FW_GOOGLE_FONT_BY_STACK[stack];
    if (entry?.cssHref && isAllowedGoogleFontsCssUrl(entry.cssHref)) {
        return entry.cssHref;
    }
    const name = parseGoogleFontNameFromStack(stack);
    if (!name) {
        return null;
    }
    return buildGoogleFontsCss2Href(name);
}

/** Hapus <link> Google Font yang dikelola aplikasi. */
function removeManagedGoogleFontLink() {
    if (typeof document === 'undefined') {
        return;
    }
    const el = document.getElementById(FW_GOOGLE_FONT_LINK_ID);
    if (el) {
        el.remove();
    }
}

/**
 * Pastikan stylesheet Google Font sesuai stack `--fw-font`.
 * @param {string|null|undefined} fontFamilyStack
 */
export function ensureFwGoogleFontForFamily(fontFamilyStack) {
    if (typeof document === 'undefined') {
        return;
    }
    const href = resolveGoogleFontCssHref(fontFamilyStack);
    if (!href || !isAllowedGoogleFontsCssUrl(href)) {
        removeManagedGoogleFontLink();
        return;
    }

    let link = document.getElementById(FW_GOOGLE_FONT_LINK_ID);
    if (!link) {
        link = document.createElement('link');
        link.id = FW_GOOGLE_FONT_LINK_ID;
        link.rel = 'stylesheet';
        link.crossOrigin = 'anonymous';
        link.referrerPolicy = 'no-referrer';
        link.dataset.fwManaged = '1';
        document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== href) {
        link.setAttribute('href', href);
    }
}

/**
 * Terapkan Google Font dari map CSS variables appearance (`--fw-font`).
 * @param {Record<string, string>|null|undefined} cssVars
 */
export function ensureFwGoogleFontFromCssVars(cssVars) {
    if (!cssVars || typeof cssVars !== 'object') {
        return;
    }
    ensureFwGoogleFontForFamily(cssVars['--fw-font']);
}
