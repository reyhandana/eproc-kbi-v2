# Changelog: usulan-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — picklist RUP + autofill

### Changed

- Label picklist **Rencana Umum Pengadaan**; memilih paket mengisi nama kegiatan, uraian, jenis, metode, lokasi, sumber/kode/pagu, PIC, jenis kontrak, dan target pelaksanaan bila data rencana terisi.

## 2026-09-08 — picklist unit kerja

### Added

- Select unit kerja dari `organisasi` (`usulan_organisasi_picklist`); simpan `organisasi_id` + snapshot `unit_id`.

## 2026-09-08 — picklist RUP dikirim

### Changed
- Picklist item rencana hanya status `dikirim`.

## 2026-09-08 — tanpa tim & penyedia

### Removed

- Langkah wizard Tim & penyedia. Alur: Identitas → Lingkup → Lampiran → Tinjau.

## 2026-09-08 — metode opsional

### Changed

- Metode pengadaan tidak wajib di wizard; label usulan. Dikunci di modul `paket`.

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

- Modul wizard buat/ubah usulan (`onmenu=0`, `onview=modal`).
- Handler + UI langkah: identitas, metode & anggaran, lingkup, lampiran, tim & penyedia, tinjau.
- Registrasi RBAC `docs/database/script/080_insert_usulan-edit_usulan-view_modules.sql`.
- Composable `useUsulanEdit` (dibuka dari `usulan` / `usulan-view`).

### Changed

- `onview` diganti `panel` (tab), bukan modal. Composable `useUsulanEdit` membuka tab multi-instance.

### Fixed

- (kosong)

### Removed

- (kosong)
