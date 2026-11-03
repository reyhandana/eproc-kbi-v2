/** Label sumber keikutsertaan. */
export const SUMBER_LABEL = { undangan: 'Diundang', apply: 'Apply' };

/** Nada + ikon + label status keikutsertaan (kunci = StatusSaya server). */
export const SAYA_STATUS = {
  mengikuti: { label: 'Mengikuti', tone: 'info', icon: 'pi pi-spinner' },
  menang: { label: 'Pemenang', tone: 'active', icon: 'pi pi-trophy' },
  tidak_lolos: { label: 'Tidak terpilih', tone: 'inactive', icon: 'pi pi-times-circle' },
  selesai: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
  dibatalkan: { label: 'Dibatalkan', tone: 'danger', icon: 'pi pi-ban' },
};

/** Opsi filter status Paket Saya. */
export const SAYA_FILTER_OPTIONS = [
  { label: 'Semua Status', value: '' },
  ...Object.entries(SAYA_STATUS).map(([value, s]) => ({ label: s.label, value })),
];

/** Opsi filter status pengumuman. */
export const PENGUMUMAN_FILTER_OPTIONS = [
  { label: 'Sedang dibuka', value: 'aktif' },
  { label: 'Sudah berakhir', value: 'berakhir' },
  { label: 'Semua', value: 'semua' },
];

/** Opsi filter jenis: tender terbuka vs undangan panitia. */
export const PENGUMUMAN_JENIS_OPTIONS = [
  { label: 'Semua jenis', value: 'semua' },
  { label: 'Tender', value: 'tender' },
  { label: 'Undangan', value: 'undangan' },
];

/** Status tampil satu pengumuman (nada pil + label) dari baris server. */
export function pengumumanStatus(row) {
  if (row.sudah_apply) return { label: 'Sudah Apply', tone: 'info', icon: 'pi pi-check' };
  if (row.berakhir) return { label: 'Ditutup', tone: 'inactive', icon: 'pi pi-lock' };
  if (row.diundang) {
    if (row.segera) return { label: 'Segera berakhir', tone: 'warn', icon: 'pi pi-clock' };
    return { label: 'Dibuka', tone: 'active', icon: 'pi pi-megaphone' };
  }
  if (!row.bisa_apply) return { label: 'Tidak tersedia', tone: 'inactive', icon: 'pi pi-minus-circle' };
  if (row.segera) return { label: 'Segera berakhir', tone: 'warn', icon: 'pi pi-clock' };
  return { label: 'Dibuka', tone: 'active', icon: 'pi pi-megaphone' };
}

/** Teks sisa waktu ramah ("3 hari lagi", "Berakhir hari ini", "Sudah berakhir"). */
export function sisaText(row) {
  const s = row.sisa_hari;
  if (s === null || s === undefined) return '';
  if (row.berakhir) return 'Sudah berakhir';
  if (s <= 0) return 'Berakhir hari ini';
  return `${s} hari lagi`;
}

/** Baris kode proc di bawah judul: kode paket + nomor pengumuman bila keduanya ada. */
export function pengumumanKodeProc(row) {
  const kode = String(row?.paket_kode ?? '').trim();
  const nomor = String(row?.nomor ?? '').trim();
  if (kode && nomor && kode !== nomor) return `${kode} · ${nomor}`;
  return kode || nomor || '';
}

/** Label jenis pemenuhan persyaratan saat apply. */
export const JENIS_LABEL = { upload: 'Berkas diunggah', profil: 'Dokumen profil', pernyataan: 'Pernyataan penyedia' };

/** Label status tahap untuk penyedia. */
export const TAHAP_STATUS_LABEL = { pending: 'Belum dimulai', ongoing: 'Berjalan', closed: 'Selesai', skipped: 'Dilewati' };
