# Changelog: contract-bast

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — Layout list standar + ikon menu

### Changed

- Halaman daftar memakai layout flat (breadcrumb, judul, kartu filter, tab, paginasi bernomor) selaras `contract-progress` / `contract-warranty`; tidak lagi `EprocDomainCard`.
- Status memakai pil lokal `RefStatusTag`.
- Ikon modul di menu: `ti ti-clipboard` (subset Tabler); skrip `320_contract-bast_icon_clipboard.sql`.

## 2026-10-24 — Daftar, dialog, dan profil

### Changed

- Klik baris BAST membuka `contract-bast-view`. Ajukan, serah terima, inspeksi, dan temuan tetap dialog di daftar ini. Setujui dan tolak pindah ke profil.

## 2026-10-24 — Hook inventory (stub)

### Added

- Action `bast_handoff_inventory` (handler stub; registrasi RBAC di skrip `287`).
- SPEC: payload `bast_id`, respons skip, batas tanggung jawab vs modul `inventory`.

## 2026-10-24 — Verifikasi Fase 1

### Added

- (kosong)

### Changed

- Verifikasi bersama hub `contract`: tes `eprocBastHelpers` lulus (15). Checklist smoke (serah terima parsial → inspeksi diterima → BAST disetujui) ada di `docs/modules/contract/CHANGELOG.md`. Belum dijalankan di UI karena belum ada baris kontrak.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — v0.2

### Added

- `handover_submit`, `handover_inspect`, `finding_upsert` menulis `handover_request`, `handover_item`, `handover_inspection`, dan `inspection_finding`.
- Daftar serah terima dan temuan lewat `bast_list` (`daftar=handover` | `daftar=finding`) plus detail berkas serah terima.
- Tab UI: Serah terima, Inspeksi, Temuan, dan tautan ke pengajuan BAST dengan `handover_request_id`.
- Aturan murni transisi status §8.4 (serah terima dan BAST), kunci dokumen disahkan, dan tes di `eprocBastHelpers.test.ts`.

### Changed

- Banyak BAST per kontrak: baris yang sudah diajukan atau disahkan tidak ditimpa. Nomor terisi tetap unik. Persetujuan mengunci dokumen (`bast_terkunci` bila kolom ada).
- BAST pelaksanaan menolak pengajuan tanpa serah terima yang sudah diterima (bila tabel serah terima ada). Temuan blocker terbuka menghalangi penerimaan dan pengajuan.
- Filter jenis default tetap pelaksanaan; penutupan tetap bisa dipilih.

### Fixed

- (tidak ada)

### Removed

- Stub pesan “pemeriksaan belum tersedia” pada ketiga aksi handover/temuan.

## 2026-10-24 — v0.1

### Added

- Modul awal: SPEC, handler `contract-bast`, UI daftar/detail, service `eprocBastService` + aturan murni `eprocBastHelpers`.
- Aksi `data_list`, `bast_list`, `bast_get`, `bast_submit`, `bast_approve`, `bast_reject`.
- Stub `handover_submit`, `handover_inspect`, `finding_upsert` (pesan belum tersedia).
- Skrip registrasi `docs/database/script/279_insert_contract-bast_module.sql` (belum dieksekusi pada tugas ini): RBAC `developer`, `tim-pengadaan`, `pemeriksa-bast`, `vendor`, serta baca untuk `pengawas-teknis` / `contract-owner` / `executive`; cabut aksi BAST dari `kontrak`; tautan tahap `bast` ke modul ini.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
