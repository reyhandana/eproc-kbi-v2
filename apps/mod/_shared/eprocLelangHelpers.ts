import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna fitur reverse auction (lelang). */
export const LELANG_MSG = {
    NOT_AVAILABLE: 'Data lelang belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    TAHAP_NOT_FOUND: 'Tahap lelang tidak ditemukan.',
    NOT_FOUND: 'Data lelang tidak ditemukan.',
    NOT_SCHEDULED: 'Hanya lelang berstatus terjadwal yang dapat diubah atau dibuka.',
    NOT_ONGOING: 'Lelang tidak sedang berjalan.',
    ENDED: 'Waktu lelang sudah berakhir.',
    BID_TOO_HIGH: 'Bid harus lebih rendah dari harga terendah saat ini dikurangi penurunan minimal.',
    BID_INVALID: 'Harga bid tidak valid.',
    HARGA_INVALID: 'Harga tidak valid.',
    FORMAT_INVALID: 'Format lelang tidak dikenali.',
    VISIBILITAS_INVALID: 'Mode visibilitas tidak dikenali.',
    PENURUNAN_INVALID: 'Tipe penurunan tidak dikenali.',
    PENURUNAN_MINIMAL: 'Penurunan minimal harus lebih dari nol.',
    NOT_ELIGIBLE: 'Hanya penyedia yang lolos evaluasi yang dapat mengikuti lelang.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    VENDOR_ONLY: 'Fitur ini hanya untuk penyedia.',
    WAKTU_INVALID: 'Waktu yang diisi tidak valid.',
    WAKTU_URUTAN: 'Waktu selesai harus setelah waktu mulai.',
    STATUS_FILTER: 'Status tidak dikenal.',
    UNIQUE_CONFLICT: 'Data bentrok dengan entri yang sudah ada.',
    CHECK_FAILED: 'Nilai yang diisi tidak sesuai aturan.',
} as const;

/** Format lelang yang dikenali (MVP: english). */
export const LELANG_FORMAT = ['english', 'japanese', 'sealed_bid', 'vickrey'] as const;
/** Tipe penurunan minimal. */
export const LELANG_PENURUNAN = ['nominal', 'persentase'] as const;
/** Mode visibilitas leaderboard bagi penyedia. */
export const LELANG_VISIBILITAS = ['harga_penuh', 'rank_saja', 'anonim'] as const;
/** Status lelang. */
export const LELANG_STATUS = ['scheduled', 'ongoing', 'closed'] as const;
/** Filter status daftar: `belum` = konfigurasi lelang belum dibuat. */
export const LELANG_FILTER_STATUS = ['belum', ...LELANG_STATUS] as const;

/** Format lelang (default english); selain daftar → galat pengguna. */
export function requireLelangFormat(value: unknown): (typeof LELANG_FORMAT)[number] {
    const s = String(value ?? 'english').trim() || 'english';
    if (!(LELANG_FORMAT as readonly string[]).includes(s)) {
        throw errValidate(LELANG_MSG.FORMAT_INVALID);
    }
    return s as (typeof LELANG_FORMAT)[number];
}

/** Tipe penurunan minimal wajib dikenal. */
export function requirePenurunanTipe(value: unknown): (typeof LELANG_PENURUNAN)[number] {
    const s = String(value ?? '').trim();
    if (!(LELANG_PENURUNAN as readonly string[]).includes(s)) {
        throw errValidate(LELANG_MSG.PENURUNAN_INVALID);
    }
    return s as (typeof LELANG_PENURUNAN)[number];
}

/** Mode visibilitas (default rank_saja); selain daftar → galat pengguna. */
export function requireVisibilitas(value: unknown): (typeof LELANG_VISIBILITAS)[number] {
    const s = String(value ?? 'rank_saja').trim() || 'rank_saja';
    if (!(LELANG_VISIBILITAS as readonly string[]).includes(s)) {
        throw errValidate(LELANG_MSG.VISIBILITAS_INVALID);
    }
    return s as (typeof LELANG_VISIBILITAS)[number];
}

/** Harga wajib angka ≥ 0 (pembuka/bid); kosong atau tidak valid → galat pengguna. */
export function requireHarga(value: unknown, message: string = LELANG_MSG.HARGA_INVALID): number {
    if (value === null || value === undefined || String(value).trim() === '') {
        throw errValidate(message);
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(message);
    }
    return n;
}

/** Harga opsional ≥ 0; kosong → null. */
export function optHarga(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    return requireHarga(value);
}

/** Waktu opsional → Date; kosong → null; tidak valid → galat pengguna. */
export function parseWaktuLelang(value: unknown): Date | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(LELANG_MSG.WAKTU_INVALID);
    }
    return d;
}

/** Selesai (bila ada) harus setelah mulai (bila ada). */
export function validateJadwalLelang(mulai: Date | null, selesai: Date | null): void {
    if (mulai && selesai && selesai.getTime() <= mulai.getTime()) {
        throw errValidate(LELANG_MSG.WAKTU_URUTAN);
    }
}

/** Harga maksimum yang masih sah untuk bid baru: batas atas dikurangi penurunan minimal. */
export function computeMinNextBid(batasAtas: number, tipe: (typeof LELANG_PENURUNAN)[number], minimal: number): number {
    const drop = tipe === 'persentase' ? batasAtas * (minimal / 100) : minimal;
    return batasAtas - drop;
}

