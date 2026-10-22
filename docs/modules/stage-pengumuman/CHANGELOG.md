# Changelog: stage-pengumuman

## 2026-10-22 — nomor baris daftar

### Added
- Kolom **No** (nomor urut lintas halaman) pada daftar tahap.

### Changed
- Rapikan atribut `DataTable` / pemisah teks sekunder (·).


## 2026-10-22

### Changed

- Menu: `sort_order` 10 (paling atas di Procurement Stage); ikon `pi pi-megaphone` (skrip `243_…`).

### Added

- Modul daftar **Pengumuman** di menu Procurement Stage: filter tahun/status, KPI, tabel lazy, export CSV.
- Action `pengumuman_list` + registrasi RBAC (`241_insert_stage-pengumuman_module.sql`).
- Aksi baris: buka `procurement-process`, ubah lewat modal `stage-pengumuman-edit`.
- Tautan `md_tahap_module` untuk `tahap_kode=pengumuman`.
