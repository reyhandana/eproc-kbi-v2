# Changelog: stage-pengumuman-email

## 2026-11-10 — bagian form tanpa kartu bertumpuk

### Changed
- Isi undangan dan daftar penerima dipisah garis, bukan kotak di dalam dialog.

## 2026-10-22

### Added

- Modul modal **Kirim Undangan Email**: `email_get`, `email_vendor_add`, `email_kirim`, `picklist_vendor`.
- Penerima dari `paket_vendor`; tambah vendor → paket + undangan.
- SMTP lewat `_shared/eprocMailSend` → mailer FW.
- Skrip `242` (kolom status email) + `243` (RBAC).
