# Changelog: katalog-kontrak

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan `fw_users.meta.tenant_id`.
- Action `user_jabatan_list` + picker jabatan di UI (bila multi-penempatan).

## 2026-10-26 — Gelombang C

### Added

- UI daftar kontrak + buka `katalog-kontrak-view`.
- Handler `kontrak_list` / `kontrak_get`.
- RBAC di `358_insert_katalog_wave_c_modules.sql`.

### Changed

- Mengganti stub placeholder menu.
