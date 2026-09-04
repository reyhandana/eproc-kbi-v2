/** Default & normalisasi style form & kontrol (selaras apps/mod/_shared/fwFormAppearance.ts). */

export const FW_FORM_CONTROL_RADIUS_META = 'ui-form-control-radius';
export const FW_FORM_CONTROL_DENSITY_META = 'ui-form-control-density';
/** meta_key: skala ukuran input/form field PrimeVue (small / normal / large). */
export const FW_FORM_INPUT_SIZE_META = 'ui-form-input-size';
/** meta_key: skala ukuran Button PrimeVue (small / normal / large). */
export const FW_FORM_BUTTON_SIZE_META = 'ui-form-button-size';

/** State input yang punya set style sendiri. */
export const FW_FORM_STATES = ['normal', 'focus', 'readonly', 'disabled'];

/** Label UI per state. */
export const FW_FORM_STATE_LABELS = {
    normal: 'Normal',
    focus: 'Focused',
    readonly: 'Readonly',
    disabled: 'Disabled',
};

/** Hint singkat per state. */
export const FW_FORM_STATE_HINTS = {
    normal: 'Tampilan input biasa (belum fokus / tidak readonly / aktif)',
    focus: 'Saat input mendapat fokus (klik / tab)',
    readonly: 'Saat input hanya-baca (readonly)',
    disabled: 'Saat input dinonaktifkan (disabled)',
};

/** Bangun meta_key untuk properti state (mis. ui-form-normal-border-width). */
export function formStateMetaKey(state, prop) {
    return `ui-form-${state}-${prop}`;
}

/** Opsi ketebalan / gaya border (dipakai tiap state). */
export const FW_FORM_BORDER_WIDTH_OPTIONS = [
    { label: 'Tanpa border (0)', value: '0' },
    { label: 'Tipis (1px)', value: '1px' },
    { label: 'Sedang (1.5px)', value: '1.5px' },
    { label: 'Tebal (2px)', value: '2px' },
];

export const FW_FORM_BORDER_STYLE_OPTIONS = [
    { label: 'Solid', value: 'solid' },
    { label: 'Putus-putus (dashed)', value: 'dashed' },
];

/** Konfigurasi default — null warna = ikuti tema. */
export const FW_FORM_STATE_STYLE_DEFAULTS = {
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: null,
    background: null,
};

export const FW_FORM_STYLE_DEFAULTS = {
    radius: 'normal',
    density: 'normal',
    inputSize: 'normal',
    buttonSize: 'normal',
    normal: { ...FW_FORM_STATE_STYLE_DEFAULTS },
    focus: { ...FW_FORM_STATE_STYLE_DEFAULTS },
    readonly: { ...FW_FORM_STATE_STYLE_DEFAULTS },
    disabled: { ...FW_FORM_STATE_STYLE_DEFAULTS },
};

/** Nilai CSS radius per preset. */
export const FW_FORM_RADIUS_CSS = {
    sharp: '0',
    small: '4px',
    normal: '6px',
    rounded: '10px',
    pill: '9999px',
};

/** Padding formField per densitas (base + varian sm). */
export const FW_FORM_DENSITY_FORM_FIELD = {
    compact: {
        paddingX: '0.625rem',
        paddingY: '0.45rem',
        sm: { paddingX: '0.5rem', paddingY: '0.35rem' },
    },
    normal: {
        paddingX: '0.75rem',
        paddingY: '0.625rem',
        sm: { paddingX: '0.625rem', paddingY: '0.5rem' },
    },
    comfortable: {
        paddingX: '0.875rem',
        paddingY: '0.75rem',
        sm: { paddingX: '0.75rem', paddingY: '0.625rem' },
    },
};

/** Dimensi ToggleSwitch per densitas. */
export const FW_FORM_DENSITY_TOGGLESWITCH = {
    compact: { width: '2.5rem', height: '1.5rem', handleSize: '1rem' },
    normal: { width: '3rem', height: '1.75rem', handleSize: '1.25rem' },
    comfortable: { width: '3.25rem', height: '2rem', handleSize: '1.5rem' },
};

/** Ukuran Checkbox / RadioButton per densitas. */
export const FW_FORM_DENSITY_CHECKBOX = {
    compact: { size: '1.25rem', smSize: '1.125rem' },
    normal: { size: '1.5rem', smSize: '1.25rem' },
    comfortable: { size: '1.75rem', smSize: '1.5rem' },
};

/**
 * Token formField per preset skala — root / sm (size=small) / lg (size=large).
 * @type {Record<'small'|'normal'|'large', {
 *   paddingX: string, paddingY: string, fontSize: string,
 *   sm: { paddingX: string, paddingY: string, fontSize: string },
 *   lg: { paddingX: string, paddingY: string, fontSize: string },
 * }>}
 */
