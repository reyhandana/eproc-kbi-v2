import { evaluasiPeriode } from './eprocPengumumanGate.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan pengguna tahap Pengumuman di Detail Paket. */
export const PENGUMUMAN_MSG = {
    NOT_AVAILABLE: 'Data pengumuman belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap pengumuman tidak ditemukan.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    BUKAN_BERJALAN: 'Pengumuman hanya dapat diubah selama tahap pengumuman berjalan.',
    TERKUNCI: 'Pengumuman sudah diterbitkan. Tarik pengumuman terlebih dahulu untuk mengubahnya.',
    BELUM_ADA: 'Simpan data pengumuman terlebih dahulu.',
    SUDAH_TERBIT: 'Pengumuman sudah diterbitkan.',
    BELUM_TERBIT: 'Pengumuman belum diterbitkan.',
    ALASAN_REQUIRED: 'Alasan penarikan pengumuman wajib diisi.',
    JUDUL_REQUIRED: 'Judul pengumuman wajib diisi.',
    URAIAN_REQUIRED: 'Uraian pengumuman wajib diisi.',
    MULAI_REQUIRED: 'Waktu mulai pengumuman wajib diisi.',
    BATAS_REQUIRED: 'Batas akhir pengumuman wajib diisi.',
    WAKTU_INVALID: 'Format tanggal atau waktu tidak valid.',
    PERIODE_TERBALIK: 'Batas akhir tidak boleh lebih awal dari waktu mulai.',
    EMAIL_INVALID: 'Format email kontak tidak valid.',
    LAMPIRAN_NAMA: 'Nama lampiran wajib diisi.',
    LAMPIRAN_NOT_FOUND: 'Lampiran pengumuman tidak ditemukan.',
} as const;

/** Status pengumuman. */
export const PENGUMUMAN_STATUS = ['draf', 'diterbitkan', 'ditarik'] as const;

/** Label status untuk pengguna. */
export const PENGUMUMAN_LABEL: Record<string, string> = { draf: 'Draf', diterbitkan: 'Diterbitkan', ditarik: 'Ditarik' };

/** Nomor pengumuman: PENG-{tahun}-{urut 4 digit}. */
export function formatPengumumanNomor(tahun: number, urut: number): string {
    return `PENG-${String(tahun)}-${String(urut).padStart(4, '0')}`;
}

/** Pengumuman masih boleh diubah (draf atau ditarik). */
export function bisaDiubah(status: unknown): boolean {
    return ['draf', 'ditarik'].includes(String(status ?? 'draf'));
}

/** Pengumuman boleh diterbitkan (draf atau ditarik). */
export function bisaDiterbitkan(status: unknown): boolean {
    return bisaDiubah(status);
}

/** Pengumuman boleh ditarik (hanya yang sedang diterbitkan). */
export function bisaDitarik(status: unknown): boolean {
    return String(status ?? '') === 'diterbitkan';
}

/** Tanggal/waktu opsional → Date atau null; galat bila format tidak valid. */
export function parseWaktuOpt(value: unknown): Date | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) {
        throw errValidate(PENGUMUMAN_MSG.WAKTU_INVALID);
    }
    return d;
}

/** Teks opsional (trim, dipotong) atau null. */
export function textOpt(value: unknown, max: number): string | null {
    const s = String(value ?? '').trim();
    return s === '' ? null : s.slice(0, max);
}

/** Periode: bila keduanya terisi, batas akhir tidak boleh lebih awal dari mulai. */
export function validatePeriode(mulai: Date | null, batas: Date | null): void {
    if (mulai && batas && batas.getTime() < mulai.getTime()) {
        throw errValidate(PENGUMUMAN_MSG.PERIODE_TERBALIK);
    }
}

/** Nilai pengumuman hasil normalisasi (siap simpan). */
export type PengumumanValues = {
    pengumuman_judul: string | null;
    pengumuman_uraian: string | null;
    pengumuman_mulai: Date | null;
    pengumuman_batas_akhir: Date | null;
    pengumuman_kontak_nama: string | null;
    pengumuman_kontak_email: string | null;
    pengumuman_kontak_telp: string | null;
    pendaftaran_mulai: Date | null;
    pendaftaran_batas_akhir: Date | null;
};

