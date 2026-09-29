# Changelog: master-alur-sistem

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-29 — modul baru

### Added

- Modul `master-alur-sistem` (port dari `MasterAlurSistem` PHP): CRUD alur, CRUD langkah, ubah urutan, salin alur, alur bawaan per jenis dokumen.
- Tabel `md_alur`, `md_alur_level`, `md_alur_jenis_dokumen` (`docs/database/script/117_create_md_alur_tables.sql`).
- Registrasi modul + RBAC (`118_insert_master-alur-sistem_module.sql`, menu Master Data sort 133).
- `MD_TABLE`: `alur`, `alurLevel`, `alurJenisDokumen`.
- Tes helper `alur-helpers.test.ts` (validasi langkah, flag, urutan) dan glob tes API.
