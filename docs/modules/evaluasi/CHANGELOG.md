# Changelog: evaluasi

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 12 Task 2

### Added

- Handler `apps/mod/evaluasi/evaluasi.ts` — semua action 050; `computeAndSnapshotResults` overwrite `evaluasi_hasil`; tolak skor manual `harga_otomatis`; stub Fase 2 `mpv_*` / `fppmkl_*` / `sanggah_*`; negosiasi + BA (`startApproval` bila `require_ba_approval`).
- Formula plugins: `formulas/hargaOtomatis.ts`, `lowestPrice.ts`, `weightedScoring.ts`, `registry.ts` + unit test di `helpers.test.ts`.
- UI `evaluasi.vue` + CSS — matriks skor, hitung hasil, ranking, negosiasi/BA; hanya `module('evaluasi')`.
- Stage `paket/stages/evaluasi` — `evaluasi_teknis` soft-close (tidak blokir keras tanpa hasil).

### Changed

- `SPEC.md` — status Implemented Task 2; dokumentasi soft-close tahap evaluasi.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 12 Task 1

### Added

- `SPEC.md` — flow evaluasi (skor manual, hitung snapshot, rumus `harga_otomatis` / `lowest_price` / `weighted_scoring`), negosiasi MVP + BA, stub MPV/FPPMKL/sanggah Fase 2; batas vs master 030, `paket` (`paket_ubah_evaluasi_metode`), bidding, penetapan.
- Skrip `docs/database/script/049_create_evaluasi_tables.sql` — DDL `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `mpv`, `fppmkl`, `sanggah` (FK ke `evaluasi_metode_komponen` / `paket` / `vendor` yang sudah ada — **tidak** recreate master 030).
- Skrip `docs/database/script/050_insert_evaluasi_module.sql` — registrasi modul + action MVP + stub Fase 2 + RBAC `developer` / `tim-pengadaan` / `tim-pemeriksa` / `approver` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
