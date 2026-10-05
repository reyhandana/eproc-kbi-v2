/** Label status tahap untuk pengguna. */
export const TAHAP_LABEL = { pending: 'Menunggu', ongoing: 'Berjalan', closed: 'Selesai', skipped: 'Dilewati' };

/** Ikon PrimeIcons per kode tahap. */
export const TAHAP_ICON = {
  pengumuman: 'pi pi-megaphone',
  undangan: 'pi pi-send',
  aanwijzing: 'pi pi-comments',
  beauty_contest: 'pi pi-star',
  penawaran_harga: 'pi pi-tag',
  e_bidding: 'pi pi-tag',
  evaluasi_teknis: 'pi pi-search',
  klarifikasi_negosiasi: 'pi pi-sync',
  penetapan_pemenang: 'pi pi-trophy',
  masa_sanggah: 'pi pi-exclamation-triangle',
  po_spk: 'pi pi-file-edit',
  kontrak: 'pi pi-file',
};

/** Penjelasan singkat tiap tahap (untuk pengguna). */
export const TAHAP_DESC = {
  pengumuman: 'Paket diumumkan kepada calon penyedia beserta persyaratan dan dokumen pengadaan.',
  undangan: 'Penyedia yang diundang atau mengajukan diri mengikuti pengadaan ini.',
  aanwijzing: 'Penjelasan pekerjaan, presensi penyedia, serta tanya jawab sebelum penawaran.',
  beauty_contest: 'Presentasi dan seleksi awal penyedia.',
  penawaran_harga: 'Penyedia memasukkan penawaran harga; harga tetap tertutup sampai dibuka.',
  evaluasi_teknis: 'Penilaian teknis penyedia dan peringkat hasil evaluasi.',
  klarifikasi_negosiasi: 'Klarifikasi dan negosiasi harga dengan penyedia peringkat teratas.',
  penetapan_pemenang: 'Penetapan penyedia pemenang berdasarkan hasil evaluasi.',
  masa_sanggah: 'Penyedia dapat mengajukan sanggahan atas hasil penetapan.',
  po_spk: 'Penerbitan PO/SPK kepada pemenang.',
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
