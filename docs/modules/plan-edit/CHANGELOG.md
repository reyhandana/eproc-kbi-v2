# Changelog: plan-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-30 — modul baru

### Added
- Modul `plan-edit`: form tambah/ubah paket RUP sebagai tab penuh (kartu bagian + Ringkasan + Kelengkapan; footer Batal / Simpan Draft / Simpan & Lanjutkan).
- `form-rules.ts` (dipindah dari modul `plan`) + tes.
- Registrasi modul + RBAC (`132_insert_plan-edit_module.sql`): `developer`, `unit-pemohon`.
