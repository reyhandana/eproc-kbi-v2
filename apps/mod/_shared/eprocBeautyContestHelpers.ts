import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna fitur beauty contest. */
export const BC_MSG = {
    TAHAP_NOT_FOUND: 'Tahap beauty contest tidak ditemukan.',
    SESI_NOT_FOUND: 'Jadwal beauty contest belum dibuat untuk tahap ini.',
    NOT_AVAILABLE: 'Data beauty contest belum tersedia. Hubungi administrator.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    STATUS_INVALID: 'Status tidak dikenal.',
    SELESAI: 'Beauty contest sudah selesai, data tidak dapat diubah lagi.',
    PESERTA_NOT_FOUND: 'Data penyedia pada beauty contest tidak ditemukan.',
    SKOR_INVALID: 'Skor harus berupa angka nol atau lebih.',
    BERKAS_NOT_FOUND: 'Berkas tidak ditemukan.',
    BERKAS_INVALID: 'Berkas tidak valid. Unggah ulang berkas Anda.',
    OWN_ONLY: 'Anda hanya dapat mengelola data penyedia Anda sendiri.',
    VENDOR_REQUIRED: 'Pilih penyedia untuk sesi beauty contest ini.',
    VENDOR_BUKAN_PESERTA: 'Penyedia tersebut bukan peserta paket ini.',
    VENDOR_SESI_AKTIF: 'Penyedia ini sudah memiliki sesi beauty contest yang masih aktif. Batalkan atau selesaikan sesi itu terlebih dahulu.',
    DIBATALKAN: 'Sesi beauty contest sudah dibatalkan, data tidak dapat diubah. Buat sesi baru bila perlu.',
    BATAL_ALASAN: 'Alasan pembatalan wajib diisi.',
    BATAL_TIDAK_AKTIF: 'Hanya sesi yang masih dijadwalkan yang dapat dibatalkan.',
    BATAL_SUDAH_MULAI: 'Sesi yang sudah dimulai tidak dapat dibatalkan.',
    MULAI_STATUS: 'Hanya sesi yang masih dijadwalkan yang dapat dimulai.',
    SELESAI_STATUS: 'Hanya sesi yang sedang berlangsung yang dapat diselesaikan.',
    TAHAP_BUKAN_BERJALAN: 'Tahap beauty contest belum dibuka atau sudah ditutup.',
    LINK_REQUIRED: 'Tautan meet wajib diisi untuk sesi online.',
    LOKASI_REQUIRED: 'Alamat / lokasi wajib diisi untuk sesi onsite.',
    URL_INVALID: 'Tautan tidak valid. Gunakan URL yang diawali http:// atau https://.',
} as const;

/** Status pelaksanaan sesi; dibatalkan = riwayat (penyedia boleh dibuatkan sesi baru). */
export const SESI_STATUS = ['dijadwalkan', 'berlangsung', 'selesai', 'dibatalkan'] as const;

/** Status sesi yang masih aktif (maks. satu per penyedia per tahap). */
export const SESI_STATUS_AKTIF = ['dijadwalkan', 'berlangsung'] as const;

/** Sesi masih aktif (dijadwalkan | berlangsung). */
export function isSesiAktif(status: unknown): boolean {
    return (SESI_STATUS_AKTIF as readonly string[]).includes(String(status ?? ''));
}

/** Pembatalan hanya untuk sesi yang masih dijadwalkan (belum dimulai); selain itu galat pengguna. */
export function assertBolehDibatalkan(status: unknown): void {
    const st = String(status ?? '');
    if (st === 'berlangsung') throw errValidate(BC_MSG.BATAL_SUDAH_MULAI);
    if (st !== 'dijadwalkan') throw errValidate(BC_MSG.BATAL_TIDAK_AKTIF);
}

/** Sesi boleh diubah datanya (kehadiran/skor/jadwal): bukan selesai dan bukan dibatalkan. */
export function assertSesiBisaDiubah(status: unknown): void {
    const st = String(status ?? '');
    if (st === 'dibatalkan') throw errValidate(BC_MSG.DIBATALKAN);
    if (st === 'selesai') throw errValidate(BC_MSG.SELESAI);
}

