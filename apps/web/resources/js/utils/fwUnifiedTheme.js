/**
 * Satu penerapan tema: token fw_meta → CSS shell (--fw-*) + Tailwind (data-fw-tw-*) + PrimeVue Lara.
 */
import { palette, updatePreset, updatePrimaryPalette, updateSurfacePalette } from '@primeuix/themes';
import { applyTwThemeDataAttributes, FW_TW_THEME_DEFAULTS } from '@/utils/fwTwAppearance';
import { hexToRgba, LARA_PRIMITIVE, twTokenToColorFamily, twTokenToHex, twTokenToShade } from '@/utils/fwThemeResolve';
import {
    FW_FORM_BUTTON_SIZE_TOKENS,
    FW_FORM_DENSITY_CHECKBOX,
    FW_FORM_DENSITY_TOGGLESWITCH,
    FW_FORM_INPUT_SIZE_TOKENS,
    FW_FORM_RADIUS_CSS,
    formStyleToCssVars,
    normalizeFormStyle,
} from '@/utils/fwFormAppearance';
import { accentCatalogToCssVars, softAccentToCssVars } from '@/utils/fwAccentAppearance';
import { ensureFwGoogleFontFromCssVars } from '@/utils/fwGoogleFontLoader';

/** @param {Record<string, string>} theme */
function mergeTheme(theme) {
    return { ...FW_TW_THEME_DEFAULTS, ...(theme && typeof theme === 'object' ? theme : {}) };
}

/**
 * Variabel --fw-* (sidebar, header, modul) dari token tema yang sama.
 *
 * @param {Record<string, string>} theme
 * @param {{ soft?: Record<string, string>, catalog?: Array<{ id: string, token: string, soft?: string }> }} [accentOpts]
 * @returns {Record<string, string>}
 */
export function themeToFwColorCssVars(theme, accentOpts = {}) {
    const t = mergeTheme(theme);
    const primary = twTokenToHex(t.primary);
    const secondary = twTokenToHex(t.secondary);
    const success = twTokenToHex(t.success);
    const danger = twTokenToHex(t.danger);
    const warn = twTokenToHex(t.warn);
    const info = twTokenToHex(t.info);
    const surface = twTokenToHex(t.surface);
    const surfaceMuted = twTokenToHex(t.surfaceMuted);
    const border = twTokenToHex(t.border);
    const text = twTokenToHex(t.text);
    const textMuted = twTokenToHex(t.textMuted);

    return {
        '--fw-accent': primary,
        '--fw-secondary': secondary,
        '--fw-success': success,
        '--fw-danger': danger,
        '--fw-warn': warn,
        '--fw-info': info,
        '--fw-bg': surfaceMuted,
        '--fw-bg2': surface,
        '--fw-text': text,
        '--fw-text-muted': textMuted,
        '--fw-border': border,
        ...softAccentToCssVars(t, accentOpts.soft),
        ...accentCatalogToCssVars(accentOpts.catalog),
    };
}

/** @param {string} token */
function buildPrimePaletteFromToken(token) {
    return palette(twTokenToHex(token));
}

/**
 * Palet surface PrimeVue — jangan generate dari hex putih/sangat terang:
 * `palette('#ffffff')` membuat surface.300 ≈ putih, sehingga ToggleSwitch off
 * (dan kontrol lain yang memakai surface.300/400) menyatu dengan latar.
 *
 * @param {string} token
 */
function buildSurfacePaletteFromToken(token) {
    const t = String(token ?? '').trim();
    const shade = twTokenToShade(t);
    // white / shade sangat terang → pakai skala keluarga (slate, dll.) yang punya abu-abu nyata
    if (t === 'white' || t === 'black' || shade <= 100) {
        const family = twTokenToColorFamily(t);
        const scale = LARA_PRIMITIVE[family] ?? LARA_PRIMITIVE.slate ?? {};
        return {
            0: t === 'black' ? '#000000' : '#ffffff',
            ...scale,
        };
    }
    return palette(twTokenToHex(token));
}

/**
 * Semantic warna aksen (primary / secondary) dari token Tailwind.
 *
 * @param {string} token
 * @param {'primary'|'secondary'} prefix
 * @param {'light'|'dark'} mode
 */
