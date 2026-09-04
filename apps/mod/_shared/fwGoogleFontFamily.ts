/**
 * Validasi & stack CSS Google Font (SSOT backend + web).
 *
 * Keamanan: user hanya boleh mengisi *nama* font; URL stylesheet
 * selalu disusun di kode dan divalidasi ulang sebelum dipakai.
 */

/** Meta key JSON array nama Google Font kustom (tersimpan di pilihan Select). */
export const FW_FONT_CUSTOM_LIST_META = 'ui-font-custom-list';

/** Batas entri daftar font kustom. */
export const FW_FONT_CUSTOM_LIST_MAX = 30;

/** Panjang nama font Google yang diizinkan. */
export const FW_GOOGLE_FONT_NAME_MIN = 2;
export const FW_GOOGLE_FONT_NAME_MAX = 64;

/** Host stylesheet Google Fonts. */
export const FW_GOOGLE_FONTS_CSS_HOST = 'fonts.googleapis.com';

/** Axis/weight tetap yang ditempel ke query family (bukan dari user). */
export const FW_GOOGLE_FONT_AXIS = 'ital,wght@0,400;0,500;0,600;0,700;1,400';

/**
 * Apakah string aman sebagai nama keluarga Google Font.
 * Huruf (unicode), angka, spasi, hyphen — tanpa URL/CSS injection.
 */
