import paletteDef from './fwTwColorPalette.json' with { type: 'json' };

export type TwColorPaletteDef = {
    extras: string[];
    families: string[];
    shades: number[];
};

export const FW_TW_COLOR_PALETTE: TwColorPaletteDef = paletteDef;

/** Urutan shade Tailwind standar. */
export const FW_TW_PALETTE_SHADES = [...FW_TW_COLOR_PALETTE.shades];

/** Keluarga warna (selaras palet default Tailwind + primitive PrimeUIX Lara). */
export const FW_TW_PALETTE_FAMILIES = [...FW_TW_COLOR_PALETTE.families];

/** Token khusus di luar skala family-shade. */
export const FW_TW_PALETTE_EXTRAS = [...FW_TW_COLOR_PALETTE.extras];

/**
 * Daftar semua token `blue-600`, `slate-100`, `white`, …
 */
export function buildTwTokenKeys(): string[] {
    const keys: string[] = [...FW_TW_PALETTE_EXTRAS];
    for (const family of FW_TW_PALETTE_FAMILIES) {
        for (const shade of FW_TW_PALETTE_SHADES) {
            keys.push(`${family}-${shade}`);
        }
    }
    return sortTwTokenKeys(keys);
}

/**
 * Indeks urutan untuk dropdown (keluarga → shade).
 */
export function tokenSortIndex(token: string): number {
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

/** Urutkan token untuk tampilan Select. */
export function sortTwTokenKeys(keys: string[]): string[] {
    return [...keys].sort((a, b) => tokenSortIndex(a) - tokenSortIndex(b));
}
