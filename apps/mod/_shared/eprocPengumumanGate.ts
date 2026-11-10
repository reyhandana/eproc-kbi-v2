/** Pesan gerbang publikasi, undangan, dan pendaftaran. */
export const GATE_MSG = {
    PERIODE_SETENGAH: 'Isi tanggal mulai dan batas akhir pendaftaran.',
    PERIODE_URUT: 'Batas akhir pendaftaran harus setelah tanggal mulai.',
    PERIODE_KOSONG: 'Periode pendaftaran belum diisi.',
    PERIODE_BELUM: 'Periode pendaftaran belum dimulai.',
    PERIODE_LEWAT: 'Periode pendaftaran sudah berakhir.',
    PENGUMUMAN_BELUM: 'Pengumuman belum diterbitkan.',
    UNDANGAN_BELUM: 'Undangan belum terkirim.',
    TAHAP_BELUM: 'Tahap pengumuman belum berjalan.',
    TAHAP_SELESAI: 'Publikasi tidak dapat diubah karena tahap pengumuman sudah selesai.',
    SAKLAR_TERKUNCI: 'Publikasi tidak dapat dimatikan karena pengumuman sudah pernah diterbitkan.',
    TERBIT_DITOLAK: 'Pengumuman tidak diterbitkan untuk paket ini.',
} as const;

/** Masukan ubah saklar publikasi pada paket. */
export type UbahSaklarInput = {
    metodeKode: string;
    nilaiLama: boolean;
    nilaiBaru: boolean;
    tahapStatus: string | null;
    pengumumanStatus: string | null;
    diterbitkanPada: unknown;
};

/** Masukan boleh/tidaknya penyedia mendaftar. */
export type DaftarInput = {
    metodeKode: string;
    pakaiPublikasi: boolean;
    pengumumanStatus: string | null;
    pendaftaranMulai: Date | null;
    pendaftaranBatas: Date | null;
    undanganTerkirim: boolean;
    tahapStatus: string;
    now: Date;
};

/** Masukan syarat menutup tahap Pengumuman. */
export type TutupInput = {
    metodeKode: string;
    pakaiPublikasi: boolean;
    pengumumanStatus: string | null;
    pendaftaranMulai: Date | null;
    pendaftaranBatas: Date | null;
    adaUndanganTerkirim: boolean;
};

/** Tender selalu memakai publikasi. Metode lain mengikuti nilai yang dikirim form. */
export function pakaiPublikasiEfektif(metodeKode: string, nilaiKlien: boolean): boolean {
    return metodeKode === 'tender' ? true : nilaiKlien === true;
}

/** Blok yang ditampilkan di tab Pengumuman. */
export function blokTampil(metodeKode: string, pakaiPublikasi: boolean) {
    const publikasi = metodeKode === 'tender' || pakaiPublikasi === true;
    return { publikasi, undangan: metodeKode !== 'tender', pendaftaran: true };
}

/** Pasangan tanggal pendaftaran. Kosong-kosong sah. Salah satu atau urutan terbalik ditolak. */
export function evaluasiPeriode(mulai: Date | null, batas: Date | null): { ok: boolean; alasan: string | null } {
    if (!mulai && !batas) return { ok: true, alasan: null };
    if (!mulai || !batas) return { ok: false, alasan: GATE_MSG.PERIODE_SETENGAH };
    if (batas.getTime() <= mulai.getTime()) return { ok: false, alasan: GATE_MSG.PERIODE_URUT };
    return { ok: true, alasan: null };
}

/** Pernah tayang: status terbit/tarik, atau cap waktu terbit tersimpan. */
export function pernahDiterbitkan(status: string | null, diterbitkanPada: unknown): boolean {
    if (status === 'diterbitkan' || status === 'ditarik') return true;
    return diterbitkanPada != null && String(diterbitkanPada).trim() !== '';
}

/** Alasan penolakan ubah saklar. Null bila boleh. */
export function alasanUbahSaklar(input: UbahSaklarInput): string | null {
    // Tender tidak punya saklar. Nilai mati dari klien ditolak, bukan diam-diam dipaksa.
    if (input.metodeKode === 'tender' && input.nilaiBaru !== true) return GATE_MSG.SAKLAR_TERKUNCI;
    const baru = pakaiPublikasiEfektif(input.metodeKode, input.nilaiBaru);
    const lama = pakaiPublikasiEfektif(input.metodeKode, input.nilaiLama);
    if (baru === lama) return null;
    if (!baru && pernahDiterbitkan(input.pengumumanStatus, input.diterbitkanPada)) {
        return GATE_MSG.SAKLAR_TERKUNCI;
    }
    if (baru && (input.tahapStatus === 'closed' || input.tahapStatus === 'skipped')) {
        return GATE_MSG.TAHAP_SELESAI;
    }
    return null;
}

/** Alasan vendor tidak boleh mendaftar. Null bila boleh. */
export function alasanDaftar(input: DaftarInput): string | null {
    if (input.tahapStatus !== 'ongoing') return GATE_MSG.TAHAP_BELUM;
    if (!input.pendaftaranMulai || !input.pendaftaranBatas) return GATE_MSG.PERIODE_KOSONG;
    if (input.now.getTime() < input.pendaftaranMulai.getTime()) return GATE_MSG.PERIODE_BELUM;
    if (input.now.getTime() > input.pendaftaranBatas.getTime()) return GATE_MSG.PERIODE_LEWAT;
    const publikasi = pakaiPublikasiEfektif(input.metodeKode, input.pakaiPublikasi);
    if (publikasi && input.pengumumanStatus !== 'diterbitkan') return GATE_MSG.PENGUMUMAN_BELUM;
    if (input.metodeKode !== 'tender' && !input.undanganTerkirim) return GATE_MSG.UNDANGAN_BELUM;
    return null;
}

/** Hambatan menutup tahap. Kosong bila syarat keras terpenuhi. */
export function closeBlockers(input: TutupInput): string[] {
    const out: string[] = [];
    const periode = evaluasiPeriode(input.pendaftaranMulai, input.pendaftaranBatas);
    if (!input.pendaftaranMulai || !input.pendaftaranBatas || !periode.ok) {
        out.push(periode.alasan && periode.alasan !== GATE_MSG.PERIODE_SETENGAH ? periode.alasan : GATE_MSG.PERIODE_KOSONG);
    }
    const publikasi = pakaiPublikasiEfektif(input.metodeKode, input.pakaiPublikasi);
    if (publikasi && input.pengumumanStatus !== 'diterbitkan') out.push(GATE_MSG.PENGUMUMAN_BELUM);
    if (input.metodeKode !== 'tender' && !input.adaUndanganTerkirim) out.push(GATE_MSG.UNDANGAN_BELUM);
    return out;
}
