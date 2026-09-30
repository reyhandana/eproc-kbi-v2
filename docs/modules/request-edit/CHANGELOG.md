# Changelog: request-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-30 — standar UI baru (rule 25)

### Changed
- Form satu tab penuh bertampilan standar: kartu bagian (Informasi Request, Klasifikasi Pengadaan, Anggaran, Jadwal & Pelaksanaan, Justifikasi Penunjukan bila metode penunjukan, Lingkup & Rincian, Lampiran) + panel kanan Ringkasan dan Kelengkapan (maks. 90%).
- Stepper wizard dihapus. Footer: Batal, Simpan Draft (tetap di form), Simpan & Lanjutkan (validasi, tutup form, buka detail). Ajukan dipindah ke detail (Proses Lanjutan).
- Nomor request boleh dikosongkan (otomatis).

### Added
- `form-rules.ts` (`evaluateForm`, `validateForSave`) + tes.

## 2026-09-30 — prefill dari detail RUP

### Added
- Form baru menerima `payload.plan_item_id` (dari detail RUP): paket RUP langsung terpilih dan field yang cocok terisi otomatis.

## 2026-09-10 — Rename usulan-edit → request-edit

### Changed

- `module_id` / folder: `usulan-edit` → `request-edit` (skrip `116`); composable `useRequestEdit`.

## 2026-09-08 — picklist RUP + autofill

### Changed

- Label picklist **Plan Umum Pengadaan**; memilih paket mengisi nama kegiatan, uraian, jenis, metode, lokasi, sumber/kode/pagu, PIC, jenis kontrak, dan target pelaksanaan bila data plan terisi.

## 2026-09-08 — picklist unit kerja

### Added

- Select unit kerja dari `organisasi` (`request_organisasi_picklist`); simpan `organisasi_id` + snapshot `unit_id`.

## 2026-09-08 — picklist RUP dikirim

### Changed
- Picklist item plan hanya status `dikirim`.

## 2026-09-08 — tanpa tim & penyedia

### Removed

- Langkah wizard Tim & penyedia. Alur: Identitas → Lingkup → Lampiran → Tinjau.

## 2026-09-08 — metode opsional

### Changed

- Metode pengadaan tidak wajib di wizard; label request. Dikunci di modul `paket`.

## 2026-09-08 — lumpsum 1 lingkup 1 baris

### Changed

- Jenis kontrak Lumpsum: langkah Lingkup jadi form langsung (1 lingkup, 1 baris). Ganti ke Lumpsum menghapus rincian lama setelah konfirmasi.

## 2026-09-08 — identitas & anggaran satu langkah

### Added

- Field identitas pengajuan (nomor, tanggal, unit, PIC, nama kegiatan, jenis/kategori, metode, sumber/kode/pagu, HPS, lokasi, target, jangka waktu, jenis kontrak, cara pembayaran, TKDN, PIC teknis).
- Picklist jenis pengadaan lokal.

### Changed

- Langkah Identitas dan Metode & anggaran digabung jadi satu tab.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-08 — multi ruang lingkup

### Added

- Kartu ruang lingkup + tabel rincian kebutuhan (qty, satuan, harga satuan, subtotal).
- Total HPS/OE dihitung dari rincian (bukan input manual).

### Changed

- Langkah Lingkup: daftar ruang lingkup (nama, cuplikan uraian, jumlah rincian, subtotal); tambah/ubah lewat `AppModalDialog` (nama, uraian, tabel rincian).

## 2026-09-08 — v0.1

### Added

- Modul wizard buat/ubah request (`onmenu=0`, `onview=modal`).
- Handler + UI langkah: identitas, metode & anggaran, lingkup, lampiran, tim & penyedia, tinjau.
- Registrasi RBAC `docs/database/script/080_insert_request-edit_request-view_modules.sql`.
- Composable `useRequestEdit` (dibuka dari `request` / `request-view`).

### Changed

- `onview` diganti `panel` (tab), bukan modal. Composable `useRequestEdit` membuka tab multi-instance.

### Fixed

- (kosong)

### Removed

- (kosong)
