/** Pesan validasi kode jabatan (user-facing). */
export const JABATAN_KODE_MSG = {
    UNIT_KODE_REQUIRED: 'Kode unit kerja belum tersedia.',
    SUFFIX_REQUIRED: 'Isi angka 4 digit terakhir untuk kode jabatan.',
    SUFFIX_FORMAT: 'Angka terakhir kode jabatan harus 4 digit (contoh: 1000).',
    FORMAT: 'Format kode jabatan tidak sesuai aturan unit.',
} as const;

/**
 * Kode jabatan kepala = kode unit; non-kepala = `{unit}.{4 digit}` (mulai 1000).
 * @param orgKode Kode unit kerja.
 * @param statusKepala 1 = kepala unit.
 * @param suffix4 Angka 4 digit (hanya untuk non-kepala).
 */
export function composeJabatanKode(orgKode: string, statusKepala: number, suffix4 = ''): string {
    const unit = String(orgKode ?? '').trim();
    if (Number(statusKepala) === 1) return unit;
    const s = String(suffix4 ?? '').trim();
    return unit && s ? `${unit}.${s}` : unit ? `${unit}.` : s;
}

/** Apakah string tepat 4 digit. */
export function isFourDigitSuffix(value: unknown): boolean {
    return /^\d{4}$/.test(String(value ?? '').trim());
}

/**
 * Ambil suffix 4 digit dari kode penuh non-kepala (`1.01.1000` → `1000`).
 * @returns null jika bukan format `{unit}.{4digit}`.
 */
export function extractNonKepalaSuffix(orgKode: string, fullKode: string): string | null {
    const unit = String(orgKode ?? '').trim();
    const kode = String(fullKode ?? '').trim();
    if (!unit || !kode) return null;
    const prefix = `${unit}.`;
    if (!kode.startsWith(prefix)) return null;
    const suffix = kode.slice(prefix.length);
    return isFourDigitSuffix(suffix) ? suffix : null;
}

/**
 * Suffix berikutnya untuk non-kepala di unit yang sama (default mulai 1000).
 * @param orgKode Kode unit.
 * @param existingKodes Daftar jabatan_kode yang sudah ada (unit ini / instansi).
 */
export function nextNonKepalaSuffix(orgKode: string, existingKodes: string[]): string {
    const unit = String(orgKode ?? '').trim();
    let max = 999;
    for (const raw of existingKodes || []) {
        const suffix = extractNonKepalaSuffix(unit, String(raw ?? ''));
        if (!suffix) continue;
        const n = Number(suffix);
        if (Number.isFinite(n) && n > max) max = n;
    }
    const next = Math.min(max + 1, 9999);
    return String(next).padStart(4, '0');
}

/**
 * Tentukan kode jabatan final dari input form + aturan bisnis.
 * Kepala → sama dengan kode unit. Non-kepala → `{unit}.{4 digit}` (auto bila kosong).
 */
export function resolveJabatanKode(input: {
    orgKode: string;
    statusKepala: number;
    jabatanKode?: unknown;
    jabatanKodeSuffix?: unknown;
    existingKodes?: string[];
}): { ok: true; kode: string } | { ok: false; message: string } {
    const unit = String(input.orgKode ?? '').trim();
    if (!unit) return { ok: false, message: JABATAN_KODE_MSG.UNIT_KODE_REQUIRED };

    if (Number(input.statusKepala) === 1) {
        return { ok: true, kode: unit };
    }

    let suffix = String(input.jabatanKodeSuffix ?? '').trim();
    if (!suffix) {
        const raw = String(input.jabatanKode ?? '').trim();
        if (isFourDigitSuffix(raw)) {
            suffix = raw;
        } else {
            const fromFull = extractNonKepalaSuffix(unit, raw);
            if (fromFull) suffix = fromFull;
        }
    }

    if (!suffix) {
        suffix = nextNonKepalaSuffix(unit, input.existingKodes ?? []);
    }

    if (!isFourDigitSuffix(suffix)) {
        return { ok: false, message: JABATAN_KODE_MSG.SUFFIX_FORMAT };
    }

    return { ok: true, kode: `${unit}.${suffix}` };
}
