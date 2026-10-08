import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna penetapan pemenang di Detail Paket. */
export const PTP_MSG = {
    NOT_AVAILABLE: 'Data penetapan belum tersedia. Hubungi administrator.',
    TAHAP_NOT_FOUND: 'Tahap penetapan pemenang tidak ditemukan.',
    STAFF_ONLY: 'Fitur ini hanya untuk panitia pengadaan.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    HASIL_KOSONG: 'Penetapan memerlukan hasil evaluasi. Selesaikan penilaian dan evaluasi terlebih dahulu.',
    VENDOR_BUKAN_HASIL: 'Penyedia yang dipilih harus ada di hasil evaluasi paket ini.',
    VENDOR_REQUIRED: 'Pilih penyedia pemenang.',
    SUDAH_DITETAPKAN: 'Pemenang sudah ditetapkan untuk paket ini.',
    STATUS_ILLEGAL: 'Status penetapan tidak mengizinkan aksi ini.',
    BELUM_REKOMENDASI: 'Rekomendasikan pemenang terlebih dahulu.',
    SPP_NOMOR: 'Nomor surat penetapan wajib diisi.',
    SPP_TANGGAL: 'Tanggal surat penetapan wajib diisi dan harus valid.',
    SPP_BERKAS: 'Unggah berkas surat penetapan pemenang terlebih dahulu.',
    PENETAP_NAMA: 'Nama penetap wajib diisi.',
    ALASAN_BATAL: 'Alasan pembatalan wajib diisi.',
    BELUM_DITETAPKAN: 'Pemenang belum ditetapkan.',
    SUDAH_ADA_KONTRAK: 'Paket sudah memiliki kontrak, penetapan tidak dapat dibatalkan.',
} as const;

/** Baris ranking ringkas untuk salinan JSONB dasar penetapan. */
export type RankingRow = {
    evaluasi_hasil_id: string;
    vendor_id: string;
    vendor_nama?: string | null;
    evaluasi_hasil_rank: number | null;
    evaluasi_hasil_nilai_akhir: number | string | null;
};

/** Salin ranking evaluasi_hasil ke objek JSONB dasar penetapan (tanpa menghitung ulang). */
export function buildDasarRanking(rows: RankingRow[], paketId: string, copiedAt: string = new Date().toISOString()): Record<string, unknown> {
    return {
        paket_id: paketId,
        copied_at: copiedAt,
        source: 'evaluasi_hasil',
        ranking: rows.map((r) => ({
            evaluasi_hasil_id: r.evaluasi_hasil_id,
            vendor_id: r.vendor_id,
            vendor_nama: r.vendor_nama ?? null,
            rank: r.evaluasi_hasil_rank,
            nilai_akhir: r.evaluasi_hasil_nilai_akhir === null ? null : Number(r.evaluasi_hasil_nilai_akhir),
        })),
    };
}

/** Rekomendasi boleh dibuat/diubah dari draft, direkomendasikan, pending_approval, atau dibatalkan (pilih ulang). */
export function bisaRekomendasi(status: unknown): boolean {
    return ['draft', 'direkomendasikan', 'pending_approval', 'dibatalkan'].includes(String(status ?? 'draft'));
}

/** Penetapan boleh dilakukan dari direkomendasikan atau pending_approval. */
export function bisaTetapkan(status: unknown): boolean {
    return ['direkomendasikan', 'pending_approval'].includes(String(status ?? ''));
}

/** Pembatalan hanya dari status ditetapkan. */
export function bisaBatal(status: unknown): boolean {
    return String(status ?? '') === 'ditetapkan';
}

/** Teks wajib (trim) atau galat pengguna. */
function need(v: unknown, message: string, max = 255): string {
    const s = String(v ?? '').trim();
    if (s === '') {
        throw errValidate(message);
    }
    return s.slice(0, max);
}

/** Teks opsional (trim) atau null. */
function opt(v: unknown, max = 4000): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s.slice(0, max);
}

/** Data surat penetapan hasil normalisasi. */
export type DataTetapkan = {
    spp_nomor: string;
    spp_tanggal: Date;
    spp_url: string;
    penetap_nama: string;
    penetap_jabatan: string | null;
    penetapan_catatan: string | null;
};

/** Validasi payload penetapan: nomor, tanggal valid, berkas SPP, dan nama penetap wajib. */
export function parseTetapkan(p: Record<string, unknown>): DataTetapkan {
    const nomor = need(p.spp_nomor, PTP_MSG.SPP_NOMOR, 100);
    const tglRaw = String(p.spp_tanggal ?? '').trim();
    const tgl = new Date(tglRaw);
    if (tglRaw === '' || Number.isNaN(tgl.getTime())) {
        throw errValidate(PTP_MSG.SPP_TANGGAL);
    }
    const url = String(p.spp_url ?? '').trim();
    if (url === '') {
        throw errValidate(PTP_MSG.SPP_BERKAS);
    }
    return {
        spp_nomor: nomor,
        spp_tanggal: tgl,
        spp_url: url.slice(0, 1000),
        penetap_nama: need(p.penetap_nama, PTP_MSG.PENETAP_NAMA, 150),
        penetap_jabatan: opt(p.penetap_jabatan, 150),
        penetapan_catatan: opt(p.penetapan_catatan),
    };
}

/** Alasan pembatalan wajib. */
export function parseBatal(p: Record<string, unknown>): string {
    return need(p.alasan, PTP_MSG.ALASAN_BATAL, 2000);
}