/** Transisi status ruang kerja: mulai (dijadwalkan → berlangsung) / selesai (berlangsung → selesai). */
export function nextSesiStatus(current: unknown, aksi: 'mulai' | 'selesai'): 'berlangsung' | 'selesai' {
    const st = String(current ?? '');
    if (st === 'dibatalkan') throw errValidate(BC_MSG.DIBATALKAN);
    if (aksi === 'mulai') {
        if (st !== 'dijadwalkan') throw errValidate(BC_MSG.MULAI_STATUS);
        return 'berlangsung';
    }
    if (st !== 'berlangsung') throw errValidate(BC_MSG.SELESAI_STATUS);
    return 'selesai';
}

/** Tautan http(s) opsional: kosong → null; selain http/https → galat pengguna. */
export function optUrl(value: unknown, max = 500): string | null {
    const s = String(value ?? '').trim();
    if (s === '') return null;
    if (!/^https?:\/\//i.test(s) || s.length > max) throw errValidate(BC_MSG.URL_INVALID);
    return s;
}

/** Kolom urut daftar sesi (whitelist → kolom SQL). */
const SESI_SORT_COLUMNS = {
    paket: 'p.paket_judul',
    vendor: 'v.vendor_nama',
    kode: 'p.paket_kode',
    mulai: 's.sesi_mulai',
    status: 's.sesi_status',
    tahun: 'p.tahun_anggaran',
} as const;

/** Urutan daftar sesi: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveSesiSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(SESI_SORT_COLUMNS, key)) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: SESI_SORT_COLUMNS[key as keyof typeof SESI_SORT_COLUMNS], dir };
}

/** Nomor sesi: BC-{tahun}-{urut 4 digit}. */
export function formatBcNomor(tahun: number, urut: number): string {
    return `BC-${String(tahun)}-${String(urut).padStart(4, '0')}`;
}

/** Skor opsional: kosong → null; harus angka ≥ 0. */
export function parseSkor(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate(BC_MSG.SKOR_INVALID);
    }
    return Math.round(n * 100) / 100;
}

/** Hitung ringkasan status dari baris {status, c}; "belum" untuk tahap tanpa sesi. */
export function foldStatusCounts(rows: { status: string | null; c: number | string }[]): Record<string, number> {
    const out: Record<string, number> = { belum: 0, dijadwalkan: 0, berlangsung: 0, selesai: 0, dibatalkan: 0 };
    for (const r of rows) {
        const key = r.status && r.status in out ? r.status : 'belum';
        out[key] = (out[key] ?? 0) + Number(r.c);
    }
    return out;
}

/** Jenis berkas sesi: lampiran = dari panitia; paparan = bahan presentasi yang diunggah penyedia (E-Beauty Contest). */
export const BC_BERKAS_JENIS = ['berita_acara', 'materi', 'lampiran', 'paparan', 'lainnya'] as const;

/** Label metode untuk pengguna (kode DB hybrid = E-Beauty Contest, seperti E-Aanwijzing). */
export const BC_METODE_LABEL: Record<string, string> = { offline: 'Onsite', online: 'Online', hybrid: 'E-Beauty Contest' };

/** Akses sesi per metode: online → tautan wajib; offline → lokasi wajib (+ peta opsional); hybrid (E-Beauty Contest) → tanpa lokasi/tautan (berlangsung di sistem). */
export function normalizeBcAkses(
    metode: string,
    input: { lokasi?: unknown; link?: unknown; map_url?: unknown },
): { lokasi: string | null; link: string | null; map_url: string | null } {
    const lokasi = String(input.lokasi ?? '').trim().slice(0, 255);
    if (metode === 'online') {
        const link = optUrl(input.link);
        if (link === null) throw errValidate(BC_MSG.LINK_REQUIRED);
        return { lokasi: lokasi || null, link, map_url: null };
    }
    if (metode === 'offline') {
        if (lokasi === '') throw errValidate(BC_MSG.LOKASI_REQUIRED);
        return { lokasi, link: null, map_url: optUrl(input.map_url) };
    }
    return { lokasi: null, link: null, map_url: null };
}

/** Label status sesi untuk pengguna. */
export const SESI_STATUS_LABEL: Record<string, string> = {
    dijadwalkan: 'Dijadwalkan',
    berlangsung: 'Berlangsung',
    selesai: 'Selesai',
    dibatalkan: 'Dibatalkan',
};
