import { BIDDING_RULE_MSG, isWithinRoundWindow, validateCeilingHarga, validatePerbaikanHarga } from '../../../_shared/eprocBiddingRules.js';

/** Pesan pengguna Pemasukan SPH sisi penyedia. */
export const SPH_MSG = {
    NOT_AVAILABLE: 'Data penawaran belum tersedia. Hubungi administrator.',
    RONDE_NOT_FOUND: 'Ronde penawaran tidak ditemukan.',
    BELUM_ADA_RONDE: 'Pemasukan penawaran belum dibuka oleh panitia.',
    BUKAN_PESERTA: 'Anda tidak diikutsertakan pada pemasukan penawaran ini.',
    RONDE_TUTUP: 'Pemasukan penawaran tidak sedang berjalan.',
    DI_LUAR_JENDELA: 'Di luar jendela waktu pemasukan penawaran.',
    WAJIB_DOKUMEN: 'Lampirkan dokumen penawaran (surat penawaran harga).',
    WAJIB_HARGA: 'Isi harga penawaran.',
    DOKUMEN_JENIS: 'Jenis dokumen tidak dikenal.',
} as const;

/** Jenis dokumen penawaran yang dapat dipilih penyedia. */
export const SPH_DOKUMEN_JENIS = ['sph', 'teknis', 'lainnya'] as const;

/** Label jenis dokumen penawaran. */
export const SPH_DOKUMEN_LABEL: Record<string, string> = { sph: 'Surat Penawaran Harga', teknis: 'Dokumen Teknis', lainnya: 'Lainnya' };

/** Bahan keputusan boleh/tidaknya penawaran dikirim. */
export type KirimInput = {
    rondeStatus: string;
    mulai: unknown;
    selesai: unknown;
    pesertaStatus: string | null;
    wajibDokumen: boolean;
    wajibHarga: boolean;
    harga: number | null;
    jumlahDokumen: number;
    ceilingAktif: boolean;
    /** Harga terendah ronde sebelumnya yang sudah ditutup (null = tidak berlaku). */
    hargaTerendahSebelumnya: number | null;
    perbaikanAktif: boolean;
    /** Harga penyedia sendiri di ronde sebelumnya. */
    hargaSayaSebelumnya: number | null;
    now: Date;
};

/** Pemeriksaan pengiriman penawaran: kembalikan pesan galat pertama atau null bila lolos. */
export function evaluasiPengiriman(i: KirimInput): string | null {
    if (i.pesertaStatus !== 'included') return SPH_MSG.BUKAN_PESERTA;
    if (i.rondeStatus !== 'ongoing') return SPH_MSG.RONDE_TUTUP;
    if (!isWithinRoundWindow(i.mulai, i.selesai, i.now)) return SPH_MSG.DI_LUAR_JENDELA;
    if (i.wajibDokumen && i.jumlahDokumen === 0) return SPH_MSG.WAJIB_DOKUMEN;
    if (i.wajibHarga && i.harga === null) return SPH_MSG.WAJIB_HARGA;
    if (i.ceilingAktif && i.harga !== null) {
        const e = validateCeilingHarga(i.harga, i.hargaTerendahSebelumnya);
        if (e) return e;
    }
    if (i.perbaikanAktif && i.harga !== null) {
        const e = validatePerbaikanHarga(i.harga, i.hargaSayaSebelumnya);
        if (e) return e;
    }
    return null;
}

export { BIDDING_RULE_MSG };
