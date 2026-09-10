# Changelog: rencana

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-10 — picklist jenis kontrak

### Added

- Action `rencana_jenis_kontrak_picklist`; form paket memilih dari `md_jenis_kontrak` (simpan kode). Skrip `111`.

## 2026-09-08

### Added
- Form paket RUP lima bagian (informasi umum, kebutuhan, anggaran, jadwal, PIC); daftar + filter tahun.
- Kolom `rencana_item_status` (`draft` \| `dikirim` \| `final`) dan field form; skrip `085`, `086`.
- Action `rencana_delete`, `rencana_jenis_picklist`, `rencana_metode_picklist`.

### Changed
- Satu baris UI = satu `rencana_item`; header `rencana` otomatis per tahun.
- Submit: Draft → Dikirim tanpa approval.
- Picklist usulan hanya status Dikirim.
- Tambah / ubah paket membuka dialog form; daftar tetap di layar.

## 2026-09-08 — UI card

### Changed
- UI list/detail memakai `EprocDomainCard` + `AppTable` (pola master-metode); shell custom `er-shell` dihapus.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

## 2026-09-07 — Plan 06 Task 1

### Added
- `SPEC.md` — flow per `rencana_tipe`, gate `plan_type=none`, `plan_binding`, matriks action/RBAC.
- Skrip `docs/database/script/036_create_rencana_tables.sql` — DDL `rencana` + `rencana_item`.
- Skrip `docs/database/script/037_insert_rencana_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver`.
- Handler `apps/mod/rencana/rencana.ts` + `helpers.ts` + tes unit gate/import.
- UI `rencana.vue` + CSS — list filter tahun/unit, detail item pagu/saldo, Message bila nonaktif.
- Config-engine: Select `plan_binding` di grup Rencana (ekstensi JSON).