function buildAccentSemantic(token, prefix, mode) {
    const shade = twTokenToShade(token);
    if (mode === 'light') {
        const hover = shade <= 100 ? Math.min(950, shade + 100) : Math.max(50, shade - 100);
        const active = shade >= 900 ? 950 : Math.min(950, shade + 100);
        return {
            color: `{${prefix}.${shade}}`,
            hoverColor: `{${prefix}.${hover}}`,
            activeColor: `{${prefix}.${active}}`,
            contrastColor: shade >= 500 ? '#ffffff' : twTokenToHex('slate-900'),
        };
    }
    const base = shade >= 500 ? Math.max(200, shade - 200) : shade;
    const hover = Math.max(50, base - 100);
    const active = Math.max(50, hover - 100);
    return {
        color: `{${prefix}.${base}}`,
        hoverColor: `{${prefix}.${hover}}`,
        activeColor: `{${prefix}.${active}}`,
        contrastColor: shade >= 500 ? twTokenToHex('slate-900') : '#ffffff',
    };
}

/** Override tombol PrimeVue: severity secondary → palet token ui-tw-secondary (bukan surface). */
function buildButtonSecondaryComponentTokens() {
    return {
        colorScheme: {
            light: {
                root: {
                    secondary: {
                        background: '{secondary.100}',
                        hoverBackground: '{secondary.200}',
                        activeBackground: '{secondary.300}',
                        borderColor: '{secondary.100}',
                        hoverBorderColor: '{secondary.200}',
                        activeBorderColor: '{secondary.300}',
                        color: '{secondary.700}',
                        hoverColor: '{secondary.800}',
                        activeColor: '{secondary.900}',
                        focusRing: { color: 'transparent', shadow: '0 0 0 0.2rem {secondary.200}' },
                    },
                },
                outlined: {
                    secondary: {
                        hoverBackground: '{secondary.50}',
                        activeBackground: '{secondary.100}',
                        borderColor: '{secondary.200}',
                        color: '{secondary.600}',
                    },
                },
                text: {
                    secondary: {
                        hoverBackground: '{secondary.100}',
                        activeBackground: '{secondary.200}',
                        color: '{secondary.600}',
                    },
                },
            },
            dark: {
                root: {
                    secondary: {
                        background: '{secondary.800}',
                        hoverBackground: '{secondary.700}',
                        activeBackground: '{secondary.600}',
                        borderColor: '{secondary.800}',
                        hoverBorderColor: '{secondary.700}',
                        activeBorderColor: '{secondary.600}',
                        color: '{secondary.300}',
                        hoverColor: '{secondary.200}',
                        activeColor: '{secondary.100}',
                        focusRing: {
                            color: 'transparent',
                            shadow: '0 0 0 0.2rem color-mix(in srgb, {secondary.300}, transparent 80%)',
                        },
                    },
                },
                outlined: {
                    secondary: {
                        hoverBackground: 'color-mix(in srgb, {secondary.400}, transparent 96%)',
                        activeBackground: 'color-mix(in srgb, {secondary.400}, transparent 84%)',
                        borderColor: '{secondary.700}',
                        color: '{secondary.400}',
                    },
                },
                text: {
                    secondary: {
                        hoverBackground: '{secondary.700}',
                        activeBackground: '{secondary.600}',
                        color: '{secondary.300}',
                    },
                },
            },
        },
    };
}

/**
 * Token sizing form & kontrol (radius + ukuran input + densitas switch/checkbox + ukuran button).
 *
 * @param {ReturnType<typeof normalizeFormStyle>} style
 */
function buildFormControlSizingTokens(style) {
    const input = FW_FORM_INPUT_SIZE_TOKENS[style.inputSize] ?? FW_FORM_INPUT_SIZE_TOKENS.normal;
    const toggle = FW_FORM_DENSITY_TOGGLESWITCH[style.density] ?? FW_FORM_DENSITY_TOGGLESWITCH.normal;
    const check = FW_FORM_DENSITY_CHECKBOX[style.density] ?? FW_FORM_DENSITY_CHECKBOX.normal;
    const radius = FW_FORM_RADIUS_CSS[style.radius] ?? FW_FORM_RADIUS_CSS.normal;
    const button =
        FW_FORM_BUTTON_SIZE_TOKENS[style.buttonSize] ?? FW_FORM_BUTTON_SIZE_TOKENS.normal;

    return {
        formField: {
            paddingX: input.paddingX,
            paddingY: input.paddingY,
            fontSize: input.fontSize,
            sm: {
                paddingX: input.sm.paddingX,
                paddingY: input.sm.paddingY,
                fontSize: input.sm.fontSize,
            },
            lg: {
                paddingX: input.lg.paddingX,
                paddingY: input.lg.paddingY,
                fontSize: input.lg.fontSize,
            },
            borderRadius: radius,
        },
        components: {
            button: {
                root: {
                    paddingX: button.paddingX,
                    paddingY: button.paddingY,
                    fontSize: button.fontSize,
                    gap: button.gap,
                    iconOnlyWidth: button.iconOnlyWidth,
                    sm: { ...button.sm },
                    lg: { ...button.lg },
                },
            },
            toggleswitch: {
                root: { width: toggle.width, height: toggle.height },
                handle: { size: toggle.handleSize },
            },
            checkbox: {
                root: {
                    width: check.size,
                    height: check.size,
                    sm: { width: check.smSize, height: check.smSize },
                },
            },
            radiobutton: {
                root: {
                    width: check.size,
                    height: check.size,
                    sm: { width: check.smSize, height: check.smSize },
                },
            },
        },
    };
}

