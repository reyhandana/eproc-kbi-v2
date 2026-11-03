# Changelog: paket-pekerjaan-edit

## 2026-11-03

### Changed
- Langkah **Persyaratan** Apply: layout **50:50** — form di kiri, **AppFilePreview** di kanan (dokumen unggah atau profil); kartu persyaratan terpilih disorot.
- Dropdown **Dokumen profil** per persyaratan hanya menampilkan berkas **relevan** (mapping master persyaratan ↔ kelengkapan) dan **aktif** (disetujui, belum kedaluwarsa, tanpa duplikat versi).
- Centang **pernyataan** selalu tampil di bawah unggah/profil (bukan tab SelectButton terpisah); hanya bisa dicentang setelah ada berkas, dan wajib dicentang agar persyaratan dianggap terpenuhi.

## 2026-10-25 — v0.1

### Added

- Wizard Apply sebagai tab sendiri. Registrasi `299_insert_paket-pekerjaan-edit_module.sql`.