export function isSafeGoogleFontFamilyName(name: unknown): boolean {
    const n = String(name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
    if (n.length < FW_GOOGLE_FONT_NAME_MIN || n.length > FW_GOOGLE_FONT_NAME_MAX) {
        return false;
    }
    // Tolak kontrol / tanda yang dipakai di CSS / URL
    if (/[\u0000-\u001f\u007f"'`\\/;{}()<>@=]|:\/\//.test(n)) {
        return false;
    }
    if (/\s{2,}/.test(n) || /--/.test(n) || /^-|-$/.test(n)) {
        return false;
    }
    // Harus diawali & diakhiri huruf/angka unicode
    if (!/^[\p{L}\p{N}](?:[\p{L}\p{N} \-]*[\p{L}\p{N}])?$/u.test(n)) {
        return false;
    }
    const lower = n.toLowerCase();
    if (
        lower.includes('url(') ||
        lower.includes('expression') ||
        lower.includes('javascript') ||
        lower.includes('http')
    ) {
        return false;
    }
    return true;
}

/** Susun stack CSS aman untuk font kustom Google. */
export function buildCustomGoogleFontStack(name: unknown): string | null {
    const n = String(name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
    if (!isSafeGoogleFontFamilyName(n)) {
        return null;
    }
    return `'${n}', system-ui, sans-serif`;
}

/** Opsi Select untuk satu nama Google Font kustom. */
export function customGoogleFontSelectOption(name: unknown): {
    label: string;
    value: string;
    source: 'google';
} | null {
    const n = String(name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
    const stack = buildCustomGoogleFontStack(n);
    if (!stack) {
        return null;
    }
    return {
        label: `${n} (Google kustom)`,
        value: stack,
        source: 'google',
    };
}

/**
 * Parse daftar nama font kustom dari JSON fw_meta.
 * @returns nama unik yang lolos validasi (urutan terjaga)
 */
export function parseCustomGoogleFontList(raw: unknown): string[] {
    let arr: unknown[] = [];
    if (Array.isArray(raw)) {
        arr = raw;
    } else {
        const s = String(raw ?? '').trim();
        if (!s) {
            return [];
        }
        try {
            const parsed = JSON.parse(s) as unknown;
            if (Array.isArray(parsed)) {
                arr = parsed;
            }
        } catch {
            return [];
        }
    }
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of arr) {
        const n = String(item ?? '')
            .trim()
            .replace(/\s+/g, ' ');
        if (!isSafeGoogleFontFamilyName(n) || seen.has(n)) {
            continue;
        }
        seen.add(n);
        out.push(n);
        if (out.length >= FW_FONT_CUSTOM_LIST_MAX) {
            break;
        }
    }
    return out;
}

/** Serialisasi daftar nama font kustom ke JSON untuk fw_meta. */
export function serializeCustomGoogleFontList(names: unknown): string {
    return JSON.stringify(parseCustomGoogleFontList(names));
}

/**
 * Gabungkan nama baru ke daftar (paling atas), normalisasi & batasi jumlah.
 */
export function pushCustomGoogleFontList(rawList: unknown, name: unknown): string[] {
    const n = String(name ?? '')
        .trim()
        .replace(/\s+/g, ' ');
    if (!isSafeGoogleFontFamilyName(n)) {
        return parseCustomGoogleFontList(rawList);
    }
    const rest = parseCustomGoogleFontList(rawList).filter((x) => x !== n);
    return [n, ...rest].slice(0, FW_FONT_CUSTOM_LIST_MAX);
}

/**
 * Ekstrak nama Google Font dari stack CSS yang kita hasilkan / kenali.
 * Null untuk font sistem atau stack tidak dikenal.
 */
export function parseGoogleFontNameFromStack(stack: unknown): string | null {
    const s = String(stack ?? '').trim();
    if (!s) {
        return null;
    }
    // Font sistem — jangan load Google
    if (/^system-ui\b/i.test(s) || /^Georgia\b/i.test(s)) {
        return null;
    }
    // Kustom / Open Sans / Plus Jakarta: 'Name', system-ui, …
    const quoted = s.match(/^'([^']+)'\s*,\s*system-ui\b/i);
    if (quoted) {
        const name = quoted[1].trim().replace(/\s+/g, ' ');
        return isSafeGoogleFontFamilyName(name) ? name : null;
    }
    // Preset tanpa kutip: Inter, system-ui, sans-serif
    const bare = s.match(/^([A-Za-z][A-Za-z0-9]*(?: [A-Za-z0-9]+)*)\s*,\s*system-ui\b/);
    if (bare) {
        const name = bare[1].trim().replace(/\s+/g, ' ');
        return isSafeGoogleFontFamilyName(name) ? name : null;
    }
    return null;
}

/**
 * Bangun URL CSS2 Google Fonts dari nama yang sudah lolos validasi.
 * Tidak menerima URL dari pemanggil.
 */
export function buildGoogleFontsCss2Href(familyName: unknown): string | null {
    const name = String(familyName ?? '')
        .trim()
        .replace(/\s+/g, ' ');
    if (!isSafeGoogleFontFamilyName(name)) {
        return null;
    }
    const encodedFamily = encodeURIComponent(name).replace(/%20/g, '+');
    const href = `https://${FW_GOOGLE_FONTS_CSS_HOST}/css2?family=${encodedFamily}:${FW_GOOGLE_FONT_AXIS}&display=swap`;
    if (!isAllowedGoogleFontsCssUrl(href)) {
        return null;
    }
    return href;
}

/**
 * Validasi ketat URL stylesheet Google Fonts (cegah host/path asing).
 */
export function isAllowedGoogleFontsCssUrl(href: unknown): boolean {
    const raw = String(href ?? '').trim();
    if (!raw || raw.length > 512) {
        return false;
    }
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return false;
    }
    if (url.protocol !== 'https:') {
        return false;
    }
    if (url.username || url.password) {
        return false;
    }
    if (url.hostname !== FW_GOOGLE_FONTS_CSS_HOST) {
        return false;
    }
    if (url.pathname !== '/css2') {
        return false;
    }
    if (url.searchParams.get('display') !== 'swap') {
        return false;
    }
    const family = url.searchParams.get('family');
    if (!family) {
        return false;
    }
    const colon = family.indexOf(':');
    if (colon <= 0) {
        return false;
    }
    const famEnc = family.slice(0, colon);
    const axes = family.slice(colon + 1);
    // Axis hanya pola weight yang kita izinkan (digit / koma / titik-koma)
    if (!/^ital,wght@[0-9]+(?:,[0-9]+)*(?:;[0-9]+(?:,[0-9]+)*)*$/.test(axes)) {
        return false;
    }
    let decoded: string;
    try {
        decoded = decodeURIComponent(famEnc.replace(/\+/g, ' '));
    } catch {
        return false;
    }
    return isSafeGoogleFontFamilyName(decoded);
}
