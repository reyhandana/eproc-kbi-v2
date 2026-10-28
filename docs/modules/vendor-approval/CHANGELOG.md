# Changelog: vendor-approval

## 2026-10-28 — grup kepatuhan dihapus

### Changed

- Grant grup `kepatuhan` dicabut bersama penghapusan grup (skrip `421`). Sisa: `developer`, `tim-pengadaan`.

## 2026-10-28

### Changed

- Grant RBAC grup `approver` dicabut — skrip `399_approver_revoke_vendor-approval_rbac.sql` (menu Onboarding Penyedia tidak untuk persona approver generik).

## 2026-10-23 — ikon menu

### Fixed
- Ikon menu diganti ke `ti ti-file-check` (subset Tabler fw); `ti-user-check` tidak ada di webfont → ikon kosong.

## 2026-10-23 — Onboarding Penyedia (usulan + registrasi)

### Changed
- Metadata modul: nama **Onboarding Penyedia**; deskripsi mencakup usulan unit dan registrasi mandiri.
- Antrian menerima submit dari `vendor-usulan` (`usulan_submit`) selain `vendor_submit`.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-05

### Added
- Modul Approval Vendor: daftar tugas (filter status/kategori, cari, Export), detail tinjauan, keputusan setujui/tolak/kembalikan, sinkron status penyedia.
