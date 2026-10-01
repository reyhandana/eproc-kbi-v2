# Changelog: procurement-request

## 2026-10-01 — dipakai paket

### Changed
- Transisi `menjadi_paket → disetujui` diizinkan (pelepasan saat paket dibatalkan/tender ulang).

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-01 — modul baru

### Added
- Daftar dan detail Procurement Request (standar UI rule 25): kartu ringkasan, filter Tahun/Pola/Metode/Status, urut server, Export CSV, hero + riwayat persetujuan + aktivitas.
- Aksi `proc_req_list/get/submit/delete/cancel`; tiga pola pembentukan (RUP langsung, konsolidasi, pemecahan) dengan alokasi qty di level item.
- Tabel `proc_req*` (skrip `138`), registrasi + RBAC (`139`), alur dummy + grup `tim-pengadaan` untuk akun pengadaan dummy (`140`).
