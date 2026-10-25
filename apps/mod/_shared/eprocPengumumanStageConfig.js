/**
 * Konfigurasi tahap Pengumuman per metode pengadaan (shared).
 * Dipakai `procurement-process` (ringkasan) dan `stage-pengumuman-edit` (form).
 * Checklist/section berbeda: tender umum (publikasi), terbatas/penunjukan (undangan).
 */

/** Label tampilan metode (kode master → teks UI). */
export const METODE_LABEL = {
  tender: 'Tender Umum',
  'tender-terbatas': 'Tender Terbatas',
  'penunjukan-langsung': 'Penunjukan Langsung',
  'pengadaan-langsung': 'Pengadaan Langsung',
};

/** Deskripsi singkat metode untuk panduan PIC. */
export const METODE_HINT = {
  tender: 'Pengumuman dipublikasikan secara terbuka. Penyedia dapat mendaftar tanpa undangan khusus.',
  'tender-terbatas': 'Hanya penyedia yang diundang yang dapat mengikuti. Undangan dan RSVP wajib dicatat.',
  'penunjukan-langsung': 'Penyedia ditunjuk secara langsung. Undangan/pemberitahuan dikirim ke calon terpilih.',
  'pengadaan-langsung': 'Beberapa penyedia diundang langsung; alur dimulai dari penawaran harga tanpa tender terbuka.',
};

/** Media publikasi (opsi Select). */
export const MEDIA_OPTIONS = [
  { label: 'Portal e-Procurement', value: 'portal' },
  { label: 'Website perusahaan', value: 'website' },
  { label: 'Papan pengumuman', value: 'papan' },
  { label: 'Media cetak / lainnya', value: 'lainnya' },
];

/**
 * Apakah metode memakai blok undangan vendor (terbatas / penunjukan).
 * @param {string|null|undefined} kode metode_kode
 */
export function needsUndangan(kode) {
  return kode === 'tender-terbatas' || kode === 'penunjukan-langsung';
}

/**
 * Apakah metode memakai UI publikasi Pengumuman terbuka (tender umum).
 * @param {string|null|undefined} kode
 */
export function needsPengumumanPublik(kode) {
  return !needsUndangan(kode);
}

/**
 * Judul form tutup tahap (mockup penyelesaian).
 * @param {string|null|undefined} kode
 */
export function closeFormTitle(kode) {
  return needsUndangan(kode) ? 'Pengumuman / Undangan Vendor' : 'Pengumuman';
}

/**
 * Checklist penyelesaian saat tutup tahap Pengumuman (id stabil).
 * @returns {{ id: string, label: string }[]}
 */
export function closeChecklistItems() {
  return [
    { id: 'info', label: 'Informasi pengumuman/undangan lengkap' },
    { id: 'tayang', label: 'Pengumuman dipublikasikan atau undangan dikirim' },
    { id: 'bukti', label: 'Bukti publikasi/pengiriman tersedia' },
  ];
}

/**
 * Evaluasi checklist tutup dari ringkasan `pengumuman_ringkas`.
 * @param {{ pengumuman?: Record<string, unknown>|null, undangan?: { total?: number, terkirim?: number }|null, paket?: { metode_kode?: string }|null }} ringkas
 * @returns {{ id: string, label: string, done: boolean }[]}
 */
export function evaluateCloseChecklist(ringkas) {
  const peng = ringkas?.pengumuman ?? null;
  const und = ringkas?.undangan ?? null;
  const kode = String(ringkas?.paket?.metode_kode ?? '');
  const undanganMode = needsUndangan(kode);
  const adaPeng = Boolean(peng?.ada);
  const diterbitkan = String(peng?.status ?? '') === 'diterbitkan';
  const punyaVendor = Number(und?.total ?? 0) > 0;
  const emailTerkirim = Number(und?.terkirim ?? 0) > 0;

  if (undanganMode) {
    return closeChecklistItems().map((it) => {
      if (it.id === 'info') return { ...it, label: 'Daftar vendor tujuan tersedia', done: punyaVendor };
      if (it.id === 'tayang') return { ...it, label: 'Undangan email sudah dikirim', done: emailTerkirim };
      return { ...it, label: 'Status pengiriman tercatat', done: emailTerkirim };
    });
  }

  return closeChecklistItems().map((it) => {
    if (it.id === 'info') return { ...it, done: adaPeng };
    if (it.id === 'tayang') return { ...it, done: diterbitkan };
    return { ...it, done: diterbitkan };
  });
}

/**
 * Checklist tahap menurut metode (id stabil untuk state lokal).
 * @param {string|null|undefined} kode
 */
export function checklistFor(kode) {
  const base = [
    {
      id: 'materi',
      label: 'Materi pengumuman final',
      hint: 'Informasi pengadaan dan persyaratan telah diperiksa',
    },
    {
      id: 'persetujuan',
      label: 'Dokumen disetujui pihak berwenang',
      hint: 'Persetujuan internal sebelum dipublikasikan',
    },
  ];

  if (kode === 'tender') {
    return [
      ...base,
      {
        id: 'tayang',
        label: 'Pengumuman sudah ditayangkan',
        hint: 'Dipublikasikan pada media yang ditentukan',
      },
      {
        id: 'bukti',
        label: 'Bukti tayang diverifikasi',
        hint: 'URL, tanggal, dan lampiran bukti sesuai',
      },
    ];
  }

  if (kode === 'tender-terbatas') {
    return [
      ...base,
      {
        id: 'undangan',
        label: 'Undangan vendor sudah dikirim',
        hint: 'Minimal satu undangan terkirim ke penyedia terpilih',
      },
      {
        id: 'bukti',
        label: 'Bukti undangan / konfirmasi tercatat',
        hint: 'Lampiran undangan dan status RSVP diverifikasi',
      },
    ];
  }

  // penunjukan-langsung (dan fallback)
  return [
    ...base,
    {
      id: 'undangan',
      label: 'Pemberitahuan ke penyedia terpilih',
      hint: 'Calon penyedia sudah diundang / diberitahu',
    },
    {
      id: 'bukti',
      label: 'Bukti komunikasi tercatat',
      hint: 'Dokumen undangan atau konfirmasi kesediaan tersedia',
    },
  ];
}

/** Opsi RSVP vendor undangan. */
export const RSVP_OPTIONS = [
  { label: 'Belum diundang', value: 'belum' },
  { label: 'Menunggu konfirmasi', value: 'menunggu' },
  { label: 'Bersedia mengikuti', value: 'bersedia' },
  { label: 'Menolak undangan', value: 'menolak' },
];

/** Label status pengiriman undangan. */
export const KIRIM_LABEL = {
  belum: 'Belum dikirim',
  terkirim: 'Terkirim',
  gagal: 'Gagal',
};
