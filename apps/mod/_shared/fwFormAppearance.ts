/**
 * Konfigurasi tampilan form & kontrol (input, select, button, switch, checkbox).
 * Nilai disimpan di fw_meta (meta_key ui-form-*) — SSOT bersama frontend
 * apps/web/resources/js/utils/fwFormAppearance.js (mirror).
 *
 * Model: radius + densitas (switch/checkbox) + ukuran input + ukuran button
 * + satu set lengkap per state (normal / focus / readonly / disabled):
 * border width, style, color, background.
 */

/** meta_key: radius sudut input + button (preset bentuk). */
export const FW_FORM_CONTROL_RADIUS_META = 'ui-form-control-radius';

/** meta_key: densitas (dimensi) switch & checkbox. */
export const FW_FORM_CONTROL_DENSITY_META = 'ui-form-control-density';

/** meta_key: skala ukuran input/form field PrimeVue (small / normal / large). */
export const FW_FORM_INPUT_SIZE_META = 'ui-form-input-size';

/** meta_key: skala ukuran Button PrimeVue (small / normal / large). */
export const FW_FORM_BUTTON_SIZE_META = 'ui-form-button-size';

/** State input yang punya set style sendiri. */
export const FW_FORM_STATES = ['normal', 'focus', 'readonly', 'disabled'] as const;

export type FwFormState = (typeof FW_FORM_STATES)[number];

/** Label UI per state. */
export const FW_FORM_STATE_LABELS: Record<FwFormState, string> = {
    normal: 'Normal',
    focus: 'Focused',
    readonly: 'Readonly',
    disabled: 'Disabled',
};

/** Hint singkat per state. */
export const FW_FORM_STATE_HINTS: Record<FwFormState, string> = {
    normal: 'Tampilan input biasa (belum fokus / tidak readonly / aktif)',
    focus: 'Saat input mendapat fokus (klik / tab)',
    readonly: 'Saat input hanya-baca (readonly)',
    disabled: 'Saat input dinonaktifkan (disabled)',
};

/** Bangun meta_key untuk properti state (mis. ui-form-normal-border-width). */
export function formStateMetaKey(
    state: FwFormState,
    prop: 'border-width' | 'border-style' | 'border-color' | 'bg',
): string {
    return `ui-form-${state}-${prop}`;
}

/** Opsi radius sudut kontrol (form konfigurasi). */
export const FW_FORM_CONTROL_RADIUS_OPTIONS = [
    { label: 'Tajam (0)', value: 'sharp' },
    { label: 'Kecil (4px)', value: 'small' },
    { label: 'Normal (6px)', value: 'normal' },
    { label: 'Membulat (10px)', value: 'rounded' },
    { label: 'Bulat penuh (pill)', value: 'pill' },
];

/** Opsi densitas kontrol (form konfigurasi). */
export const FW_FORM_CONTROL_DENSITY_OPTIONS = [
    { label: 'Ringkas', value: 'compact' },
    { label: 'Normal', value: 'normal' },
    { label: 'Luas', value: 'comfortable' },
];

/** Opsi skala ukuran input / form field (form konfigurasi). */
export const FW_FORM_INPUT_SIZE_OPTIONS = [
    { label: 'Kecil (small)', value: 'small' },
    { label: 'Normal', value: 'normal' },
    { label: 'Besar (large)', value: 'large' },
];

/** Opsi skala ukuran Button (form konfigurasi). */
export const FW_FORM_BUTTON_SIZE_OPTIONS = [
    { label: 'Kecil (small)', value: 'small' },
    { label: 'Normal', value: 'normal' },
    { label: 'Besar (large)', value: 'large' },
];

/** Opsi ketebalan border input (form konfigurasi). */
export const FW_FORM_BORDER_WIDTH_OPTIONS = [
    { label: 'Tanpa border (0)', value: '0' },
    { label: 'Tipis (1px)', value: '1px' },
    { label: 'Sedang (1.5px)', value: '1.5px' },
    { label: 'Tebal (2px)', value: '2px' },
];

/** Opsi gaya garis border input (form konfigurasi). */
export const FW_FORM_BORDER_STYLE_OPTIONS = [
    { label: 'Solid', value: 'solid' },
    { label: 'Putus-putus (dashed)', value: 'dashed' },
];

export type FwFormControlRadius = 'sharp' | 'small' | 'normal' | 'rounded' | 'pill';
export type FwFormControlDensity = 'compact' | 'normal' | 'comfortable';
/** Skala visual input/form field (prop size=small/default/large ikut skala ini). */
export type FwFormInputSize = 'small' | 'normal' | 'large';
/** Skala visual Button (prop size=small/default/large ikut skala ini). */
export type FwFormButtonSize = 'small' | 'normal' | 'large';

