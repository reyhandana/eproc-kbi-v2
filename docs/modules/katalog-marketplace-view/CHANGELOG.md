# Changelog: katalog-marketplace-view

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — scope instansi_id

### Changed

- `item_get` / beli langsung / buat RFQ memakai `instansi_id` (`user_instansi`), bukan jabatan aktif.
- UI: `useActorInstansiContext`; payload tab `instansi_id` dari grid marketplace.
- Action `picklist_user_instansi` (skrip `448`).

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan `fw_users.meta.tenant_id`.
- Action `user_jabatan_list` + picker jabatan di UI (bila multi-penempatan).

## 2026-10-26 — Galeri dokumen

### Added

- Galeri gambar + tautan brosur dari `katalog_item_dokumen` di detail produk.

## 2026-10-26 — Gelombang B

### Added

- Tombol **Minta Penawaran** → `penawaran_create` (undang vendor produk) + buka detail RFQ.
- Action RBAC `penawaran_create` (skrip `357`).

## 2026-10-26 — Wave A UI

### Added

- Tab detail produk + qty + beli langsung (`kontrak_beli_langsung`).
