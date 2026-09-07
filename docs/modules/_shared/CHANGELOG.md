# Changelog: _shared

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Approval publik + OTP (Fase 2)

### Added

- `createPublicLink`, `verifyPublicOtpAndDecide`, `getPublicApprovalInfo` di `apps/mod/_shared/eprocApproval.ts` — hash OTP SHA-256(`tenant:otp:token`), kanal `public_otp`, transaksi atomik.
- Route publik tanpa JWT: `GET /api/public/approval/:token`, `POST /api/public/approval/decide` (`apps/api/src/routes/publicApproval.ts`) + rate limit ketat opsional.
- Unit test mock untuk tautan publik di `eprocApproval.test.ts`.

### Changed

- SPEC `_shared`: alur Fase 2 approval publik aktif; helper diekspor penuh.

## 2026-09-07 — Plan 19 verifikasi MVP

### Added

- Catatan gap (Plan 19, diperbarui setelah implementasi Fase 2 2026-09-07):
  - **Fase 2 (sudah dikerjakan):** `prakondisi`; approval tautan publik + OTP; formula HEA/MPV/FPPMKL + sanggah; kontrak pola A/C + Kick Off.
  - **Fase 3 (sebagian, 2026-09-07):** modul `inventory` (Plan 17) + `customer` (Plan 18) sudah dikerjakan. Sisa: Reverse Auction / lelang realtime; TTE; blast vendor.
  - **Ekspor:** Excel/PDF native di `laporan` (MVP = CSV saja).
  - **Data seed happy-path:** DB live sudah punya 13 `module_id` domain terdaftar, tetapi tabel transaksi (`paket`/`vendor`/`usulan`/`kontrak`/`approval_tugas`) masih kosong — jalur fungsional ujung-ke-ujung perlu dijalankan manual di UI setelah seed/konfigurasi.

### Changed

- Konvensi `module_id` domain tanpa prefiks `eproc-` (lihat rule `fw/24_addon_module-id-tanpa-eproc.mdc`). Helper file `_shared/eproc*` tetap.

## 2026-09-04 — Unreleased / v0.1

### Added

- SPEC helper lintas modul (`docs/modules/_shared/SPEC.md`): tujuan, tabel approval/audit, konsumen domain, helper Task 2–3.
- Skrip DDL idempoten `docs/database/script/028_create_approval_audit_tables.sql`: tabel `approval_matrix`, `approval_level`, `approval_instance`, `approval_tugas`, `approval_tautan_publik`, `approval_delegasi`, `audit_log` (Tech Spec §6.1).

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
