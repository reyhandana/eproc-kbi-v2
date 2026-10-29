# Changelog: vendor-edit

## 2026-10-30

### Removed
- Modul diganti `vendor-profile-edit`. Kode folder dihapus. Registrasi DB dicabut skrip `464_vendor_profile_edit_staff_retire_vendor_edit.sql`.

## 2026-10-30 — katalog kelengkapan

### Changed

- Form staf memilih jenis kelengkapan dari katalog yang sama dengan profil penyedia, dan dapat membuka riwayat tinjauan tiap versi.

## 2026-10-25 — tetap layar staf

### Changed
- Grant grup `vendor` pada modul ini dicabut (skrip `308`). Penyedia mengubah data dan dokumen lewat `vendor-profile-edit`.
- Layar staf dan kebijakan data kritis (Aktif kembali ke Draft) tidak berubah.

## 2026-10-23 — peran pasca-usulan

### Changed
- Form penuh tetap untuk lengkapi data internal / penyedia aktif. Entry usulan unit baru memakai `vendor-usulan-edit`; Manajemen Vendor tidak lagi mengandalkan create draft di sini sebagai pintu utama.

## 2026-10-05 — dibuka dari Data Penyedia

### Added
- Payload `initial_tab` (tab awal), peringatan + konfirmasi untuk penyedia Aktif yang mengubah data legalitas.

## 2026-10-05 — unggah berkas

### Changed
- Dialog baris dipindah ke `AppFormDialog` (standar baru) dengan zona unggah `AppFileDropzone`; galat tampil di dialog.

### Added
- Tombol Unggah pada dialog dokumen (NIB, izin, akta), lampiran pengurus, serta logo dan KOP surat (pratinjau gambar); aksi `vendor_file_upload`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-30 — modul baru

### Added
- Form entry penyedia sebagai tab penuh dengan 9 tab: Identitas, PIC, Alamat, NIB & KBLI, Izin & Dokumen, Akta, Manajerial, Pembayaran, Pengalaman (perorangan menyembunyikan NIB, Akta, Manajerial).
- Panel kanan Ringkasan + Kelengkapan per tab; footer Batal / Sebelumnya / Berikutnya / Simpan Draft / Simpan & Lanjutkan.
- Tab berbaris memakai tabel + dialog tambah/ubah (tersimpan langsung; aktif setelah draft Identitas tersimpan). KBLI dicari dari master `md_kbli`.
- `form-rules.ts` (`evaluateForm`, `validateForSave`) + tes.
- Registrasi modul + RBAC (`137_insert_vendor-edit_module.sql`).
