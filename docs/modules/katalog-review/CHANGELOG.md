# Changelog: katalog-review

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan `fw_users.meta.tenant_id`.
- Action `user_jabatan_list` + picker jabatan di UI (bila multi-penempatan).

## 2026-10-26 — Wave A UI

### Added

- Antrian `pending_review`: tabel + setujui / tolak / kembalikan dengan dialog catatan wajib.

## 2026-10-26 — Stub menu

### Added

- Registrasi menu + RBAC (`data_list`) lewat skrip `347_insert_katalog_menu_modules.sql`.
- Stub handler/Vue: placeholder halaman sampai DDL dan UI penuh.
