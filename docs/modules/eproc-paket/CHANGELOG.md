# Changelog: eproc-paket

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 09 Task 1

### Added

- `SPEC.md` — flow pembentukan paket dari usulan `disetujui`, resolusi `evaluasi_metode_id`, materialisasi `paket_tahap`, publish/open/close tahap, dokumen TOR/HPS (HPS rahasia), mapping stub Task 2 ke `tahap_kode` seed, matriks action/RBAC, batas vs tender/bidding/evaluasi/kontrak.
- Skrip `docs/database/script/042_create_paket_tables.sql` — DDL `paket`, `paket_detail`, `paket_tahap`, `paket_dokumen`.
- Skrip `docs/database/script/043_insert_eproc-paket_module.sql` — registrasi modul + action inti + RBAC `developer` / `tim-pengadaan` / `executive` (baca).
- Skrip `docs/database/script/044_insert_eproc-paket_stage_actions.sql` — action granular `stage_{kode}_{open|submit|close|summary}` untuk 8 kode seed MVP; `log=1` pada close; `pemeriksa-bast` untuk BAST.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
