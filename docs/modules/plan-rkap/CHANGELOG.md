# Changelog: plan-rkap

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — organisasi_kode (skrip 442)

### Added
- Kolom `plan_rkap.organisasi_id`, `organisasi_kode`, `organisasi_nama` (backfill dari master organisasi / `plan_rkap_unit`).

### Changed
- Daftar pos: filter `organisasi_kode` exact + `LIKE kode.%` (unit atas melihat turunan).

## 2026-10-28 — instansi_id (skrip 437)

### Changed
- Tabel `plan_rkap`: `tenant_id` → `instansi_id`; list/sync memakai `resolveRequestWorkContext().instansi_id`.

## 2026-10-28 — grup keu dihapus

### Removed

- Aktor `keu` dari daftar pembaca/sinkron. Skrip `421`.

## 2026-10-27 — hapus catatan info daftar

### Removed

- Banner info di daftar: “Rencana anggaran ini diambil dari sistem penganggaran…”.

## 2026-10-25 — urutan menu

### Changed

- Menu **Rencana Anggaran (RKAP)** di section Planning berada di atas **RUP** (`sort_order` 11, RUP tetap 12). Skrip: `docs/database/script/328_menu_plan-rkap_di_atas_rup.sql`.

## 2026-10-25 — tombol Sinkronkan

### Added

- Tombol **Sinkronkan** di daftar. Action `rkap_sync` memperbarui waktu sinkron seluruh pos tenant, lalu tabel dimuat ulang. Pagu tidak diubah.
- Registrasi action: `docs/database/script/322_plan-rkap_sync_action.sql`.

## 2026-10-25 — v0.1

### Added

- Modul daftar rencana anggaran (RKAP), hanya baca: tabel, filter, ringkasan, ekspor CSV.
- Tabel `plan_rkap` sebagai cermin pos CAPEX/OPEX dari sistem penganggaran (kunci sumber + waktu sinkron).
- Registrasi menu Planning dan data contoh E-RKAP di `docs/database/script/321_plan-rkap_module.sql`.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
