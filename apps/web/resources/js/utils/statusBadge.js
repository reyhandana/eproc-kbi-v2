/** Tone valid untuk AppStatusBadge (soft badge Tailwind) — selaras statusBadgeTones.ts. */
export const STATUS_BADGE_TONES = Object.freeze([
    'red',
    'blue',
    'green',
    'amber',
    'cyan',
    'orange',
    'gray',
]);

/** Map legacy PrimeVue / Bootstrap `status_color` ke tone badge. */
const LEGACY_COLOR_TO_TONE = {
    danger: 'red',
    warning: 'amber',
    warn: 'amber',
    success: 'green',
    info: 'cyan',
    primary: 'blue',
    secondary: 'gray',
    dark: 'gray',
};

/** Resolve tone dari nilai `status_color` (tone langsung atau legacy). */
export function statusToneFromColor(color) {
    const c = String(color ?? '').toLowerCase();
    if (STATUS_BADGE_TONES.includes(c)) return c;
    return LEGACY_COLOR_TO_TONE[c] ?? 'blue';
}

/** Tone badge status surat dari baris API (`status_color`). */
export function statusToneFromRow(row) {
    return statusToneFromColor(row?.status_color);
}
