# Changelog: request-inbox

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — status alokasi paket (instansi penempatan)

### Fixed
- Perhitungan alokasi aktif (`loadAlokasiMap`, `inbox_get` item, `eprocRequestInboxReview.loadAlokasiStatus`) memakai `instansi_id` penempatan jabatan actor — sama dengan `paket.instansi_id` — bukan `config_tenant_id`. PR yang sudah dialokasi penuh ke paket tidak lagi tampil **Siap Dikonsolidasi**; status turunan menjadi **Diproses**.

## 2026-10-28 — RBAC approver-pengadaan

### Added
- Grup `approver-pengadaan`: akses baca `request-inbox` (tanpa `inbox_mark_ready`, tanpa `procurement-paket-edit` / Buat Paket) — skrip `420`.

## 2026-10-28 — scope se-instansi (inbox pengadaan)

### Fixed
- `inbox_list` / `inbox_get` / `inbox_mark_ready` tidak lagi memakai scope jabatan/unit pribadi; menampilkan dan memproses semua PR `disetujui` pada unit dengan `organisasi.instansi_id` sama dengan penempatan actor (helper `approvedRequestsAtInstansi`).

## 2026-10-28 — scope jabatan (bukan tenant meta)

### Changed
- List/get/mark_ready memakai `resolveRequestWorkContext` + `applyWorkVisibility` (`jabatan_id` / `organisasi_id`); tidak lagi `request.tenant_id` (sudah di-drop skrip 386).
- Action `user_jabatan_list`; tenant paket alokasi dari `config_tenant_id` jabatan.

## 2026-10-27 — nomor PR satu baris

### Fixed
- Kolom Nomor PR tidak wrap di tengah kode (mis. `PR-2026-S226-05`); `white-space: nowrap` + `min-width` kolom diperlebar.

## 2026-10-22 — detail → request-view

### Changed
- Klik detail (judul / ikon mata) membuka modul **`request-view`** (tab baru) lewat `useRequestView`, bukan panel detail inline.
- Aksi **Tandai siap** dipindah ke daftar (ikon centang pada baris `menunggu_review`).

## 2026-10-22 — tombol Buat Paket

### Added
- Tombol **Buat Paket** di daftar (per baris siap dikonsolidasi), sticky multi-pilih, dan detail — membuka `procurement-request-edit` dengan `request_ids` (PR terpilih otomatis di form).

### Changed
- Label aksi diganti dari "Buat Draft Requisition" menjadi **Buat Paket**.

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
