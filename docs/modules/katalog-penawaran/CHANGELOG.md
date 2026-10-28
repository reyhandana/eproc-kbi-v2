# Changelog: katalog-penawaran

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan `fw_users.meta.tenant_id`.
- Action `user_jabatan_list` + picker jabatan di UI (bila multi-penempatan).

## 2026-10-26 — Gelombang B

### Added

- UI daftar RFQ (filter status, cari, paginasi) + buka `katalog-penawaran-view`.
- Handler `penawaran_list` / `penawaran_get` / `penawaran_cancel` via `eprocKatalogService`.
- RBAC action tambahan di skrip `357_insert_katalog_wave_b_modules.sql`.

### Changed

- Mengganti stub placeholder menu.

## 2026-10-26 — Stub menu

### Added

- Registrasi menu + RBAC (`data_list`) lewat skrip `347_insert_katalog_menu_modules.sql`.
