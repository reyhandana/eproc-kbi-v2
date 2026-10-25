/** Label status tahap untuk pengguna. */
export const TAHAP_LABEL = { pending: 'Menunggu', ongoing: 'Berjalan', closed: 'Selesai', skipped: 'Dilewati' };

/** Ikon PrimeIcons per kode tahap. */
export const TAHAP_ICON = {
  pengumuman: 'pi pi-megaphone',
  undangan: 'pi pi-megaphone',
  kualifikasi: 'pi pi-verified',
  prakualifikasi: 'pi pi-verified',
  pascakualifikasi: 'pi pi-verified',
  aanwijzing: 'pi pi-comments',
  beauty_contest: 'pi pi-star',
  bidding: 'pi pi-tag',
  penawaran_harga: 'pi pi-tag',
  e_bidding: 'pi pi-tag',
  evaluasi: 'pi pi-search',
  klarifikasi_negosiasi: 'pi pi-sync',
  reverse_auction: 'pi pi-chart-line',
  penetapan_pemenang: 'pi pi-trophy',
  masa_sanggah: 'pi pi-exclamation-triangle',
  kontrak: 'pi pi-file',
  po_spk: 'pi pi-file',
};

/** Penjelasan singkat tiap tahap (untuk pengguna). */
export const TAHAP_DESC = {
  pengumuman: 'Paket diumumkan atau undangan dikirim kepada calon penyedia beserta persyaratan dan dokumen pengadaan.',
  undangan: 'Paket diumumkan atau undangan dikirim kepada calon penyedia beserta persyaratan dan dokumen pengadaan.',
  kualifikasi: 'Penilaian kualifikasi penyedia (prakualifikasi / pascakualifikasi).',
  aanwijzing: 'Penjelasan pekerjaan, presensi penyedia, serta tanya jawab sebelum penawaran.',
  beauty_contest: 'Presentasi dan seleksi awal penyedia.',
  bidding: 'Penyedia memasukkan penawaran; harga dapat tersegel sampai dibuka panitia.',
  penawaran_harga: 'Penyedia memasukkan penawaran; harga dapat tersegel sampai dibuka panitia.',
  evaluasi: 'Penilaian penyedia dan peringkat hasil evaluasi.',
  klarifikasi_negosiasi: 'Klarifikasi dan negosiasi harga dengan penyedia peringkat teratas.',
  reverse_auction: 'Lelang turun harga antar penyedia.',
  penetapan_pemenang: 'Penetapan penyedia pemenang berdasarkan hasil evaluasi.',
  masa_sanggah: 'Penyedia dapat mengajukan sanggahan atas hasil penetapan.',
  kontrak: 'Penyusunan dan pengesahan kontrak dengan pemenang.',
};

/** Ikon tahap (fallback lingkaran). */
export function tahapIcon(kode) {
  return TAHAP_ICON[kode] || 'pi pi-circle';
}

/** Label status tahap (fallback nilai mentah). */
export function tahapStatusLabel(s) {
  return TAHAP_LABEL[s] || s || '—';
}
