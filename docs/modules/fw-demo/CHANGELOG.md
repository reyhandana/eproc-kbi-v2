# Changelog — fw-demo

## 2026-10-29

### Added

- Skrip `451_insert_fw_demo_persona_admin.sql`: persona demo untuk user `admin` dan `admin_system` (urutan di atas persona jabatan).

## 2026-10-27

### Changed

- Layout daftar mengikuti chrome `pl-page` (breadcrumb, judul metadata, filter card, table card) seperti master admin.
- Ikon menu diganti `ti ti-user-scan` → `ti ti-user-cog` (subset Tabler); skrip `366_fix_fw_demo_menu_icon.sql`.

## 2026-10-26

### Added

- Modul `fw-demo` (Pengaturan Demo) di section Developer: kelola daftar persona.
- Skrip `342_ddl_fw_demo_persona.sql` (tabel + kolom sesi) dan `343_seed_fw_demo_user_and_module.sql` (user `demo` / password `demoeproc2026`, RBAC developer).
- Integrasi FW mode demo: `FW_DEMO_MODE`, boot `demo`, impersonasi sesi, badge `(Demo)`.
