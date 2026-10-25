/**
 * Aturan murni kalender paket: tahun, minggu Senin, irisan jadwal, urutan baris.
 */

/** Batas baris yang dikirim ke layar. */
export const KALENDER_LIMIT = 200;

/** Pesan validasi untuk pengguna. */
export const KALENDER_MSG = {
    TAHUN: 'Tahun tidak valid. Isi tahun antara 2000 dan 2100.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
} as const;

/** Zona kalender bisnis. */
const TZ = 'Asia/Jakarta';

/** Kelas warna stabil per kode tahap. Kode mirip berbagi kelas. */
const WARNA: Record<string, string> = {
    pengumuman: 'pengumuman',
    aanwijzing: 'aanwijzing',
    kualifikasi: 'kualifikasi',
    prakualifikasi: 'kualifikasi',
    pascakualifikasi: 'kualifikasi',
    bidding: 'bidding',
    penawaran_harga: 'bidding',
    beauty_contest: 'beauty_contest',
    klarifikasi_negosiasi: 'negosiasi',
    negosiasi: 'negosiasi',
    evaluasi: 'evaluasi',
    penetapan_pemenang: 'penetapan',
    masa_sanggah: 'sanggah',
    kontrak: 'kontrak',
    reverse_auction: 'lelang',
};

/** Header paket sebelum disusun. */
export type KalenderPaketIn = {
    paket_id: string;
    paket_kode: string | null;
    paket_judul: string;
    paket_status: string;
    metode_nama: string | null;
};

/** Satu tahap mentah dari query. */
export type KalenderTahapIn = {
    paket_id: string;
    tahap_kode: string;
    tahap_nama: string;
    mulai: unknown;
    selesai: unknown;
    /** Aktual buka tahap. */
    dibuka?: unknown;
    /** Aktual tutup tahap. */
    ditutup?: unknown;
    paket_tahap_status: string;
    urutan: number;
};

/** Tahap yang dikirim ke layar, tanggal sudah YYYY-MM-DD. */
export type KalenderTahapOut = {
    tahap_kode: string;
    tahap_nama: string;
    mulai: string | null;
    selesai: string | null;
    dibuka: string | null;
    ditutup: string | null;
    paket_tahap_status: string;
    urutan: number;
};

/** Satu baris kalender. */
export type KalenderRow = {
    paket_id: string;
    paket_kode: string;
    paket_judul: string;
    paket_status: string;
    metode_nama: string;
    tahapan: KalenderTahapOut[];
};

/** Tahun 2000–2100; kosong = tahun Jakarta dari `now`. */
export function resolveKalenderTahun(raw: unknown, now: Date = new Date()): number {
    const s = String(raw ?? '').trim();
    const year = s === '' ? Number(toYmd(now)?.slice(0, 4)) : Number(s);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        throw new Error('INVALID_TAHUN');
    }
    return year;
}

/** Tanggal kalender Jakarta `YYYY-MM-DD`, atau null. String tanpa waktu dipakai apa adanya. */
export function toYmd(v: unknown): string | null {
    if (v == null || v === '') return null;
    if (typeof v === 'string') {
        const s = v.trim();
        const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (plain) return `${plain[1]}-${plain[2]}-${plain[3]}`;
    }
    const d = v instanceof Date ? v : new Date(String(v));
    if (Number.isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}

/** Tambah hari pada tanggal UTC murni (bebas DST). */
function addDays(ymd: string, n: number): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
    dt.setUTCDate(dt.getUTCDate() + n);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

/** Senin pada atau sebelum tanggal. */
function mondayOnOrBefore(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dow = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1)).getUTCDay();
    const back = dow === 0 ? 6 : dow - 1;
    return addDays(ymd, -back);
}

/** Selisih hari b - a pada tanggal YYYY-MM-DD. */
function diffDays(a: string, b: string): number {
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    const ua = Date.UTC(ay, (am ?? 1) - 1, ad ?? 1);
    const ub = Date.UTC(by, (bm ?? 1) - 1, bd ?? 1);
    return Math.round((ub - ua) / 86_400_000);
}

/** Minggu Senin–Minggu yang beririsan dengan tahun kalender. */
export function buildWeeks(tahun: number): { start: string; end: string }[] {
    const dec31 = `${tahun}-12-31`;
    let cursor = mondayOnOrBefore(`${tahun}-01-01`);
    const out: { start: string; end: string }[] = [];
    while (cursor <= dec31) {
        out.push({ start: cursor, end: addDays(cursor, 6) });
        cursor = addDays(cursor, 7);
    }
    return out;
}

/**
 * Irisan jadwal dengan tahun. Satu sisi kosong = satu hari.
 * Akhir sebelum awal = satu hari pada tanggal mulai.
 */
