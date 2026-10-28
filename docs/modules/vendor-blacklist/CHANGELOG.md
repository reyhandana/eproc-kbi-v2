# Changelog: vendor-blacklist

## 2026-10-28 — grup kepatuhan dihapus

### Removed

- Aktor `kepatuhan` dari grant baca/ekspor. Skrip `421`.

## 2026-10-28 — konteks jabatan (tenant internal)

### Changed
- Resolusi `tenant_id` lewat `resolveActorTenantId`; action `user_jabatan_list` + picker jabatan di UI.

## 2026-10-26

### Added

- Modul daftar hitam penyedia: sementara atau permanen, alasan, bukti, dan cabut.
- Skrip `335` (kolom jenis, bukti, pencabutan) dan `336` (registrasi modul + RBAC).
- Daftar dengan ringkasan, filter, ekspor, detail bukti, dan form catat.
- Tombol Blacklist di detail modul `vendor` membuka form ini.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
