# Changelog: contract-payment

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — v0.1

### Added

- Modul `contract-payment`: daftar termin, syarat pencairan, pengajuan tagihan, keputusan keuangan, dan panel sinkron pembayaran.
- Aturan murni: total jenis termin terhadap nilai berjalan, ID transaksi eksternal tidak boleh pindah tagihan, matriks status §7.4, pembayaran lunas tidak melebihi nilai yang disetujui.
- Syarat yang belum terpenuhi, termasuk rujukan BAST, dicatat sebagai catatan dan belum mengunci persetujuan.
- Notifikasi pengajuan tagihan ke grup `keu`, serta revisi atau penolakan ke pengaju dan penyedia.
- Registrasi RBAC `docs/database/script/282_insert_contract-payment_module.sql` (belum dieksekusi).
- Tab Termin & Pembayaran pada hub `contract` membuka modul ini.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