/** Token sizing formField PrimeVue (default + sm + lg). */
export type FwFormInputSizeTokens = {
    paddingX: string;
    paddingY: string;
    fontSize: string;
    sm: {
        paddingX: string;
        paddingY: string;
        fontSize: string;
    };
    lg: {
        paddingX: string;
        paddingY: string;
        fontSize: string;
    };
};

/** Token sizing root Button PrimeVue (default + sm + lg). */
export type FwFormButtonSizeTokens = {
    paddingX: string;
    paddingY: string;
    fontSize: string;
    gap: string;
    iconOnlyWidth: string;
    sm: {
        paddingX: string;
        paddingY: string;
        fontSize: string;
        iconOnlyWidth: string;
    };
    lg: {
        paddingX: string;
        paddingY: string;
        fontSize: string;
        iconOnlyWidth: string;
    };
};

/** Satu set style untuk satu state input. */
export type FwFormStateStyle = {
    borderWidth: string;
    borderStyle: 'solid' | 'dashed';
    /** null = ikuti tema */
    borderColor: string | null;
    /** null = ikuti tema */
    background: string | null;
};

/** Konfigurasi form & kontrol untuk boot / penerapan tema. */
export type FwFormStyleConfig = {
    radius: FwFormControlRadius;
    density: FwFormControlDensity;
    inputSize: FwFormInputSize;
    buttonSize: FwFormButtonSize;
    normal: FwFormStateStyle;
    focus: FwFormStateStyle;
    readonly: FwFormStateStyle;
    disabled: FwFormStateStyle;
};

/** Default satu state (null warna = ikuti tema). */
export const FW_FORM_STATE_STYLE_DEFAULTS: FwFormStateStyle = {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: null,
    background: null,
};

/** Konfigurasi default (identik dengan tampilan tanpa override). */
export const FW_FORM_STYLE_DEFAULTS: FwFormStyleConfig = {
    radius: 'normal',
    density: 'normal',
    inputSize: 'normal',
    buttonSize: 'normal',
    normal: { ...FW_FORM_STATE_STYLE_DEFAULTS },
    focus: { ...FW_FORM_STATE_STYLE_DEFAULTS },
    readonly: { ...FW_FORM_STATE_STYLE_DEFAULTS },
    disabled: { ...FW_FORM_STATE_STYLE_DEFAULTS },
};

/**
 * Token formField per preset skala — diterapkan ke semantic PrimeVue `formField`
 * (default, `size="small"` → sm, `size="large"` → lg).
 */
export const FW_FORM_INPUT_SIZE_TOKENS: Record<FwFormInputSize, FwFormInputSizeTokens> = {
    small: {
        paddingX: '0.625rem',
        paddingY: '0.4rem',
        fontSize: '0.8125rem',
        sm: {
            paddingX: '0.5rem',
            paddingY: '0.3rem',
            fontSize: '0.75rem',
        },
        lg: {
            paddingX: '0.75rem',
            paddingY: '0.5rem',
            fontSize: '0.875rem',
        },
    },
    normal: {
        paddingX: '0.75rem',
        paddingY: '0.625rem',
        fontSize: '1rem',
        sm: {
            paddingX: '0.625rem',
            paddingY: '0.5rem',
            fontSize: '0.875rem',
        },
        lg: {
            paddingX: '0.875rem',
            paddingY: '0.75rem',
            fontSize: '1.125rem',
        },
    },
    large: {
        paddingX: '0.875rem',
        paddingY: '0.75rem',
        fontSize: '1.0625rem',
        sm: {
            paddingX: '0.75rem',
            paddingY: '0.625rem',
            fontSize: '0.9375rem',
        },
        lg: {
            paddingX: '1rem',
            paddingY: '0.875rem',
            fontSize: '1.1875rem',
        },
    },
};

/**
 * Token Button per preset skala — diterapkan ke komponent PrimeVue `button.root`
 * (default, `size="small"` → sm, `size="large"` → lg).
 */
