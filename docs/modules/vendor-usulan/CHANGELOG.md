# Changelog: vendor-usulan

## 2026-10-31 — usulan mulai dari onboarding

### Changed
- Usulan baru berstatus onboarding. Setelah diajukan menjadi Proses Verifikasi dan keluar dari daftar usulan.

## 2026-10-28 — actor work context

### Changed

- Scope tenant dari jabatan aktif (`user_jabatan_id` + `resolveActorTenantId`), bukan meta sesi.
- Action `user_jabatan_list` + picker jabatan di daftar (multi-penempatan).

## 2026-10-23 — justifikasi wajib saat ajukan

### Changed

- `usulan_submit` menolak bila justifikasi usulan kosong.

## 2026-10-23 — v0.1

### Added

- Modul daftar usulan vendor dari unit; submit ke onboarding; hapus draft.
- Skrip `272_vendor_sumber_dan_vendor-usulan_modules.sql` (kolom `vendor_sumber` + PIC teks + RBAC).
