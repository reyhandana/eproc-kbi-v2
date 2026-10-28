import type { Knex } from 'knex';

/** Konteks hapus data satu tahap (di dalam transaksi pemanggil). */
export type ResetCtx = {
    tenantId: string;
    paketId: string;
    tahapId: string;
    /** `md_tahap.tahap_kode` huruf kecil. */
    kode: string;
};

/** Jumlah baris terhapus per tabel (hanya tabel yang benar-benar terhapus). */
export type ResetHasil = Record<string, number>;

/**
 * Tabel yang menyimpan data tahap lewat `paket_tahap_id` — dibersihkan untuk SEMUA kode tahap.
 * Anak tabel (jawaban, berkas, submission, bid, peserta, dst.) ikut terhapus lewat FK cascade.
 */
export const TABEL_DATA_PER_TAHAP = [
    'aanwijzing',
    'beauty_contest_sesi',
    'beauty_contest',
    'bidding_pengaturan',
    'bidding_ronde',
    'penawaran_pemeriksaan',
    'kualifikasi',
    'lelang',
    'paket_pengumuman',
] as const;

/** Cek tabel ada (skema opsional di lingkungan lama). */
async function adaTabel(trx: Knex.Transaction, tabel: string): Promise<boolean> {
    return trx.schema.hasTable(tabel);
}

/** Hapus baris tabel menurut filter; catat jumlahnya bila ada yang terhapus. */
async function hapus(
    trx: Knex.Transaction,
    hasil: ResetHasil,
    tabel: string,
    where: (q: Knex.QueryBuilder) => Knex.QueryBuilder,
): Promise<void> {
    if (!(await adaTabel(trx, tabel))) return;
    const n = await where(trx(tabel)).del();
    if (n > 0) hasil[tabel] = (hasil[tabel] ?? 0) + n;
}

/** Id kontrak paket ini (kosong bila tabel belum ada). */
async function kontrakIds(trx: Knex.Transaction, c: ResetCtx): Promise<string[]> {
    if (!(await adaTabel(trx, 'contract'))) return [];
    const rows = (await trx('contract').where({ paket_id: c.paketId, instansi_id: c.tenantId }).select('contract_id')) as { contract_id: string }[];
    return rows.map((r) => String(r.contract_id));
}

/**
 * Hapus data khusus tahap yang tersimpan per paket (bukan per tahap), menurut kode tahap.
 * Tiap fungsi hanya menyentuh data yang dimiliki tahap itu; data tahap sebelumnya tidak disentuh.
 */
const HAPUS_PER_KODE: Record<string, (trx: Knex.Transaction, c: ResetCtx, hasil: ResetHasil) => Promise<void>> = {
    // Penilaian teknis + hasil evaluasi (peringkat) yang dihasilkan tahap ini.
    evaluasi: async (trx, c, hasil) => {
        const byPaket = (q: Knex.QueryBuilder) => q.where({ paket_id: c.paketId, instansi_id: c.tenantId });
        await hapus(trx, hasil, 'evaluasi_penilaian_head', byPaket);
        await hapus(trx, hasil, 'evaluasi_penilaian', byPaket);
        await hapus(trx, hasil, 'evaluasi_skor', byPaket);
        await hapus(trx, hasil, 'evaluasi_hasil', byPaket);
    },
    // Putaran klarifikasi / negosiasi harga (rincian ikut cascade).
    klarifikasi_negosiasi: async (trx, c, hasil) => {
        await hapus(trx, hasil, 'negosiasi', (q) => q.where({ paket_id: c.paketId, instansi_id: c.tenantId }));
    },
    // Penetapan pemenang.
    penetapan_pemenang: async (trx, c, hasil) => {
        await hapus(trx, hasil, 'penetapan', (q) => q.where({ paket_id: c.paketId, instansi_id: c.tenantId }));
    },
    // Sanggahan penyedia (dokumen ikut cascade).
    masa_sanggah: async (trx, c, hasil) => {
        await hapus(trx, hasil, 'sanggah', (q) => q.where({ paket_id: c.paketId, instansi_id: c.tenantId }));
    },
    // PO/SPK dari kontrak paket; kontrak itu sendiri milik tahap Kontrak.
    po_spk: async (trx, c, hasil) => {
        const ids = await kontrakIds(trx, c);
        if (ids.length) await hapus(trx, hasil, 'po_spk', (q) => q.whereIn('contract_id', ids));
    },
    // Kontrak beserta turunannya (versi, legal, BAST, kick-off, PO/SPK lewat cascade) dan tanda tangan elektronik.
    kontrak: async (trx, c, hasil) => {
        const ids = await kontrakIds(trx, c);
        if (!ids.length) return;
        await hapus(trx, hasil, 'tte_dokumen', (q) => q.where({ tte_entitas: 'kontrak' }).whereIn('tte_entitas_id', ids));
        await hapus(trx, hasil, 'contract', (q) => q.whereIn('contract_id', ids));
    },
};

/**
 * Hapus seluruh data operasional satu tahap (dipanggil saat «kembali ke tahap sebelumnya»).
 * Wajib dijalankan di dalam transaksi; berkas fisik di penyimpanan tidak dihapus.
 */
export async function hapusDataTahap(trx: Knex.Transaction, c: ResetCtx): Promise<ResetHasil> {
    const hasil: ResetHasil = {};
    // Data per tahap (generik): hapus untuk apa pun kode tahapnya.
    for (const tabel of TABEL_DATA_PER_TAHAP) {
        // paket_pengumuman tidak punya instansi_id (skrip 443); isolasi lewat paket_tahap_id.
        if (tabel === 'paket_pengumuman') {
            await hapus(trx, hasil, tabel, (q) => q.where({ paket_tahap_id: c.tahapId }));
        } else {
            await hapus(trx, hasil, tabel, (q) => q.where({ paket_tahap_id: c.tahapId, instansi_id: c.tenantId }));
        }
    }
    // Data per paket milik kode tahap ini.
    await HAPUS_PER_KODE[c.kode]?.(trx, c, hasil);
    return hasil;
}
