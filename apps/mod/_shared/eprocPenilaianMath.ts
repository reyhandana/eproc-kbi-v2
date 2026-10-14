/**
 * Rumus & validasi murni penilaian teknis dinamis — tanpa impor apa pun agar aman dipakai server (Node) dan browser (Vue).
 * Nilai parameter = rata-rata nilai sub yang terisi; skor parameter = nilai parameter × bobot ÷ 100; hasil akhir = jumlah skor parameter.
 */

/** Sub-penilaian. */
export type PnlSub = { id: string; penilaian_text: string; nilai_ref: number | null };
/** Parameter penilaian berbobot (persen). */
export type PnlHead = { id: string; penilaian_text: string; bobot_pct: number; subs: PnlSub[] };
/** Peta nilai: kunci `${subId}_${vendorId}` → nilai 0–100 (null/'' = belum diisi). */
export type PnlNilai = Record<string, number | null | undefined | ''>;

/** Pesan validasi pengguna. */
export const PNL_MSG = {
    HEAD_NAMA: 'Nama parameter penilaian wajib diisi.',
    SUB_NAMA: 'Nama sub-penilaian wajib diisi.',
    BOBOT_RANGE: 'Bobot parameter harus antara 0 dan 100.',
    BOBOT_TOTAL: 'Total bobot semua parameter harus 100%.',
    NILAI_RANGE: 'Nilai harus antara 0 dan 100.',
    BANYAK: 'Parameter atau sub-penilaian terlalu banyak.',
    KOSONG: 'Tambahkan minimal satu parameter dengan satu sub-penilaian.',
    SUB_KOSONG: 'Setiap parameter harus memiliki minimal satu sub-penilaian.',
    NILAI_BELUM: 'Semua nilai penyedia harus terisi sebelum finalisasi.',
    PESERTA_KOSONG: 'Belum ada penyedia yang dinilai.',
} as const;

/** Batas ukuran matriks agar payload wajar. */
export const PNL_MAX_HEAD = 50;
export const PNL_MAX_SUB = 400;

/** Bulatkan 2 desimal. */
function r2(n: number): number {
    return Math.round(n * 100) / 100;
}

