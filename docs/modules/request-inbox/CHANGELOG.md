# Changelog: request-inbox

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-21 — v0.1.2

### Changed

- Menu section: **Pre Procurement** (skrip `208`; sebelumnya di Procurement).

## 2026-10-21 — v0.1.1

### Changed

- Nama menu/modul: **Request Masuk** (sebelumnya PR Masuk).

## 2026-10-21 — v0.1

### Added

- Modul **Request Masuk** (`request-inbox`): daftar PR disetujui untuk tim pengadaan, kartu ringkasan, filter unit/prioritas/status, progres alokasi item.
- Aksi `inbox_list`, `inbox_get`, `inbox_mark_ready`; kolom `request_reviewed_at` / `request_reviewed_by`.
- UI list + detail review, sticky bar multi-select → buka draft ProcReq (`procurement-request-edit`).
- Registrasi RBAC: `developer`, `tim-pengadaan` (penuh); `approver`, `executive` (baca).
- SPEC modul + skrip `205` / `206`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
