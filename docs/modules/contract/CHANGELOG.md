# Changelog: contract

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — Dokumen, riwayat, dan deep-link hub

### Added

- Action `document_list` dan `document_upsert`: meta dokumen (jenis, nama, tautan http(s), versi, final) pada `contract_document`, dengan jejak audit. Dokumen final tidak dapat diubah.
- Tab Dokumen: daftar plus dialog tambah/ubah. Tab Riwayat: agregat `audit_log` entitas kontrak dan anaknya, dengan filter jenis.
- Skrip `docs/database/script/283_contract_document_actions.sql` (belum dieksekusi).
- Notifikasi tenggat milestone (dekat 7 hari atau terlambat) saat milestone disimpan, bila tanggal jatuh tempo berubah.

### Changed

- Deep-link Progres, Termin & Pembayaran, dan Pemeriksaan & BAST memakai `ready: true` dan payload `contract_id`.
- Mutasi sensitif progres, pembayaran, dan BAST sudah memanggil `writeAudit`; tidak diubah selain notifikasi tenggat.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Deep-link progres

### Changed

- Tab Progres di detail kontrak membuka modul `contract-progress` (`ready: true`).

### Added

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Hub list dan detail (Task 1.1)

### Added

- Modul `contract`: daftar (filter, tabel lazy, status Indonesia, paginasi) dan detail hub (hero, KPI stub, tab Ringkasan, deep-link progres/pembayaran/BAST, placeholder garansi/evaluasi, dokumen, riwayat).
- `eprocContractService`: `contract_list` + summary, `contract_get`, `contract_activate`, `contract_update_meta`, picklist vendor/unit; own-data vendor dan PIC.
- Aturan murni: whitelist urutan, matriks status, parse meta.
- Registrasi RBAC `docs/database/script/280_insert_contract_module.sql` (belum dieksekusi).

### Changed

- SPEC diselaraskan dengan action dan batas modul yang sudah diimplementasi.

### Fixed

- Deep-link tab Progres dan Termin & Pembayaran: `ready: false` sampai modul sibling ada (review Task 1.1).

### Removed

- (kosong)

## 2026-10-24 — Fase 0 fondasi (Task 0.1)

### Added

- `SPEC.md` — stub hub pelaksanaan Contract Management; batas vs modul `kontrak`; rename tabel planned; inventory referensi kode `kontrak*`; link plan `docs/superpowers/plans/2026-10-23-contract-management.md` dan design doc.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