/** Normalisasi isian simpan (draf boleh belum lengkap); periode dan email divalidasi bila terisi. */
export function parsePengumuman(p: Record<string, unknown>): PengumumanValues {
    const mulai = parseWaktuOpt(p.mulai);
    const batas = parseWaktuOpt(p.batas_akhir);
    validatePeriode(mulai, batas);
    const daftarMulai = parseWaktuOpt(p.pendaftaran_mulai);
    const daftarBatas = parseWaktuOpt(p.pendaftaran_batas_akhir);
    const daftar = evaluasiPeriode(daftarMulai, daftarBatas);
    if (!daftar.ok) throw errValidate(daftar.alasan ?? PENGUMUMAN_MSG.PERIODE_TERBALIK);
    const email = textOpt(p.kontak_email, 150);
    if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw errValidate(PENGUMUMAN_MSG.EMAIL_INVALID);
    }
    return {
        pengumuman_judul: textOpt(p.judul, 500),
        pengumuman_uraian: textOpt(p.uraian, 8000),
        pengumuman_mulai: mulai,
        pengumuman_batas_akhir: batas,
        pengumuman_kontak_nama: textOpt(p.kontak_nama, 150),
        pengumuman_kontak_email: email,
        pengumuman_kontak_telp: textOpt(p.kontak_telp, 40),
        pendaftaran_mulai: daftarMulai,
        pendaftaran_batas_akhir: daftarBatas,
    };
}

/** Bahan pemeriksaan kelengkapan. */
export type KelengkapanInput = {
    judul?: unknown;
    uraian?: unknown;
    mulai?: unknown;
    batas_akhir?: unknown;
    jumlah_persyaratan: number;
    jumlah_dokumen_publik: number;
};

/** Hasil kelengkapan: `wajib` memblokir terbit, `peringatan` hanya informasi. */
export type Kelengkapan = { wajib: string[]; peringatan: string[] };

/** Periksa kelengkapan pengumuman sebelum diterbitkan. */
export function cekKelengkapan(v: KelengkapanInput): Kelengkapan {
    const wajib: string[] = [];
    const peringatan: string[] = [];
    if (String(v.judul ?? '').trim() === '') wajib.push(PENGUMUMAN_MSG.JUDUL_REQUIRED);
    if (String(v.uraian ?? '').trim() === '') wajib.push(PENGUMUMAN_MSG.URAIAN_REQUIRED);
    const mulai = v.mulai ? new Date(String(v.mulai)) : null;
    const batas = v.batas_akhir ? new Date(String(v.batas_akhir)) : null;
    if (!mulai || Number.isNaN(mulai.getTime())) wajib.push(PENGUMUMAN_MSG.MULAI_REQUIRED);
    if (!batas || Number.isNaN(batas.getTime())) wajib.push(PENGUMUMAN_MSG.BATAS_REQUIRED);
    if (mulai && batas && !Number.isNaN(mulai.getTime()) && !Number.isNaN(batas.getTime()) && batas.getTime() < mulai.getTime()) {
        wajib.push(PENGUMUMAN_MSG.PERIODE_TERBALIK);
    }
    if (v.jumlah_persyaratan <= 0) peringatan.push('Belum ada persyaratan yang dipilih untuk paket ini.');
    if (v.jumlah_dokumen_publik <= 0) peringatan.push('Belum ada dokumen atau lampiran yang dapat dilihat penyedia.');
    return { wajib, peringatan };
}

/** Persen kelengkapan isian wajib + opsional (judul, uraian, mulai, batas, kontak, lampiran/dokumen). */
export function persenKelengkapan(v: KelengkapanInput & { kontak?: unknown }): number {
    const butir = [
        String(v.judul ?? '').trim() !== '',
        String(v.uraian ?? '').trim() !== '',
        Boolean(v.mulai),
        Boolean(v.batas_akhir),
        String(v.kontak ?? '').trim() !== '',
        v.jumlah_dokumen_publik > 0,
    ];
    return Math.round((butir.filter(Boolean).length / butir.length) * 100);
}
