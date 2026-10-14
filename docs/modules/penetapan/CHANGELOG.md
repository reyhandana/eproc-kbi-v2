# Changelog: penetapan

## 2026-10-14

### Changed
- Tahap `penetapan_pemenang` ditautkan ke modul ini lewat `md_tahap_module` (skrip `178_link_tahap_penetapan_kontrak.sql`); tombol "Buka" di panel tahap detail paket kini bersumber dari data master. Tidak ada perubahan kode modul, aksi, atau hak.

## 2026-10-06

### Changed
- Tabel `penetapan` kini punya kolom surat penetapan (nomor, tanggal, berkas), penetap, tanggal penetapan, catatan, dan data pembatalan, diisi dari `paket-detail`; status `dibatalkan` dapat dipilih ulang lewat panel Detail Paket.


## 2026-09-08

### Changed

- UI: chrome `EprocDomainCard` + `AppTable` (pola `master-metode`); tab ranking / penetapan / PIC tetap.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 13 Task 2

### Added

- Handler `apps/mod/penetapan/penetapan.ts` — semua action 052; `penetapan_rekomendasi` / `penetapan_tetapkan` wajib `evaluasi_hasil`; salin `penetapan_dasar_ranking` JSONB; `pic_assign` satu aktif per paket; stub `penetapan_approve` / `penetapan_reject` Fase 2; notifikasi via `eprocNotify`.
- Helpers + tes: `helpers.ts` / `helpers.test.ts` (`buildDasarRanking`, gate status, fase2 stub).
- UI `penetapan.vue` + CSS — banding ranking, rekomendasi, tetapkan, assign PIC; hanya `module('penetapan')`.
- Stage `_shared/paketStages/penetapan` — `penetapan_pemenang` hard-close bila status `ditetapkan`.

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
- Skrip `docs/database/script/052_insert_penetapan_module.sql` — registrasi modul + action MVP + stub approve/reject Fase 2 + RBAC `developer` / `tim-pengadaan` / `approver` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
