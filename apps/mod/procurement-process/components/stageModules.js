/**
 * Peta kode tahap → modul daftar tahap lama (dibuka dari panel generik sampai tahap punya kertas kerja sendiri).
 * Kode mengikuti `md_tahap.tahap_kode` (remap katalog 268).
 */
export const STAGE_MODULES = {
  pengumuman: { module_id: 'stage-pengumuman', name: 'Pengumuman', icon: 'pi pi-megaphone' },
  undangan: { module_id: 'stage-pengumuman', name: 'Pengumuman', icon: 'pi pi-megaphone' },
  kualifikasi: { module_id: 'stage-kualifikasi', name: 'Kualifikasi', icon: 'pi pi-verified' },
  prakualifikasi: { module_id: 'stage-kualifikasi', name: 'Kualifikasi', icon: 'pi pi-verified' },
  pascakualifikasi: { module_id: 'stage-kualifikasi', name: 'Kualifikasi', icon: 'pi pi-verified' },
  beauty_contest: { module_id: 'stage-beauty-contest', name: 'Beauty Contest', icon: 'pi pi-star' },
  bidding: { module_id: 'stage-bidding', name: 'Bidding', icon: 'pi pi-inbox' },
  penawaran_harga: { module_id: 'stage-bidding', name: 'Bidding', icon: 'pi pi-inbox' },
  e_bidding: { module_id: 'stage-bidding', name: 'Bidding', icon: 'pi pi-inbox' },
  evaluasi: { module_id: 'stage-evaluasi', name: 'Evaluasi', icon: 'pi pi-list-check' },
  klarifikasi_negosiasi: { module_id: 'stage-negosiasi', name: 'Klarifikasi & Negosiasi', icon: 'pi pi-comments' },
  masa_sanggah: { module_id: 'stage-masa-sanggah', name: 'Masa Sanggah', icon: 'pi pi-megaphone' },
  reverse_auction: { module_id: 'stage-reverse-auction', name: 'Reverse Auction', icon: 'pi pi-chart-line' },
  penetapan_pemenang: { module_id: 'penetapan', name: 'Penetapan Pemenang', icon: 'pi pi-trophy' },
  kontrak: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  po_spk: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  agreement: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  bast: { module_id: 'contract-bast', name: 'BAST', icon: 'pi pi-check-square' },
  kick_off: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
};

/**
 * Modul daftar untuk kode tahap (undefined bila tidak ada).
 * @param {string|null|undefined} kode
 */
export function stageModuleFor(kode) {
  return STAGE_MODULES[String(kode ?? '').toLowerCase()];
}