export function clipRange(mulai: unknown, selesai: unknown, tahun: number): { start: string; end: string } | null {
    const a = toYmd(mulai);
    const b = toYmd(selesai);
    if (!a && !b) return null;
    let start = a ?? b!;
    let end = b ?? a!;
    if (a && b && b < a) {
        start = a;
        end = a;
    }
    const y0 = `${tahun}-01-01`;
    const y1 = `${tahun}-12-31`;
    if (end < y0 || start > y1) return null;
    if (start < y0) start = y0;
    if (end > y1) end = y1;
    return { start, end };
}

/** Kelas batang menurut status tahap: solid (termasuk pending) atau garis miring (dilewati). */
export function tampilanStatus(status: unknown): 'fade' | 'solid' | 'hatch' {
    const s = String(status ?? '').trim().toLowerCase();
    if (s === 'skipped') return 'hatch';
    return 'solid';
}

/** Sufiks kelas warna. Kode tak dikenal → `lain`. */
export function warnaTahap(kode: unknown): string {
    const k = String(kode ?? '').trim().toLowerCase();
    return WARNA[k] ?? 'lain';
}

/** Legenda dari tahap yang muncul, urut `urutan` terkecil. */
export function legendItems(
    rows: { tahapan?: { tahap_kode?: string; tahap_nama?: string; urutan?: number }[] }[],
): { tahap_kode: string; tahap_nama: string; warna: string; urutan: number }[] {
    const map = new Map<string, { tahap_kode: string; tahap_nama: string; warna: string; urutan: number }>();
    for (const row of rows) {
        for (const t of row.tahapan ?? []) {
            const kode = String(t.tahap_kode ?? '').trim();
            if (!kode) continue;
            const urutan = Number(t.urutan ?? 0);
            const prev = map.get(kode);
            if (!prev || urutan < prev.urutan) {
                map.set(kode, {
                    tahap_kode: kode,
                    tahap_nama: String(t.tahap_nama || kode),
                    warna: warnaTahap(kode),
                    urutan,
                });
            }
        }
    }
    return [...map.values()].sort((x, y) => x.urutan - y.urutan || x.tahap_nama.localeCompare(y.tahap_nama, 'id'));
}

/** Posisi batang dalam persen sumbu (hari inklusif). */
export function barPercents(
    axisStart: string,
    axisDays: number,
    seg: { start: string; end: string },
): { left: number; width: number } {
    const days = Math.max(axisDays, 1);
    const leftDays = diffDays(axisStart, seg.start);
    const dur = diffDays(seg.start, seg.end) + 1;
    return { left: (leftDays / days) * 100, width: (dur / days) * 100 };
}

/** Tanggal paling awal pada tahap yang punya mulai atau selesai. */
function earliest(tahapan: KalenderTahapOut[]): string | null {
    let best: string | null = null;
    for (const t of tahapan) {
        const y = t.mulai ?? t.selesai;
        if (!y) continue;
        if (!best || y < best) best = y;
    }
    return best;
}

/** Gabung paket + tahap, urut, lalu potong `limit`. `total` = jumlah sebelum potong. */
export function assembleKalenderRows(
    paket: KalenderPaketIn[],
    tahap: KalenderTahapIn[],
    limit: number = KALENDER_LIMIT,
): { rows: KalenderRow[]; total: number } {
    const byId = new Map<string, KalenderTahapOut[]>();
    for (const t of tahap) {
        const list = byId.get(t.paket_id) ?? [];
        list.push({
            tahap_kode: String(t.tahap_kode ?? ''),
            tahap_nama: String(t.tahap_nama ?? ''),
            mulai: toYmd(t.mulai),
            selesai: toYmd(t.selesai),
            dibuka: toYmd(t.dibuka),
            ditutup: toYmd(t.ditutup),
            paket_tahap_status: String(t.paket_tahap_status ?? 'pending'),
            urutan: Number(t.urutan ?? 0),
        });
        byId.set(t.paket_id, list);
    }
    const rows: KalenderRow[] = paket.map((p) => {
        const tahapan = (byId.get(p.paket_id) ?? []).slice().sort((a, b) => a.urutan - b.urutan);
        return {
            paket_id: p.paket_id,
            paket_kode: p.paket_kode ?? '',
            paket_judul: p.paket_judul,
            paket_status: p.paket_status,
            metode_nama: p.metode_nama ?? '',
            tahapan,
        };
    });
    // Tanggal paling awal dulu; tanpa tanggal di bawah lalu judul.
    rows.sort((a, b) => {
        const ea = earliest(a.tahapan);
        const eb = earliest(b.tahapan);
        if (ea && eb && ea !== eb) return ea < eb ? -1 : 1;
        if (ea && !eb) return -1;
        if (!ea && eb) return 1;
        return a.paket_judul.localeCompare(b.paket_judul, 'id');
    });
    return { rows: rows.slice(0, Math.max(0, limit)), total: rows.length };
}
