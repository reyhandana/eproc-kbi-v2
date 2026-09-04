/**
 * Palet warna Tailwind (SSOT JSON) — dipakai frontend & generator CSS.
 */
import paletteDef from '~modules/_shared/fwTwColorPalette.json';

export const FW_TW_COLOR_PALETTE = paletteDef;

export const FW_TW_PALETTE_SHADES = [...paletteDef.shades];
export const FW_TW_PALETTE_FAMILIES = [...paletteDef.families];
export const FW_TW_PALETTE_EXTRAS = [...paletteDef.extras];

/** @param {string} token */
export function tokenSortIndex(token) {
    if (token === 'white') {
        return 0;
    }
    if (token === 'black') {
        return 1;
    }
    const matched = /^([a-z]+)-(\d+)$/.exec(token);
    if (!matched) {
        return 99999;
    }
    const familyIdx = FW_TW_PALETTE_FAMILIES.indexOf(matched[1]);
    const shadeIdx = FW_TW_PALETTE_SHADES.indexOf(Number(matched[2]));
    const fi = familyIdx < 0 ? 50 : familyIdx;
    const si = shadeIdx < 0 ? 0 : shadeIdx;
    return 100 + fi * 20 + si;
}

/** @param {string[]} keys */
export function sortTwTokenKeys(keys) {
    return [...keys].sort((a, b) => tokenSortIndex(a) - tokenSortIndex(b));
}

/** @returns {string[]} */
export function buildTwTokenKeys() {
    const keys = [...FW_TW_PALETTE_EXTRAS];
    for (const family of FW_TW_PALETTE_FAMILIES) {
        for (const shade of FW_TW_PALETTE_SHADES) {
            keys.push(`${family}-${shade}`);
        }
    }
    return sortTwTokenKeys(keys);
}
