# Changelog: procurement-paket-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-23 — Tim Pengadaan: Ketua & Anggota

### Changed
- Tab Tim Pengadaan: hilangkan **PIC utama**; jabatan diganti **Ketua** (maks. 1) dan **Anggota**.
- Dialog tambah anggota: pilih jabatan (SelectButton); menyimpan Ketua baru menurunkan Ketua lama menjadi Anggota.
- Pratinjau dokumen & kelengkapan form memakai label Ketua.

## 2026-10-22 — edit published hanya superadmin

### Added
- Action `proc_req_update_published` (skrip `225`); form editable untuk published+ hanya bila punya action itu.
- User biasa boleh ubah status **Disetujui** (belum diumumkan).

## 2026-10-22 — rename dari procurement-request-edit + SSOT paket

### Changed
- `module_id` / folder diganti **`procurement-paket-edit`** (skrip `222`).
- Persistensi form menulis ke tabel **`paket*`** (+ `paket_item_source`); API payload tetap memakai nama field `proc_req_*` untuk kompatibilitas UI.

### Added
- Skrip migrasi data: `221_merge_proc_req_into_paket.sql` (wipe paket lama → isi dari proc_req).
