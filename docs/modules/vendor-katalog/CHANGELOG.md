# Changelog: vendor-katalog

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — section Katalog Vendor

### Changed
- Menu pindah dari Portal Vendor ke section `017;Katalog Vendor` (`423_menu_katalog_vendor_section.sql`).

## 2026-10-28 — tenant portal penyedia

### Changed
- Item milik penyedia di-scope lewat `vendor_user` (`requireVendorActor` / `resolveVendorTenantId`).

## 2026-10-26 — Wave A UI

### Added

- Daftar item vendor: filter status, pencarian, tabel lazy, paginasi, aksi lihat/ubah/tambah.
- Refresh daftar lewat event `fw:katalog-item-saved`.

## 2026-10-26 — Stub menu

### Added

- Registrasi menu + RBAC (`data_list`) lewat skrip `347_insert_katalog_menu_modules.sql`.
- Stub handler/Vue: placeholder halaman sampai DDL dan UI penuh.