export const FW_FORM_INPUT_SIZE_TOKENS = {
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
 * Token Button per preset skala — root / sm (size=small) / lg (size=large).
 * @type {Record<'small'|'normal'|'large', {
 *   paddingX: string, paddingY: string, fontSize: string, gap: string, iconOnlyWidth: string,
 *   sm: { paddingX: string, paddingY: string, fontSize: string, iconOnlyWidth: string },
 *   lg: { paddingX: string, paddingY: string, fontSize: string, iconOnlyWidth: string },
 * }>}
 */
export const FW_FORM_BUTTON_SIZE_TOKENS = {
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

/** Definisi field global (radius + densitas + ukuran input + ukuran button). */
const GLOBAL_FIELD_DEFS = [
    {
        meta_key: FW_FORM_CONTROL_RADIUS_META,
        label: 'Radius Sudut Kontrol',
        hint: 'Bentuk sudut input dan button — serasi untuk semua kontrol form',
        input: 'select',
        select_options: [
            { label: 'Tajam (0)', value: 'sharp' },
            { label: 'Kecil (4px)', value: 'small' },
            { label: 'Normal (6px)', value: 'normal' },
            { label: 'Membulat (10px)', value: 'rounded' },
            { label: 'Bulat penuh (pill)', value: 'pill' },
        ],
        default_value: 'normal',
        group: 'global',
    },
    {
        meta_key: FW_FORM_CONTROL_DENSITY_META,
        label: 'Densitas Kontrol',
        hint: 'Ukuran switch dan checkbox (tidak mengubah padding input teks)',
        input: 'select',
        select_options: [
            { label: 'Ringkas', value: 'compact' },
            { label: 'Normal', value: 'normal' },
            { label: 'Luas', value: 'comfortable' },
        ],
        default_value: 'normal',
        group: 'global',
    },
    {
        meta_key: FW_FORM_INPUT_SIZE_META,
        label: 'Ukuran Input',
        hint: 'Skala visual input/select/textarea (prop size small/normal/large ikut skala ini)',
        input: 'select',
        select_options: [
            { label: 'Kecil (small)', value: 'small' },
            { label: 'Normal', value: 'normal' },
            { label: 'Besar (large)', value: 'large' },
        ],
        default_value: 'normal',
        group: 'global',
    },
    {
        meta_key: FW_FORM_BUTTON_SIZE_META,
        label: 'Ukuran Button',
        hint: 'Skala visual semua Button (prop size small/normal/large ikut skala ini)',
        input: 'select',
        select_options: [
            { label: 'Kecil (small)', value: 'small' },
            { label: 'Normal', value: 'normal' },
            { label: 'Besar (large)', value: 'large' },
        ],
        default_value: 'normal',
        group: 'global',
    },
];

/** Bangun 4 field (width/style/color/bg) untuk satu state. */
function buildStateFieldDefs(state) {
    const label = FW_FORM_STATE_LABELS[state];
    return [
        {
            meta_key: formStateMetaKey(state, 'border-width'),
            label: 'Ketebalan Border',
            input: 'select',
            select_options: FW_FORM_BORDER_WIDTH_OPTIONS,
            default_value: '1px',
            group: state,
            state_label: label,
        },
        {
            meta_key: formStateMetaKey(state, 'border-style'),
            label: 'Gaya Garis Border',
            input: 'select',
            select_options: FW_FORM_BORDER_STYLE_OPTIONS,
            default_value: 'solid',
            group: state,
            state_label: label,
        },
        {
            meta_key: formStateMetaKey(state, 'border-color'),
            label: 'Warna Border',
            hint:
                state === 'focus'
                    ? 'Kosong = mengikuti token Primary (mode terang)'
                    : 'Kosong = mengikuti token Border tema (mode terang)',
            input: 'color',
            default_value: '',
            group: state,
            state_label: label,
        },
        {
            meta_key: formStateMetaKey(state, 'bg'),
            label: 'Latar',
            hint:
                state === 'disabled'
                    ? 'Kosong = mengikuti token Surface muted (mode terang)'
                    : state === 'readonly'
                      ? 'Kosong = sama dengan latar normal / Surface'
                      : 'Kosong = mengikuti token Surface (mode terang)',
            input: 'color',
            default_value: '',
            group: state,
            state_label: label,
        },
    ];
}

/** Definisi field Form & Kontrol (fallback UI bila API belum mengembalikan baris). */
export const FW_FORM_FIELD_DEFS = [
    ...GLOBAL_FIELD_DEFS,
    ...FW_FORM_STATES.flatMap((state) => buildStateFieldDefs(state)),
];

/** Meta key global saja (radius + densitas + ukuran input + ukuran button). */
export const FORM_GLOBAL_META_KEYS = [
    FW_FORM_CONTROL_RADIUS_META,
    FW_FORM_CONTROL_DENSITY_META,
    FW_FORM_INPUT_SIZE_META,
    FW_FORM_BUTTON_SIZE_META,
];

/** Meta key per state — dipakai UI fieldset. */
export const FORM_STATE_META_KEYS = Object.fromEntries(
    FW_FORM_STATES.map((state) => [
        state,
        [
            formStateMetaKey(state, 'border-width'),
            formStateMetaKey(state, 'border-style'),
            formStateMetaKey(state, 'border-color'),
            formStateMetaKey(state, 'bg'),
        ],
    ]),
);

/** Semua meta_key form (reset default). */
export const FORM_META_KEYS = [
    ...FORM_GLOBAL_META_KEYS,
    ...FW_FORM_STATES.flatMap((state) => FORM_STATE_META_KEYS[state]),
];

/** Kunci legacy → dipetakan ke state baru. */
const LEGACY_META_FALLBACK = {
    [formStateMetaKey('normal', 'border-width')]: 'ui-form-border-width',
    [formStateMetaKey('normal', 'border-style')]: 'ui-form-border-style',
    [formStateMetaKey('normal', 'border-color')]: 'ui-form-border-color',
    [formStateMetaKey('normal', 'bg')]: 'ui-form-bg',
    [formStateMetaKey('focus', 'border-color')]: 'ui-form-focus-border-color',
    [formStateMetaKey('readonly', 'bg')]: 'ui-form-bg-readonly',
    [formStateMetaKey('disabled', 'bg')]: 'ui-form-bg-disabled',
};

function readMeta(valuesByKey, key) {
    const raw = valuesByKey?.[key];
    if (raw != null && String(raw).trim() !== '') {
        return String(raw);
    }
    const legacy = LEGACY_META_FALLBACK[key];
    if (legacy) {
        const leg = valuesByKey?.[legacy];
        if (leg != null && String(leg).trim() !== '') {
            return String(leg);
        }
    }
    return undefined;
}

function resolveControlRadius(raw) {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    return FW_FORM_RADIUS_CSS[s] ? s : 'normal';
}

function resolveControlDensity(raw) {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    return FW_FORM_DENSITY_FORM_FIELD[s] ? s : 'normal';
}

/** Normalisasi skala ukuran input / form field. */
export function resolveInputSize(raw) {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    return FW_FORM_INPUT_SIZE_TOKENS[s] ? s : 'normal';
}

/** Token sizing formField untuk preset yang dipilih. */
export function resolveInputSizeTokens(raw) {
    return FW_FORM_INPUT_SIZE_TOKENS[resolveInputSize(raw)];
}

/** Normalisasi skala ukuran Button. */
export function resolveButtonSize(raw) {
    const s = String(raw ?? 'normal').trim().toLowerCase();
    return FW_FORM_BUTTON_SIZE_TOKENS[s] ? s : 'normal';
}

/** Token sizing Button untuk preset yang dipilih. */
export function resolveButtonSizeTokens(raw) {
    return FW_FORM_BUTTON_SIZE_TOKENS[resolveButtonSize(raw)];
}

function resolveBorderWidth(raw) {
    const s = String(raw ?? '1px').trim();
    if (s === '0') {
        return '0';
    }
    if (/^\d+(\.\d+)?(px|rem|em)$/.test(s)) {
        return s;
    }
    return '1px';
}

function resolveBorderStyle(raw) {
    return String(raw ?? 'solid').trim().toLowerCase() === 'dashed' ? 'dashed' : 'solid';
}

function resolveOptionalColor(raw) {
    const s = String(raw ?? '').trim();
    return s === '' ? null : s;
}

function resolveStateStyle(valuesByKey, state) {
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

/**
 * @param {Record<string, unknown>|null|undefined} raw objek ui_form_style dari boot / API
 */
export function normalizeFormStyle(raw) {
    if (!raw || typeof raw !== 'object') {
        return {
            radius: 'normal',
            density: 'normal',
            inputSize: 'normal',
            buttonSize: 'normal',
            normal: { ...FW_FORM_STATE_STYLE_DEFAULTS },
            focus: { ...FW_FORM_STATE_STYLE_DEFAULTS },
            readonly: { ...FW_FORM_STATE_STYLE_DEFAULTS },
            disabled: { ...FW_FORM_STATE_STYLE_DEFAULTS },
        };
    }
    // Bentuk baru (nested per state)
    if (raw.normal && typeof raw.normal === 'object') {
        const pick = (st) => {
            const s = raw[st] && typeof raw[st] === 'object' ? raw[st] : {};
            return {
                borderWidth: resolveBorderWidth(s.borderWidth),
                borderStyle: resolveBorderStyle(s.borderStyle),
                borderColor: resolveOptionalColor(s.borderColor),
                background: resolveOptionalColor(s.background),
            };
        };
        return {
            radius: resolveControlRadius(raw.radius),
            density: resolveControlDensity(raw.density),
            inputSize: resolveInputSize(raw.inputSize),
            buttonSize: resolveButtonSize(raw.buttonSize),
            normal: pick('normal'),
            focus: pick('focus'),
            readonly: pick('readonly'),
            disabled: pick('disabled'),
        };
    }
    // Bentuk legacy flat (background, borderWidth, …) — migrasi ke nested
    return {
        radius: resolveControlRadius(raw.radius),
        density: resolveControlDensity(raw.density),
        inputSize: resolveInputSize(raw.inputSize),
        buttonSize: resolveButtonSize(raw.buttonSize),
        normal: {
            borderWidth: resolveBorderWidth(raw.borderWidth),
            borderStyle: resolveBorderStyle(raw.borderStyle),
            borderColor: resolveOptionalColor(raw.borderColor),
            background: resolveOptionalColor(raw.background),
        },
        focus: {
            borderWidth: resolveBorderWidth(raw.borderWidth),
            borderStyle: resolveBorderStyle(raw.borderStyle),
            borderColor: resolveOptionalColor(raw.focusBorderColor),
            background: resolveOptionalColor(raw.background),
        },
        readonly: {
            borderWidth: resolveBorderWidth(raw.borderWidth),
            borderStyle: resolveBorderStyle(raw.borderStyle),
            borderColor: resolveOptionalColor(raw.borderColor),
            background: resolveOptionalColor(raw.readonlyBackground ?? raw.background),
        },
        disabled: {
            borderWidth: resolveBorderWidth(raw.borderWidth),
            borderStyle: resolveBorderStyle(raw.borderStyle),
            borderColor: resolveOptionalColor(raw.borderColor),
            background: resolveOptionalColor(raw.disabledBackground),
        },
    };
}

/**
 * @param {Record<string, string>} formValues
 */
export function formStyleFromFormValues(formValues) {
    const v = formValues ?? {};
    return {
        radius: resolveControlRadius(v[FW_FORM_CONTROL_RADIUS_META]),
        density: resolveControlDensity(v[FW_FORM_CONTROL_DENSITY_META]),
        inputSize: resolveInputSize(v[FW_FORM_INPUT_SIZE_META]),
        buttonSize: resolveButtonSize(v[FW_FORM_BUTTON_SIZE_META]),
        normal: resolveStateStyle(v, 'normal'),
        focus: resolveStateStyle(v, 'focus'),
        readonly: resolveStateStyle(v, 'readonly'),
        disabled: resolveStateStyle(v, 'disabled'),
    };
}

/**
 * CSS variables per state — dikonsumsi rule di themes/base.css.
 *
 * @param {ReturnType<typeof normalizeFormStyle>} style
 */
export function formStyleToCssVars(style) {
    const s = normalizeFormStyle(style);
    const out = {};
    for (const state of FW_FORM_STATES) {
        const st = s[state];
        out[`--fw-form-${state}-border-width`] = st.borderWidth;
        out[`--fw-form-${state}-border-style`] = st.borderStyle;
        out[`--fw-form-${state}-border-color`] =
            st.borderColor || 'var(--p-form-field-border-color)';
        out[`--fw-form-${state}-bg`] = st.background || 'var(--p-form-field-background)';
    }
    out['--fw-form-focus-border-color'] = s.focus.borderColor || 'var(--p-primary-color)';
    out['--fw-form-readonly-bg'] =
        s.readonly.background || s.normal.background || 'var(--p-form-field-background)';

    const input = FW_FORM_INPUT_SIZE_TOKENS[s.inputSize] ?? FW_FORM_INPUT_SIZE_TOKENS.normal;
    out['--fw-input-padding-x'] = input.paddingX;
    out['--fw-input-padding-y'] = input.paddingY;
    out['--fw-input-font-size'] = input.fontSize;
    out['--fw-input-sm-font-size'] = input.sm.fontSize;
    out['--fw-input-lg-font-size'] = input.lg.fontSize;

    const btn = FW_FORM_BUTTON_SIZE_TOKENS[s.buttonSize] ?? FW_FORM_BUTTON_SIZE_TOKENS.normal;
    out['--fw-button-padding-x'] = btn.paddingX;
    out['--fw-button-padding-y'] = btn.paddingY;
    out['--fw-button-font-size'] = btn.fontSize;
    out['--fw-button-sm-font-size'] = btn.sm.fontSize;
    out['--fw-button-lg-font-size'] = btn.lg.fontSize;
    out['--fw-button-gap'] = btn.gap;
    out['--fw-button-icon-only-width'] = btn.iconOnlyWidth;
    return out;
}
