# Changelog: penyedia-data

## 2026-11-02

### Changed

- Simpan data penyedia tidak menurunkan status. Proses Verifikasi hanya setelah Ajukan Verifikasi.

## 2026-10-30

### Changed

- Tabel NIB, izin, dan akta menampilkan status versi dan riwayat tinjauan.

## 2026-10-25 — digantikan portal penyedia

### Changed
- Untuk grup `vendor`, pintu ini disembunyikan (`onmenu=0`, skrip `308`). Data perusahaan dan dokumen kelengkapan pindah ke `vendor-profile` / `vendor-profile-edit`.
- Staf tetap memakai `vendor-edit`. Modul ini tidak dihapus.

## 2026-10-05

### Added
- Modul Data Penyedia: ringkasan profil + kelengkapan, panel baca per langkah, tombol Ubah per langkah (membuka `vendor-edit`), Ajukan Verifikasi / Ajukan Kembali, tiket helpdesk.
- Kebijakan hibrid edit penyedia Aktif (data kritis → Draft + verifikasi ulang).
