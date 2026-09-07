# Changelog: eproc-penetapan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 13 Task 2

### Added

- Handler `apps/mod/eproc-penetapan/eproc-penetapan.ts` — semua action 052; `penetapan_rekomendasi` / `penetapan_tetapkan` wajib `evaluasi_hasil`; salin `penetapan_dasar_ranking` JSONB; `pic_assign` satu aktif per paket; stub `penetapan_approve` / `penetapan_reject` Fase 2; notifikasi via `eprocNotify`.
- Helpers + tes: `helpers.ts` / `helpers.test.ts` (`buildDasarRanking`, gate status, fase2 stub).
- UI `eproc-penetapan.vue` + CSS — banding ranking, rekomendasi, tetapkan, assign PIC; hanya `module('eproc-penetapan')`.
- Stage `eproc-paket/stages/penetapan` — `penetapan_pemenang` hard-close bila status `ditetapkan`.

### Changed

- `SPEC.md` — status Implemented Task 2; dokumentasi flow handler + stage hook.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 13 Task 1

### Added

- `SPEC.md` — flow rekomendasi → (approval opsional) → ditetapkan → assign PIC; aturan wajib `evaluasi_hasil`; UNIQUE `paket_id` (MVP); PIC UNIQUE `(paket_id, user_id)` + satu aktif per paket (runtime Task 2); batas vs evaluasi, paket, kontrak.
- Skrip `docs/database/script/051_create_penetapan_tables.sql` — DDL `penetapan`, `pic` (FK ke `paket` / `vendor` / `fw_users`).
- Skrip `docs/database/script/052_insert_eproc-penetapan_module.sql` — registrasi modul + action MVP + stub approve/reject Fase 2 + RBAC `developer` / `tim-pengadaan` / `approver` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
