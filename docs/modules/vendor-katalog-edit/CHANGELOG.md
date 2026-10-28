# Changelog: vendor-katalog-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — section Katalog Vendor

### Changed
- Menu satelit mengikuti daftar: `017;Katalog Vendor` (`423_menu_katalog_vendor_section.sql`).

## 2026-10-26 — Dokumen item

### Added

- Unggah/hapus lampiran (`item_dokumen_upload` / `item_dokumen_delete`) + dropzone di form (setelah PK ada).
- Skrip RBAC `360_katalog_item_dokumen_actions.sql`.

## 2026-10-26 — Wave A UI

### Added

- Tab form tambah/ubah item (`item_get`, `item_insert`, `item_update`) + event `fw:katalog-item-saved`.