export const FW_FORM_BUTTON_SIZE_TOKENS: Record<FwFormButtonSize, FwFormButtonSizeTokens> = {
    small: {
        paddingX: '0.625rem',
        paddingY: '0.35rem',
        fontSize: '0.8125rem',
        gap: '0.35rem',
        iconOnlyWidth: '2rem',
        sm: {
            paddingX: '0.5rem',
            paddingY: '0.25rem',
            fontSize: '0.75rem',
            iconOnlyWidth: '1.75rem',
        },
        lg: {
            paddingX: '0.75rem',
            paddingY: '0.45rem',
            fontSize: '0.875rem',
            iconOnlyWidth: '2.25rem',
        },
    },
    normal: {
        paddingX: '1rem',
        paddingY: '0.5rem',
        fontSize: '1rem',
        gap: '0.5rem',
        iconOnlyWidth: '2.75rem',
        sm: {
            paddingX: '0.625rem',
            paddingY: '0.375rem',
            fontSize: '0.875rem',
            iconOnlyWidth: '2.25rem',
        },
        lg: {
            paddingX: '1.25rem',
            paddingY: '0.625rem',
            fontSize: '1.125rem',
            iconOnlyWidth: '3.25rem',
        },
    },
    large: {
        paddingX: '1.25rem',
        paddingY: '0.7rem',
        fontSize: '1.0625rem',
        gap: '0.55rem',
        iconOnlyWidth: '3.25rem',
        sm: {
            paddingX: '0.875rem',
            paddingY: '0.5rem',
            fontSize: '0.9375rem',
            iconOnlyWidth: '2.75rem',
        },
        lg: {
            paddingX: '1.5rem',
            paddingY: '0.85rem',
            fontSize: '1.1875rem',
            iconOnlyWidth: '3.75rem',
        },
    },
};

/** Nilai default meta_key form & kontrol (kosong = ikuti tema). */
export const FW_FORM_STYLE_META_DEFAULTS: Record<string, string> = {
    [FW_FORM_CONTROL_RADIUS_META]: 'normal',
    [FW_FORM_CONTROL_DENSITY_META]: 'normal',
    [FW_FORM_INPUT_SIZE_META]: 'normal',
    [FW_FORM_BUTTON_SIZE_META]: 'normal',
    ...Object.fromEntries(
        FW_FORM_STATES.flatMap((state) => [
            [formStateMetaKey(state, 'border-width'), '1px'],
            [formStateMetaKey(state, 'border-style'), 'solid'],
            [formStateMetaKey(state, 'border-color'), ''],
            [formStateMetaKey(state, 'bg'), ''],
        ]),
    ),
};

/** Kunci legacy (versi awal) → dipetakan ke state normal / focus / dll. */
const LEGACY_META_FALLBACK: Record<string, string> = {
    [formStateMetaKey('normal', 'border-width')]: 'ui-form-border-width',
    [formStateMetaKey('normal', 'border-style')]: 'ui-form-border-style',
    [formStateMetaKey('normal', 'border-color')]: 'ui-form-border-color',
    [formStateMetaKey('normal', 'bg')]: 'ui-form-bg',
    [formStateMetaKey('focus', 'border-color')]: 'ui-form-focus-border-color',
    [formStateMetaKey('readonly', 'bg')]: 'ui-form-bg-readonly',
    [formStateMetaKey('disabled', 'bg')]: 'ui-form-bg-disabled',
};

/** Baca nilai meta: kunci baru dulu, lalu fallback legacy. */
function readMeta(
    valuesByKey: Record<string, string | null | undefined>,
    key: string,
): string | undefined {
    const raw = valuesByKey[key];
    if (raw != null && String(raw).trim() !== '') {
        return String(raw);
    }
    const legacy = LEGACY_META_FALLBACK[key];
    if (legacy) {
        const leg = valuesByKey[legacy];
        if (leg != null && String(leg).trim() !== '') {
            return String(leg);
        }
    }
    return undefined;
}

/** Normalisasi nilai radius kontrol. */
function resolveControlRadius(raw: unknown): FwFormControlRadius {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    if (s === 'sharp' || s === 'small' || s === 'rounded' || s === 'pill') {
        return s;
    }
    return 'normal';
}

/** Normalisasi nilai densitas kontrol. */
function resolveControlDensity(raw: unknown): FwFormControlDensity {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    if (s === 'compact' || s === 'comfortable') {
        return s;
    }
    return 'normal';
}

/** Normalisasi skala ukuran input / form field. */
function resolveInputSize(raw: unknown): FwFormInputSize {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    if (s === 'small' || s === 'large') {
        return s;
    }
    return 'normal';
}

/** Token sizing formField untuk preset yang dipilih. */
export function resolveInputSizeTokens(raw: unknown): FwFormInputSizeTokens {
    return FW_FORM_INPUT_SIZE_TOKENS[resolveInputSize(raw)];
}

/** Normalisasi skala ukuran Button. */
function resolveButtonSize(raw: unknown): FwFormButtonSize {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    if (s === 'small' || s === 'large') {
        return s;
    }
    return 'normal';
}

/** Token sizing Button untuk preset yang dipilih. */
export function resolveButtonSizeTokens(raw: unknown): FwFormButtonSizeTokens {
    return FW_FORM_BUTTON_SIZE_TOKENS[resolveButtonSize(raw)];
}