/**
 * Semantic PrimeVue (light) — teks, konten, form mengikuti token yang sama.
 * Warna kustom form (ui_form_style) hanya diterapkan pada skema terang.
 *
 * @param {Record<string, string>} t
 * @param {ReturnType<typeof normalizeFormStyle>} formStyle
 */
function buildSemanticLight(t, formStyle) {
    const primary = twTokenToHex(t.primary);
    const text = twTokenToHex(t.text);
    const textMuted = twTokenToHex(t.textMuted);
    const surface = twTokenToHex(t.surface);
    const surfaceMuted = twTokenToHex(t.surfaceMuted);
    const border = twTokenToHex(t.border);
    /** Override warna form dari konfigurasi (null = ikuti token tema). */
    const fs = formStyle ?? normalizeFormStyle(null);

    return {
        primary: buildAccentSemantic(t.primary, 'primary', 'light'),
        secondary: buildAccentSemantic(t.secondary, 'secondary', 'light'),
        highlight: {
            background: hexToRgba(primary, 0.08),
            focusBackground: hexToRgba(primary, 0.14),
            color: primary,
            focusColor: primary,
        },
        focusRing: {
            shadow: `0 0 0 0.2rem ${hexToRgba(primary, 0.25)}`,
        },
        text: {
            color: text,
            hoverColor: text,
            mutedColor: textMuted,
            hoverMutedColor: textMuted,
        },
        content: {
            background: surface,
            hoverBackground: surfaceMuted,
            borderColor: border,
            color: text,
            hoverColor: text,
        },
        formField: {
            background: fs.normal.background ?? surface,
            disabledBackground: fs.disabled.background ?? surfaceMuted,
            disabledColor: textMuted,
            filledBackground: surfaceMuted,
            filledHoverBackground: surfaceMuted,
            filledFocusBackground: fs.focus.background ?? fs.normal.background ?? surface,
            borderColor: fs.normal.borderColor ?? border,
            hoverBorderColor: fs.focus.borderColor ?? primary,
            focusBorderColor: fs.focus.borderColor ?? primary,
            color: text,
            placeholderColor: textMuted,
            iconColor: textMuted,
            floatLabelColor: textMuted,
            floatLabelFocusColor: fs.focus.borderColor ?? primary,
            floatLabelActiveColor: textMuted,
        },
        list: {
            option: {
                focusBackground: surfaceMuted,
                selectedBackground: hexToRgba(primary, 0.1),
                selectedFocusBackground: hexToRgba(primary, 0.14),
                color: text,
                focusColor: text,
                selectedColor: primary,
                selectedFocusColor: primary,
            },
        },
        navigation: {
            item: {
                focusBackground: surfaceMuted,
                activeBackground: surfaceMuted,
                color: text,
                focusColor: text,
                activeColor: text,
                icon: {
                    color: textMuted,
                    focusColor: textMuted,
                    activeColor: primary,
                },
            },
        },
    };
}

/** Hex shade gelap dari keluarga token surface (mode dark). */
function darkSurfaceHex(surfaceToken) {
    const family = twTokenToColorFamily(surfaceToken);
    return LARA_PRIMITIVE[family]?.['900'] ?? LARA_PRIMITIVE.slate?.['900'] ?? '#0f172a';
}

/** Teks terang untuk mode gelap (keluarga token teks). */
function darkTextHex(textToken) {
    const family = twTokenToColorFamily(textToken);
    return LARA_PRIMITIVE[family]?.['50'] ?? '#f8fafc';
}