/** True bila harga bid memenuhi penurunan minimal (harus lebih rendah dari batas). */
export function isBidBelowMinimum(harga: number, minNext: number): boolean {
    return Number.isFinite(harga) && harga < minNext;
}

/** True bila `now` masuk jendela anti-sniping (N menit terakhir). */
export function shouldExtendAuction(selesaiAktual: Date, now: Date, perpanjanganMenit: number): boolean {
    if (!Number.isFinite(perpanjanganMenit) || perpanjanganMenit <= 0) {
        return false;
    }
    return selesaiAktual.getTime() - now.getTime() <= perpanjanganMenit * 60 * 1000;
}

/** Waktu selesai baru setelah perpanjangan. */
export function extendSelesaiAktual(selesaiAktual: Date, perpanjanganMenit: number): Date {
    return new Date(selesaiAktual.getTime() + perpanjanganMenit * 60 * 1000);
}

/** Baris bid untuk leaderboard. */
export type LelangBidRow = { vendor_id: string; lelang_bid_harga: number; lelang_bid_rank: number | null; lelang_bid_waktu?: unknown; vendor_nama?: string | null };

/** Bentuk leaderboard sesuai visibilitas; harga reserve tidak pernah dikirim ke penyedia. */
export function shapeLeaderboard(opts: {
    bids: LelangBidRow[];
    mode: (typeof LELANG_VISIBILITAS)[number];
    isVendor: boolean;
    ownVendorId: string | null;
    hargaPembuka: number;
    hargaReserve: number | null;
}): Record<string, unknown> {
    const { bids, mode, isVendor, ownVendorId, hargaPembuka, hargaReserve } = opts;
    const own = ownVendorId ? bids.find((b) => b.vendor_id === ownVendorId) : undefined;
    const terendah = bids[0]?.lelang_bid_harga ?? hargaPembuka;
    const base: Record<string, unknown> = {
        mode,
        bid_saya: own?.lelang_bid_harga ?? null,
        rank_saya: own?.lelang_bid_rank ?? null,
        harga_terendah: isVendor && mode !== 'harga_penuh' ? null : terendah,
        harga_reserve: isVendor ? null : hargaReserve,
        total_peserta: mode === 'anonim' && isVendor ? undefined : bids.length,
    };
    if (!isVendor) {
        base.bids = bids;
        return base;
    }
    if (mode === 'harga_penuh') {
        base.bids = bids.map((b) => ({ vendor_id: b.vendor_id, lelang_bid_harga: b.lelang_bid_harga, lelang_bid_rank: b.lelang_bid_rank }));
        return base;
    }
    base.bids = bids.map((b) => ({ vendor_id: mode === 'anonim' && b.vendor_id !== ownVendorId ? null : b.vendor_id, lelang_bid_harga: null, lelang_bid_rank: b.lelang_bid_rank }));
    return base;
}

/** Kolom urut daftar (whitelist → kolom SQL). */
export const LELANG_SORT_COLUMNS = { paket: 'p.paket_judul', kode: 'p.paket_kode', status: 'l.lelang_status', mulai: 'l.lelang_mulai', tahun: 'p.tahun_anggaran' } as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveLelangSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(LELANG_SORT_COLUMNS, key)) {
        return null;
    }
    return { column: LELANG_SORT_COLUMNS[key as keyof typeof LELANG_SORT_COLUMNS], dir: String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc' };
}

/** Filter status daftar: kosong → semua; nilai asing → galat pengguna. */
export function parseLelangFilter(value: unknown): (typeof LELANG_FILTER_STATUS)[number] | '' {
    const v = String(value ?? '').trim().toLowerCase();
    if (v === '') {
        return '';
    }
    if (!(LELANG_FILTER_STATUS as readonly string[]).includes(v)) {
        throw errValidate(LELANG_MSG.STATUS_FILTER);
    }
    return v as (typeof LELANG_FILTER_STATUS)[number];
}

/** Hitung paket per status lelang (semua status selalu ada; tanpa konfigurasi = "belum"). */
export function foldLelangCounts(rows: { status: string | null; c: number | string }[]): Record<string, number> {
    const out: Record<string, number> = { belum: 0, scheduled: 0, ongoing: 0, closed: 0 };
    for (const r of rows) {
        const key = r.status && r.status in out ? r.status : 'belum';
        out[key] = (out[key] ?? 0) + Number(r.c);
    }
    return out;
}

/** Lelang boleh dikonfigurasi: belum ada, atau masih terjadwal. */
export function canKonfigurasiLelang(status: unknown): boolean {
    return status === null || status === undefined || String(status) === '' || String(status) === 'scheduled';
}

/** Lelang boleh dibuka: berstatus terjadwal. */
export function canBukaLelang(status: unknown): boolean {
    return String(status ?? '') === 'scheduled';
}

/** Lelang boleh ditutup manual: terjadwal atau berjalan. */
export function canTutupLelang(status: unknown): boolean {
    return ['scheduled', 'ongoing'].includes(String(status ?? ''));
}

/** Waktu habis: lelang berjalan yang `selesaiAktual`-nya sudah lewat harus ditutup. */
export function sudahBerakhir(status: unknown, selesaiAktual: unknown, now: Date = new Date()): boolean {
    if (String(status ?? '') !== 'ongoing' || selesaiAktual === null || selesaiAktual === undefined || String(selesaiAktual).trim() === '') {
        return false;
    }
    const t = new Date(String(selesaiAktual)).getTime();
    return Number.isFinite(t) && now.getTime() > t;
}
