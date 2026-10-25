# Changelog: vendor-profile

## 2026-10-25 — Dokumen Kelengkapan (kualifikasi)

### Added
- Langkah sidebar no. 3 **Legalitas** dengan tab **NIB**, **Akta**, **Izin lainnya**, **Manajerial** (menggantikan modul `vendor-kualifikasi*`).
- Langkah sidebar no. 4 **Laporan** dengan tab **Pajak** · **Keuangan** (kategori `vendor_dokumen` `pajak`/`keuangan`; skrip `316`).

### Changed
- Ubah/Lengkapi dokumen/laporan membuka `vendor-profile-edit` pada tab terkait. Skrip `315_vendor_profile_dokumen_retire_kualifikasi.sql`.
- Tab **NIB**: panel baca (nomor, terbit, status verifikasi, berkas) + tabel Kegiatan Usaha (KBLI) dari master.
- **Edit NIB** memakai dialog lokal + pratinjau PDF di kanan (`NibEditDialog`; aksi skrip `317`), bukan modul form baru.

## 2026-10-25 — akun belum terhubung

### Fixed
- Bila akun login belum punya data penyedia, layar menampilkan peringatan jelas (bukan halaman kosong / pesan “isian wajib”).

## 2026-10-25 — v0.1

### Added

- Layar profil perusahaan dan ajukan verifikasi. Registrasi `303_insert_vendor-profile_module.sql`.
