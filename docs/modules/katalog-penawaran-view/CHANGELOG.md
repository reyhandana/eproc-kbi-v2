# Changelog: katalog-penawaran-view

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan `fw_users.meta.tenant_id`.
- Action `user_jabatan_list` + picker jabatan di UI (bila multi-penempatan).

## 2026-10-26 — Gelombang B

### Added

- Modul detail RFQ + keputusan pembeli (terima → kontrak katalog).
- Registrasi `fw_modules` / actions / RBAC di `357_insert_katalog_wave_b_modules.sql`.
- Composable `useKatalogPenawaranView`.
