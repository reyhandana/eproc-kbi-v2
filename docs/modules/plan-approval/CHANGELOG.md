# Changelog: plan-approval

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-29 — modul baru

### Added
- Modul `plan-approval`: daftar tugas (Menunggu saya / Riwayat), detail paket + timeline, keputusan setuju/tolak/kembalikan dengan catatan (wajib untuk tolak/kembalikan).
- `approval_decide` menjalankan `decideApproval` + sinkron status paket dalam satu transaksi.
- Registrasi modul + RBAC (`122_insert_plan-approval_module.sql`): `developer`, `approver`, `direksi`, `admin-sistem`.
