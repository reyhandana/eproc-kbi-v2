# Changelog: contract-payment

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — grup keu dihapus

### Changed

- Putusan tagihan, sinkron bayar, dan notifikasi pengajuan memakai `tim-pengadaan` (bukan `keu`). Skrip `421`.

## 2026-10-24 — Daftar dan dialog

### Changed

- Halaman daftar termin. Syarat, tagihan, keputusan, dan sinkron bayar ada di dialog baris.

## 2026-10-24 — Kontrak integrasi keuangan

### Added

- SPEC §Integrasi keuangan: format payload `payment_sync` untuk sistem ERP/keuangan.

### Changed

- JSDoc `paymentSync` di `eprocContractPaymentService` selaras SPEC.

## 2026-10-24 — Syarat termin mengunci persetujuan

### Added

- Indikator terpenuhi atau belum pada daftar syarat termin.
- Pengecualian persetujuan: keuangan mengirim override beserta catatan, dan keduanya tercatat di jejak audit.

### Changed

- `invoice_decide` dengan keputusan setujui ditolak bila syarat BAST belum disetujui, progres belum disetujui, milestone belum selesai, dokumen belum ada, atau syarat manual belum terpenuhi.
- Pengajuan tagihan tetap mencatat syarat yang belum terpenuhi sebagai catatan, tanpa menolak pengajuan.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Verifikasi Fase 1

### Added

- (kosong)

### Changed

- Verifikasi bersama hub `contract`: tes `eprocContractPaymentHelpers` dan `form-rules` lulus. Checklist smoke (termin, tagihan, sinkron sekali, ID eksternal yang sama ditolak bila pindah tagihan) ada di `docs/modules/contract/CHANGELOG.md`. Belum dijalankan di UI karena belum ada baris kontrak.

### Fixed

- (kosong)

### Removed

- (kosong)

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
