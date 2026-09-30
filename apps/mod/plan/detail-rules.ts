/** Tanggal (YYYY-MM-DD atau Date) → Date lokal tengah malam; tidak valid → null. */
function toLocalDate(value: unknown): Date | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) {
        return null;
    }
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Selisih hari kalender (b − a). */
function diffDays(a: Date, b: Date): number {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/** Teks relatif terhadap hari ini: "Dalam 14 hari" / "3 hari lalu" / "Hari ini"; kosong bila tanggal tidak ada. */
export function relativeDays(tanggal: unknown, hariIni: Date = new Date()): string {
    const t = toLocalDate(tanggal);
    if (!t) {
        return '';
    }
    const n = diffDays(toLocalDate(hariIni) as Date, t);
    if (n === 0) return 'Hari ini';
    return n > 0 ? `Dalam ${n} hari` : `${Math.abs(n)} hari lalu`;
}

/** Lama dari tanggal mulai ke target kontrak dalam hari; null bila salah satu kosong atau terbalik. */
export function durationDays(mulai: unknown, kontrak: unknown): number | null {
    const a = toLocalDate(mulai);
    const b = toLocalDate(kontrak);
    if (!a || !b) {
        return null;
    }
    const n = diffDays(a, b);
    return n >= 0 ? n : null;
}

/** Utilisasi pagu dalam persen bulat: (pagu − saldo) ÷ pagu; pagu ≤ 0 → 0; dibatasi 0–100. */
export function utilisasiPersen(pagu: unknown, saldo: unknown): number {
    const p = Number(pagu);
    if (!Number.isFinite(p) || p <= 0) {
        return 0;
    }
    const terpakai = p - Number(saldo ?? p);
    return Math.min(100, Math.max(0, Math.round((terpakai / p) * 100)));
}

/** Inisial dua huruf dari nama (kata pertama + kedua); kosong → "?". */
export function initialsOf(nama: unknown): string {
    const words = String(nama ?? '')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter(Boolean);
    if (words.length === 0) {
        return '?';
    }
    const letters = words.length === 1 ? words[0]!.slice(0, 2) : `${words[0]![0]}${words[1]![0]}`;
    return letters.toUpperCase();
}
