# Changelog: request-approval

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-19 — detail tinjau selaras PR

### Changed
- `approval_get`: lingkup lengkap (item + subtotal) dan dokumen pendukung via `loadRequestLingkupTree`.
- Layar tinjau: struktur sama `request-view` (informasi, anggaran, jadwal, rincian, dokumen) + kartu konteks langkah/pemohon.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-30 — modul baru

### Added

- Modul `request-approval`: inbox Purchase Request (daftar tugas milik user, detail + timeline, keputusan setuju / tolak / kembalikan).
- `request_submit` (modul `request`) membuat instance tipe `request` dan `request_status` `pending`; `approval_decide` menjalankan `decideApproval` + `syncRequestApproval` (status terminal + lepas saldo bila ditolak/dikembalikan, commit flag reserved bila disetujui) dalam satu transaksi.
- Action: `data_list`, `approval_list`, `approval_get`, `approval_decide`.
- Registrasi modul + RBAC (`134_insert_request-approval_module.sql`): `developer`, `approver`, `direksi`, `admin-sistem`. Alur dari `master-alur-sistem` flag `request`.

### Changed

- (kosongkan bila tidak ada)

### Fixed

- Glob tes API memuat `request-approval/*.test.ts`.
- Aktivitas inbox memakai `loadRequestApprovalAktivitas` (terpisah dari `eprocApprovalView.loadRequestAktivitas`).
- Sinkron lazy atomik: transaksi bila pemanggil belum dalam trx; `approved_by` / `updated_by` dari tugas terakhir yang sudah diputuskan bila aktor kosong.

### Removed

- (kosongkan bila tidak ada)
