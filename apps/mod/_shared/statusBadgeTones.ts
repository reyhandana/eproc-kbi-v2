/** Tone valid soft badge — selaras AppStatusBadge & kolom ref_status.status_color. */
export const STATUS_BADGE_TONES = ['red', 'blue', 'green', 'amber', 'cyan', 'orange', 'gray'] as const;

export type StatusBadgeTone = (typeof STATUS_BADGE_TONES)[number];

/** Contoh flag umum (bukan batasan — `ref_status.flag` bebas kebab-case). */
export const REF_STATUS_FLAG_EXAMPLES = ['surat-masuk', 'surat-keluar'] as const;

/** Normalisasi & validasi `ref_status.flag` (kebab-case, universal). */
export function normalizeRefStatusFlag(value: unknown): string | null {
  const f = String(value ?? '').trim().toLowerCase();
  if (!f) return null;
  if (f.length > 100) return null;
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(f)) return null;
  return f;
}

/** Normalisasi & validasi tone dari input (tone langsung atau legacy Bootstrap). */
export function normalizeStatusBadgeTone(value: unknown): StatusBadgeTone | null {
  const c = String(value ?? '').toLowerCase();
  if ((STATUS_BADGE_TONES as readonly string[]).includes(c)) return c as StatusBadgeTone;
  const legacy: Record<string, StatusBadgeTone> = {
    danger: 'red',
    warning: 'amber',
    warn: 'amber',
    success: 'green',
    info: 'cyan',
    primary: 'blue',
    secondary: 'gray',
    dark: 'gray',
  };
  return legacy[c] ?? null;
}
