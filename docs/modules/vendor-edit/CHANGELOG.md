# Changelog: vendor-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-30 — modul baru

### Added
- Form entry penyedia sebagai tab penuh dengan 9 tab: Identitas, PIC, Alamat, NIB & KBLI, Izin & Dokumen, Akta, Manajerial, Pembayaran, Pengalaman (perorangan menyembunyikan NIB, Akta, Manajerial).
- Panel kanan Ringkasan + Kelengkapan per tab; footer Batal / Sebelumnya / Berikutnya / Simpan Draft / Simpan & Lanjutkan.
- Tab berbaris memakai tabel + dialog tambah/ubah (tersimpan langsung; aktif setelah draft Identitas tersimpan). KBLI dicari dari master `md_kbli`.
- `form-rules.ts` (`evaluateForm`, `validateForSave`) + tes.
- Registrasi modul + RBAC (`137_insert_vendor-edit_module.sql`).
