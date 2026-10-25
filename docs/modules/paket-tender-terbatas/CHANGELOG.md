# Changelog: paket-tender-terbatas

## 2026-10-23 — tombol play proses pengadaan

### Added
- Tombol play di kolom Aksi daftar untuk membuka kertas kerja pengadaan (`procurement-process`); tampil bila user punya akses modul itu dan paket bukan draft.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-22 — kolom Progress (donut) di daftar

### Added
- Kolom **Progress** di daftar: donut persen tahap selesai/dilewati dari total tahap (komponen daftar bersama `_shared/eproc-paket`, selaras modul `paket`).

## 2026-10-21 — ikon menu

### Fixed
- Ikon menu → `ti ti-users` (ada di subset Tabler; skrip `213`).

## 2026-10-21 — v0.1

### Added

- Modul **Tender Terbatas** (`paket-tender-terbatas`): daftar paket dengan filter metode tetap `tender-terbatas`.
- Registrasi RBAC + menu di bawah Semua Pengadaan (skrip `212`).
