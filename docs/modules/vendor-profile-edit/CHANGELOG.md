# Changelog: vendor-profile-edit

## 2026-10-29 — padding shell form

### Fixed
- Header, badan, dan footer memakai padding horizontal `--fw-content-padding` lewat `eprocTransactionEditShell.css` (selaras `vendor-edit` / rule 31).
- Footer form membungkus tombol bila lebar pane tidak cukup.
- `initial_tab` dari payload dipantau dengan `watch` agar buka ulang dari profil pindah ke tab yang diminta.

## 2026-10-28 — perbaikan import CSS

### Fixed
- `vendor-profile-edit.vue` mengimpor `vendor-profile-edit.css` (bukan `vendor-edit.css` dari modul admin) agar Vite build resolve.
- `components/vendorStatus.js` lokal untuk `RefStatusTag` (salinan modul `vendor-edit`, isolasi modul).

## 2026-10-25 — Dokumen Kelengkapan

### Added
- Tab NIB, Akta, Izin lainnya, Manajerial, Pajak, Keuangan.
- Action RBAC `vendor_dokumen_*`, `vendor_pengurus_*`, `vendor_kbli_picklist` lewat skrip `315`.
- Kategori dokumen `pajak` / `keuangan` (skrip `316`).

### Changed
- Urutan tab: identitas → dokumen → laporan pajak/keuangan → PIC → alamat → pembayaran → pengalaman.

## 2026-10-25 — v0.1

### Added

- Form profil (lima bagian non-dokumen) dan tes aturan kelengkapan. Registrasi `304_insert_vendor-profile-edit_module.sql`.
