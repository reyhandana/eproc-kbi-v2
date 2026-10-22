/**
 * Konfigurasi tahap Aanwijzing untuk kertas kerja (informatif) & form setup.
 * Kode DB: offline | online | hybrid — label produk: Onsite | Online | E-Aanwijzing.
 */

/** Label metode untuk pengguna (kode DB → teks). */
export const METODE_LABEL = {
  offline: 'Onsite',
  online: 'Online',
  hybrid: 'E-Aanwijzing',
};

/** Opsi Select metode. */
export const METODE_OPTIONS = [
  { value: 'offline', label: 'Onsite', hint: 'Tatap muka di lokasi' },
  { value: 'online', label: 'Online', hint: 'Rapat daring (tautan meet)' },
  { value: 'hybrid', label: 'E-Aanwijzing', hint: 'Ruang e-aanwijzing di sistem' },
];

/** Label status acara. */
export const STATUS_LABEL = {
  dijadwalkan: 'Dijadwalkan',
  berlangsung: 'Berlangsung',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
};

/** Status yang masih aktif (boleh diubah / dibatalkan). */
export const STATUS_AKTIF = ['dijadwalkan', 'berlangsung'];

/** Deskripsi singkat metode. */
export const METODE_HINT = {
  offline: 'Pelaksanaan di lokasi. Isi alamat dan tautan Google Maps.',
  online: 'Pelaksanaan daring. Isi tautan meet (Zoom/Meet/Teams).',
  hybrid: 'E-Aanwijzing: peserta masuk ruang di modul Proses (bahan, forum, kehadiran).',
};

/**
 * Checklist penutupan tahap menurut metode (id stabil).
 * @param {string|null|undefined} metode
 */
export function checklistFor(metode) {
  const base = [
    { id: 'jadwal', label: 'Jadwal acara ditetapkan', hint: 'Waktu mulai (dan selesai bila ada) sudah diisi' },
    { id: 'undangan_peserta', label: 'Peserta diinformasikan', hint: 'Vendor undangan / peserta paket mengetahui jadwal' },
    { id: 'presensi', label: 'Kehadiran dicatat & diverifikasi', hint: 'Presensi penyedia diverifikasi panitia' },
    { id: 'ba', label: 'Berita acara tersedia', hint: 'Berkas berita acara diunggah' },
  ];
  if (metode === 'online') {
    return [
      base[0],
      { id: 'link', label: 'Tautan meet siap', hint: 'URL ruang daring terisi dan dapat diakses' },
      ...base.slice(1),
    ];
  }
  if (metode === 'hybrid') {
    return [
      base[0],
      { id: 'room', label: 'Ruang e-aanwijzing siap', hint: 'Akses room sistem (modul room menyusul)' },
      ...base.slice(1),
    ];
  }
  return [
    base[0],
    { id: 'lokasi', label: 'Lokasi onsite siap', hint: 'Alamat / tempat pelaksanaan terisi' },
    ...base.slice(1),
  ];
}

/** Item checklist yang hanya saran (tidak memblokir tutup tahap); sisanya wajib. */
export const CHECKLIST_SARAN = ['undangan_peserta', 'presensi', 'ba'];

/**
 * Evaluasi checklist tutup dari ringkasan `aanwijzing_ringkas`.
 * @param {Record<string, unknown>|null|undefined} ringkas
 * @returns {{ id: string, label: string, hint?: string, done: boolean, required: boolean }[]}
 */
export function evaluateCloseChecklist(ringkas) {
  const aw = /** @type {Record<string, unknown>|null} */ (ringkas?.aanwijzing ?? null);
  const metode = String(aw?.metode || ringkas?.metode || 'offline');
  const kehadiran = /** @type {Record<string, unknown>} */ (ringkas?.kehadiran ?? {});
  const berkas = /** @type {Record<string, unknown>} */ (ringkas?.berkas ?? {});
  const punyaJadwal = Boolean(aw?.mulai);
  const punyaLokasi = Boolean(String(aw?.lokasi || '').trim());
  const punyaLink = Boolean(String(aw?.link || aw?.lokasi || '').trim());
  const hadir = Number(kehadiran.hadir ?? 0) > 0;
  const ba = Number(berkas.berita_acara ?? 0) > 0;
  /** Undangan peserta: anggap ok bila ada jadwal (informasi sudah lewat setup). */
  const undanganOk = punyaJadwal;

  return checklistFor(metode).map((it) => {
    let done = false;
    if (it.id === 'jadwal') done = punyaJadwal;
    else if (it.id === 'lokasi') done = punyaLokasi;
    else if (it.id === 'link') done = punyaLink;
    else if (it.id === 'room') done = punyaJadwal;
    else if (it.id === 'undangan_peserta') done = undanganOk;
    else if (it.id === 'presensi') done = hadir;
    else if (it.id === 'ba') done = ba;
    return { ...it, done, required: !CHECKLIST_SARAN.includes(it.id) };
  });
}
