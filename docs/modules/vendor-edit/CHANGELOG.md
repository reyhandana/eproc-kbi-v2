# Changelog: vendor-edit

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