/** @param {Record<string, string>} t */
function buildSemanticDark(t) {
    const primary = twTokenToHex(t.primary);
    const text = darkTextHex(t.text);
    const textMuted = LARA_PRIMITIVE[twTokenToColorFamily(t.textMuted)]?.['400'] ?? '#94a3b8';
    const surface = darkSurfaceHex(t.surface);
    const surfaceMuted = LARA_PRIMITIVE[twTokenToColorFamily(t.surface)]?.['800'] ?? '#1e293b';
    const border = twTokenToHex(t.border);

    return {
        primary: buildAccentSemantic(t.primary, 'primary', 'dark'),
        secondary: buildAccentSemantic(t.secondary, 'secondary', 'dark'),
        text: {
            color: text,
            hoverColor: text,
            mutedColor: textMuted,
            hoverMutedColor: textMuted,
        },
        content: {
            background: surface,
            hoverBackground: surfaceMuted,
            borderColor: border,
            color: text,
            hoverColor: text,
        },
        formField: {
            background: surface,
            disabledBackground: surfaceMuted,
            disabledColor: textMuted,
            borderColor: border,
            hoverBorderColor: primary,
            focusBorderColor: primary,
            color: text,
            placeholderColor: textMuted,
        },
    };
}

const SEVERITY_PRIMITIVE = [
    { target: 'green', role: 'success' },
    { target: 'red', role: 'danger' },
    { target: 'orange', role: 'warn' },
    { target: 'sky', role: 'info' },
];

/**
 * PrimeVue Lara: palet + semantic dari token tema (+ konfigurasi form & kontrol).
 *
 * @param {Record<string, string>} theme
 * @param {Record<string, unknown>|null} [formStyle] ui_form_style dari boot / konfigurasi
 */
export function applyPrimeVueUnifiedTheme(theme, formStyle = null) {
    const t = mergeTheme(theme);
    /** Konfigurasi form ternormalisasi (default = perilaku tema tanpa override). */
    const fs = normalizeFormStyle(formStyle);
    const sizing = buildFormControlSizingTokens(fs);

    updatePrimaryPalette(buildPrimePaletteFromToken(t.primary));
    updateSurfacePalette(buildSurfacePaletteFromToken(t.surface));

    /** @type {Record<string, Record<string, string>>} */
    const primitive = {};
    for (const row of SEVERITY_PRIMITIVE) {
        primitive[row.target] = buildPrimePaletteFromToken(t[row.role]);
    }

    updatePreset({
        primitive,
        semantic: {
            secondary: buildPrimePaletteFromToken(t.secondary),
            formField: sizing.formField,
            colorScheme: {
                light: buildSemanticLight(t, fs),
                dark: buildSemanticDark(t),
            },
        },
        components: {
            button: {
                ...buildButtonSecondaryComponentTokens(),
                ...sizing.components.button,
            },
            toggleswitch: sizing.components.toggleswitch,
            checkbox: sizing.components.checkbox,
            radiobutton: sizing.components.radiobutton,
        },
    });
}

/**
 * Terapkan satu objek ui_tw_theme ke seluruh shell (Tailwind + --fw-* + PrimeVue Lara).
 *
 * @param {Record<string, string>} theme
 * @param {{ layoutCssVars?: Record<string, string>, formStyle?: Record<string, unknown>|null, soft?: Record<string, string>, catalog?: unknown[] }} [opts]
 */
export function applyUnifiedAppearanceTheme(theme, opts = {}) {
    const t = mergeTheme(theme);
    const root = document.documentElement;

    applyTwThemeDataAttributes(t);

    const colorVars = themeToFwColorCssVars(t, {
        soft: opts.soft,
        catalog: opts.catalog,
    });
    const layoutVars = opts.layoutCssVars ?? {};
    /** Token ukuran/padding form & button dari Konfigurasi Tampilan. */
    const formCssVars = formStyleToCssVars(opts.formStyle ?? null);
    for (const [key, val] of Object.entries({ ...colorVars, ...layoutVars, ...formCssVars })) {
        if (key.startsWith('--') && val != null && String(val).trim() !== '') {
            root.style.setProperty(key, String(val).trim());
        }
    }

    ensureFwGoogleFontFromCssVars(layoutVars);
    applyPrimeVueUnifiedTheme(t, opts.formStyle ?? null);
}