/** Nilai angka valid (0–100) atau null untuk kosong/tidak valid. */
export function angkaNilai(v: unknown): number | null {
    if (v === null || v === undefined || v === '') {
        return null;
    }
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/** Nilai satu parameter untuk satu penyedia: rata-rata nilai sub yang terisi (null bila belum ada). */
export function nilaiParameter(head: PnlHead, vendorId: string, nilai: PnlNilai): number | null {
    const vals = head.subs.map((s) => angkaNilai(nilai[`${s.id}_${vendorId}`])).filter((n): n is number => n !== null);
    if (vals.length === 0) {
        return null;
    }
    return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Skor satu parameter untuk satu penyedia (nilai parameter × bobot ÷ 100, 2 desimal). */
export function skorParameter(head: PnlHead, vendorId: string, nilai: PnlNilai): number | null {
    const n = nilaiParameter(head, vendorId, nilai);
    return n === null ? null : r2((n * Number(head.bobot_pct || 0)) / 100);
}

/** Hasil akhir satu penyedia: jumlah skor parameter (null bila belum ada nilai sama sekali). */
export function totalSkor(heads: PnlHead[], vendorId: string, nilai: PnlNilai): number | null {
    const skors = heads.map((h) => skorParameter(h, vendorId, nilai)).filter((n): n is number => n !== null);
    return skors.length === 0 ? null : r2(skors.reduce((a, b) => a + b, 0));
}

/** Skor per sub (untuk kolom Score): nilai × bobot parameter ÷ jumlah sub ÷ 100, sehingga jumlahnya = skor parameter bila semua terisi. */
export function skorSub(head: PnlHead, nilaiSub: number | null): number | null {
    if (nilaiSub === null || head.subs.length === 0) {
        return null;
    }
    return r2((nilaiSub * Number(head.bobot_pct || 0)) / head.subs.length / 100);
}

/** Peringkat (1 = tertinggi; nilai sama berperingkat sama; tanpa nilai = null). */
export function rankPenyedia(totals: { vendor_id: string; total: number | null }[]): Record<string, number | null> {
    const scored = totals.filter((t): t is { vendor_id: string; total: number } => t.total !== null).sort((a, b) => b.total - a.total);
    const out: Record<string, number | null> = {};
    for (const t of totals) {
        out[t.vendor_id] = null;
    }
    scored.forEach((t, i) => {
        out[t.vendor_id] = i > 0 && scored[i - 1]!.total === t.total ? out[scored[i - 1]!.vendor_id]! : i + 1;
    });
    return out;
}

/** Angka romawi 1–10 untuk kolom Rekomendasi (di atas itu angka biasa). */
export function romawi(n: number | null): string {
    if (n === null) {
        return '-';
    }
    return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] ?? String(n);
}

/** Total bobot semua parameter. */
export function totalBobot(heads: PnlHead[]): number {
    return r2(heads.reduce((a, h) => a + Number(h.bobot_pct || 0), 0));
}

/** Pesan galat struktur matriks (null = valid). */
export function cekStruktur(heads: PnlHead[]): string | null {
    if (heads.length > PNL_MAX_HEAD || heads.reduce((a, h) => a + h.subs.length, 0) > PNL_MAX_SUB) {
        return PNL_MSG.BANYAK;
    }
    for (const h of heads) {
        if (String(h.penilaian_text ?? '').trim() === '') return PNL_MSG.HEAD_NAMA;
        const b = Number(h.bobot_pct);
        if (!Number.isFinite(b) || b < 0 || b > 100) return PNL_MSG.BOBOT_RANGE;
        for (const s of h.subs) {
            if (String(s.penilaian_text ?? '').trim() === '') return PNL_MSG.SUB_NAMA;
        }
    }
    return null;
}

/** Pesan galat nilai di luar 0–100 (null = valid). */
export function cekNilaiRange(nilai: PnlNilai): string | null {
    for (const v of Object.values(nilai)) {
        const n = angkaNilai(v);
        if (n !== null && (n < 0 || n > 100)) {
            return PNL_MSG.NILAI_RANGE;
        }
    }
    return null;
}

/** Pesan galat syarat finalisasi (null = boleh final): bobot 100, sub ada, nilai semua penyedia terisi. */
export function cekFinal(heads: PnlHead[], vendorIds: string[], nilai: PnlNilai): string | null {
    if (heads.length === 0) return PNL_MSG.KOSONG;
    if (heads.some((h) => h.subs.length === 0)) return PNL_MSG.SUB_KOSONG;
    if (Math.abs(totalBobot(heads) - 100) > 0.01) return PNL_MSG.BOBOT_TOTAL;
    if (vendorIds.length === 0) return PNL_MSG.PESERTA_KOSONG;
    for (const h of heads) {
        for (const s of h.subs) {
            for (const v of vendorIds) {
                if (angkaNilai(nilai[`${s.id}_${v}`]) === null) return PNL_MSG.NILAI_BELUM;
            }
        }
    }
    return null;
}

/** Template parameter "Harga Penawaran" (bobot 40) dari acuan; id sementara diawali "new-". */
export function templateHargaPenawaran(seed: string | number = Date.now()): PnlHead {
    const rows: [string, number][] = [
        ['> 11% di bawah HPS', 30],
        ['1–10% di bawah HPS', 25],
        ['= HPS', 20],
        ['1–10% di atas HPS', 15],
        ['> 11% di atas HPS', 10],
    ];
    return {
        id: `new-${seed}`,
        penilaian_text: 'Harga Penawaran',
        bobot_pct: 40,
        subs: rows.map(([penilaian_text, nilai_ref], i) => ({ id: `new-${seed}-${i + 1}`, penilaian_text, nilai_ref })),
    };
}