/** Normalisasi ketebalan border — CSS length atau 0. */
function resolveBorderWidth(raw: unknown): string {
    const s = String(raw ?? '1px').trim();
    if (s === '0') {
        return '0';
    }
    if (/^\d+(\.\d+)?(px|rem|em)$/.test(s)) {
        return s;
    }
    return '1px';
}

/** Normalisasi gaya border. */
function resolveBorderStyle(raw: unknown): 'solid' | 'dashed' {
    return String(raw ?? 'solid').trim().toLowerCase() === 'dashed' ? 'dashed' : 'solid';
}

/** Normalisasi warna opsional — string kosong menjadi null (ikuti tema). */
function resolveOptionalColor(raw: unknown): string | null {
    const s = String(raw ?? '').trim();
    return s === '' ? null : s;
}

/** Normalisasi satu state dari map meta. */
function resolveStateStyle(
    valuesByKey: Record<string, string | null | undefined>,
    state: FwFormState,
): FwFormStateStyle {
    return {
        borderWidth: resolveBorderWidth(
            readMeta(valuesByKey, formStateMetaKey(state, 'border-width')) ?? '1px',
        ),
        borderStyle: resolveBorderStyle(
            readMeta(valuesByKey, formStateMetaKey(state, 'border-style')) ?? 'solid',
        ),
        borderColor: resolveOptionalColor(
            readMeta(valuesByKey, formStateMetaKey(state, 'border-color')) ?? '',
        ),
        background: resolveOptionalColor(readMeta(valuesByKey, formStateMetaKey(state, 'bg')) ?? ''),
    };
}

/** Normalisasi nilai meta → konfigurasi form & kontrol. */
export function formStyleFromMetaValues(
    valuesByKey: Record<string, string | null | undefined>,
): FwFormStyleConfig {
    return {
        radius: resolveControlRadius(valuesByKey[FW_FORM_CONTROL_RADIUS_META]),
        density: resolveControlDensity(valuesByKey[FW_FORM_CONTROL_DENSITY_META]),
        inputSize: resolveInputSize(valuesByKey[FW_FORM_INPUT_SIZE_META]),
        buttonSize: resolveButtonSize(valuesByKey[FW_FORM_BUTTON_SIZE_META]),
        normal: resolveStateStyle(valuesByKey, 'normal'),
        focus: resolveStateStyle(valuesByKey, 'focus'),
        readonly: resolveStateStyle(valuesByKey, 'readonly'),
        disabled: resolveStateStyle(valuesByKey, 'disabled'),
    };
}

/**
 * CSS variables per state (border width/style/color/bg) —
 * dikonsumsi rule di themes/base.css. Warna kosong → inherit dari token PrimeVue.
 */
export function formStyleToCssVars(config: FwFormStyleConfig): Record<string, string> {
    const out: Record<string, string> = {};
    for (const state of FW_FORM_STATES) {
        const s = config[state];
        out[`--fw-form-${state}-border-width`] = s.borderWidth;
        out[`--fw-form-${state}-border-style`] = s.borderStyle;
        out[`--fw-form-${state}-border-color`] =
            s.borderColor || 'var(--p-form-field-border-color)';
        out[`--fw-form-${state}-bg`] = s.background || 'var(--p-form-field-background)';
    }
    // Alias fokus border color untuk float-label / hover via token PrimeVue
    out['--fw-form-focus-border-color'] =
        config.focus.borderColor || 'var(--p-primary-color)';
    // Readonly bg: fallback ke normal bila kosong
    out['--fw-form-readonly-bg'] =
        config.readonly.background ||
        config.normal.background ||
        'var(--p-form-field-background)';

    const input = FW_FORM_INPUT_SIZE_TOKENS[config.inputSize] ?? FW_FORM_INPUT_SIZE_TOKENS.normal;
    out['--fw-input-padding-x'] = input.paddingX;
    out['--fw-input-padding-y'] = input.paddingY;
    out['--fw-input-font-size'] = input.fontSize;
    out['--fw-input-sm-font-size'] = input.sm.fontSize;
    out['--fw-input-lg-font-size'] = input.lg.fontSize;

    const btn = FW_FORM_BUTTON_SIZE_TOKENS[config.buttonSize] ?? FW_FORM_BUTTON_SIZE_TOKENS.normal;
    out['--fw-button-padding-x'] = btn.paddingX;
    out['--fw-button-padding-y'] = btn.paddingY;
    out['--fw-button-font-size'] = btn.fontSize;
    out['--fw-button-sm-font-size'] = btn.sm.fontSize;
    out['--fw-button-lg-font-size'] = btn.lg.fontSize;
    out['--fw-button-gap'] = btn.gap;
    out['--fw-button-icon-only-width'] = btn.iconOnlyWidth;
    return out;
}
