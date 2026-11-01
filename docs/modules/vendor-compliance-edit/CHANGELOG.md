# Changelog: vendor-compliance-edit

## 2026-10-31 — catatan aktivasi per sesi

### Fixed
- Keterangan aktivasi tidak lagi memakai catatan yang dipakai saat penyedia diaktifkan sebelumnya. Sesi baru (pengajuan atau perubahan data kritis) mulai dengan keterangan kosong. Catatan tersimpan pada keputusan sesi itu.

## 2026-10-31 — daftar jenis hanya yang menunggu

### Changed
- Panel jenis kelengkapan hanya menampilkan berkas yang menunggu persetujuan, plus yang baru disetujui pada sesi yang sama. Panel disembunyikan bila tidak ada.

## 2026-10-31 — aktivasi menunggu persetujuan identitas

### Fixed
- Tombol **Aktifkan vendor** tidak dapat dipakai selama identitas masih bertanda perubahan atau belum disetujui. Server menolak aktivasi yang sama.

## 2026-10-31 — aktivasi setelah semua wajib disetujui

### Changed
- Ringkasan menampilkan **Verifikasi wajib** dan **Kelengkapan vendor** secara terpisah. Verifikasi hanya menghitung jenis wajib yang sudah disetujui. Kelengkapan menghitung seluruh bagian yang terisi.
- Blok status diganti satu tombol **Aktifkan vendor**. Pilihan status (Aktif, Menunggu, Draf, Tolak) serta tombol Kembalikan, Tolak penyedia, dan Setujui langkah dihapus dari layar.
- Aktivasi menolak bila masih ada butir wajib yang belum disetujui. Ambang `vendor_activation_min_percent` tidak dipakai gerbang tombol ini.

## 2026-10-31 — identitas, progres, justifikasi akhir

### Added
- Kartu **Progres pemeriksaan**: bilah persen + checklist butir (ikon centang abu/hijau, tanda **kritis**). Jenis periodik Pajak/Keuangan dihitung satu butir per kelompok.
- Blok **Justifikasi akhir** di bawah: keterangan (maks. 2000 karakter), pilihan **status baru penyedia** (Aktif, Menunggu, Draf, Ditolak), tombol **Simpan**. Aksi baru `vendor_finalize` (`docs/database/script/478_vendor_compliance_finalize.sql`). Keterangan wajib untuk Draf/Tolak; status Aktif tetap menuntut ambang dan item kritis. Keputusan Aktif/Ditolak menulis `vendor_verifikasi`, `vendor_riwayat`, dan audit.
- Tanda **Diubah** pada tiap nilai identitas yang berbeda (`lama → baru`).

### Changed
- Form justifikasi akhir disusun vertikal: status di atas, keterangan di bawah, tombol Simpan di kanan. Tombol Tutup tidak diduplikasi.
- Tombol **Setujui** / **Setuju** dan **Tolak** (identitas, berkas, serta langkah penyedia) meminta konfirmasi sebelum keputusan dikirim.
- Daftar jenis menampilkan satu **Laporan Keuangan**. Audited dan non-audited menjadi penanda pada berkas itu, bukan baris jenis terpisah.
- Laporan pajak dan keuangan menampilkan tiga tab periode. Satu keputusan berlaku untuk ketiga berkas sekaligus.

### Fixed
- Kartu identitas kini tampil juga pada mode perbaikan data; perubahan setelah penyedia pernah disetujui ikut ditandai memakai baseline persetujuan terakhir.
- Perubahan identitas tetap punya tombol **Setujui** pada perbaikan data, bukan hanya saat pendaftaran.
- Daftar jenis kelengkapan dan butir pemeriksaan disaring menurut `vendor_tipe` — penyedia badan usaha tidak lagi menampilkan KTP.

## 2026-10-31 — aktivasi dari mesin yang sama

### Changed
- Aktivasi pertama memakai persen terverifikasi dan item kritis dari `evaluateOnboarding`. Ambang tetap `vendor_activation_min_percent`.

## 2026-10-30

### Changed

- Halaman scroll utuh (footer aksi ikut gulir, tidak menempel bawah).
- Kartu **Identitas penyedia** terpisah di atas area dokumen; daftar jenis hanya di kolom kiri.
- Kartu identitas **satu kolom**; field yang berubah ditampilkan `nilai lama → nilai baru` (sumber: audit pembaruan profil vendor).
- Section identitas punya aksi sendiri **Tandai lengkap** (pil Lengkap setelah disimpan; terbuka lagi bila nilai identitas berubah) — **hanya** `review_mode = onboarding`.
- Mode **perbaikan data** (`kelengkapan`): tanpa langkah aktivasi; cukup setuju/revisi/tolak per dokumen lalu simpan justifikasi akhir. Kartu identitas tetap tampil untuk melihat perubahan.
- Banner peringatan ambang kelengkapan (daftar item kritis belum disetujui) dihapus dari layar tinjauan.
- Pratinjau berkas memakai `AppFilePreview` (paket file-preview): memilih jenis di kiri langsung menampilkan berkas di kanan.

### Added

- Panel tinjauan per versi dokumen dan langkah status penyedia.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
