/**
 * Resolve token Tailwind → hex / family / shade (SSOT untuk tema unified).
 */
import laraBase from '@primeuix/themes/lara/base';
import { TW_TOKEN_BUNDLES } from '@/utils/fwTwAppearance';

/** Palet primitive preset Lara (resolve token → hex). */
/** @type {Record<string, Record<string, string>>} */
export const LARA_PRIMITIVE = laraBase.primitive ?? {};

/**
 * @param {string} token
 * @returns {string}
 */
export function twTokenToColorFamily(token) {
    const t = String(token ?? '').trim();
    if (!t) {
        return 'blue';
    }
    if (t === 'white' || t === 'black') {
        return 'slate';
    }
    const matched = /^([a-z]+)-(\d+)$/.exec(t);
    if (matched) {
        return matched[1];
    }
    if (Object.prototype.hasOwnProperty.call(TW_TOKEN_BUNDLES, t)) {
        return t === 'white' || t === 'black' ? 'slate' : t;
    }
    return 'blue';
}

/**
 * @param {string} token
 * @returns {number}
 */
export function twTokenToShade(token) {
    const t = String(token ?? '').trim();
    if (t === 'white') {
        return 50;
    }
    if (t === 'black') {
        return 950;
    }
    const matched = /^[a-z]+-(\d+)$/.exec(t);
    if (matched) {
        return Number(matched[1]);
    }
    return 500;
}

/**
 * @param {string} token
 * @returns {string}
 */
export function twTokenToHex(token) {
    const t = String(token ?? '').trim();
    if (t === 'white') {
        return '#ffffff';
    }
    if (t === 'black') {
        return '#000000';
    }
    const family = twTokenToColorFamily(t);
    const shade = twTokenToShade(t);
    const scale = LARA_PRIMITIVE[family];
    if (scale?.[String(shade)]) {
        return scale[String(shade)];
    }
    if (scale?.['500']) {
        return scale['500'];
    }
    return LARA_PRIMITIVE.blue?.['500'] ?? '#3b82f6';
}

/**
 * @param {string} hex
 * @param {number} alpha 0–1
 * @returns {string}
 */
/**
 * Style inline untuk kotak pratinjau warna (modul konfigurasi) — tidak bergantung class Tailwind dinamis.
 *
 * @param {string} [token]
 * @param {string} [fallback]
 * @returns {{ backgroundColor: string, borderColor: string }}
 */
export function twTokenSwatchStyle(token, fallback = 'blue-600') {
    const t = String(token ?? '').trim() || fallback;
    const hex = twTokenToHex(t);
    const shade = twTokenToShade(t);
    const isLight = t === 'white' || shade <= 200;
    return {
        backgroundColor: hex,
        borderColor: isLight ? '#cbd5e1' : hex,
    };
}

export function hexToRgba(hex, alpha) {
    let h = String(hex ?? '').trim().replace('#', '');
    if (h.length === 3) {
        h = h
            .split('')
            .map((c) => c + c)
            .join('');
    }
    if (h.length !== 6) {
        return `rgba(59, 130, 246, ${alpha})`;
    }
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
