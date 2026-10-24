/**
 * Peta kode tahap → modul daftar tahap lama (dibuka dari panel generik sampai tahap punya kertas kerja sendiri).
 * Kode mengikuti `md_tahap.tahap_kode`; modul = folder `apps/mod/stage-*`.
 */
export const STAGE_MODULES = {
  beauty_contest: { module_id: 'stage-beauty-contest', name: 'Beauty Contest', icon: 'pi pi-star' },
  penawaran_harga: { module_id: 'stage-pemasukan-penawaran', name: 'Pemasukan Penawaran', icon: 'pi pi-inbox' },
  evaluasi_teknis: { module_id: 'stage-evaluasi-teknis', name: 'Evaluasi Teknis', icon: 'pi pi-list-check' },
  klarifikasi_negosiasi: { module_id: 'stage-negosiasi', name: 'Klarifikasi & Negosiasi', icon: 'pi pi-comments' },
  masa_sanggah: { module_id: 'stage-masa-sanggah', name: 'Masa Sanggah', icon: 'pi pi-megaphone' },
  reverse_auction: { module_id: 'stage-reverse-auction', name: 'Reverse Auction', icon: 'pi pi-chart-line' },
  prakualifikasi: { module_id: 'stage-prakualifikasi', name: 'Prakualifikasi', icon: 'pi pi-verified' },
  kontrak: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  po_spk: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  agreement: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  bast: { module_id: 'contract-bast', name: 'BAST', icon: 'pi pi-check-square' },
  kick_off: { module_id: 'contract-closure', name: 'Penutupan Kontrak', icon: 'pi pi-file-edit' },
  penetapan_pemenang: { module_id: 'penetapan', name: 'Penetapan Pemenang', icon: 'pi pi-trophy' },
  pascakualifikasi: { module_id: 'stage-pascakualifikasi', name: 'Pascakualifikasi', icon: 'pi pi-verified' },
};

/**
 * Modul daftar untuk kode tahap (undefined bila tidak ada).
 * @param {string|null|undefined} kode
 */
export function stageModuleFor(kode) {
  return STAGE_MODULES[String(kode ?? '').toLowerCase()];
}
