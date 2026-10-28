# Changelog: plan-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — pesan isian wajib + daftar field

### Changed
- `validateForSave` memakai `formatRequiredFieldsMessage` (`Lengkapi isian yang wajib: …`).

## 2026-10-15

### Changed
- Label **Saran Metode Pengadaan** (ganti "Metode Pengadaan"); jadwal: **Target Selesai Pengadaan** (`plan_item_tgl_selesai_pengadaan`) — skrip `183_alter_plan_item_tgl_selesai_pengadaan.sql`.

## 2026-09-30 — modul baru

### Added
- Modul `plan-edit`: form tambah/ubah paket RUP sebagai tab penuh (kartu bagian + Ringkasan + Kelengkapan; footer Batal / Simpan Draft / Simpan & Lanjutkan).
- `form-rules.ts` (dipindah dari modul `plan`) + tes.
- Registrasi modul + RBAC (`132_insert_plan-edit_module.sql`): `developer`, `unit-pemohon`.
