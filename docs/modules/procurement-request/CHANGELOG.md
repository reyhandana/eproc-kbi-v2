# Changelog: procurement-request

## 2026-10-21 — tombol Buat Paket

### Changed
- Label tombol daftar: **Buat Paket** (sebelumnya Buat Procurement Request).
- Menu pilihan pola (PR Langsung / Konsolidasi / Pemecahan) dihapus; tombol membuka wizard **Buat Paket Pengadaan** (`procurement-request-edit`).

## 2026-10-21 — nama menu Paket Pengadaan

### Changed
- Label menu `fw_modules.name` → **Paket Pengadaan** (skrip `211`); `module_id` tetap `procurement-request`.

## 2026-10-21 — menu ke section Procurement

### Changed
- Menu dipindah dari Pre Procurement ke section **Procurement** (sebelum Paket); skrip `204_menu_procurement_request_ke_procurement.sql`.

## 2026-10-19 — detail selaras form edit

### Changed
- `ProcReqDetailView`: informasi lengkap (PR sumber, anggaran/HPS, rentang tanggal, tahap, persyaratan & dokumen tabel seperti form).


## 2026-10-19 — sumber PR & pola pr_langsung

### Changed
- Pola `rup_langsung` diganti `pr_langsung` (label PR Langsung); pembentukan baru hanya dari Purchase Request disetujui.
- Skrip migrasi `194_alter_proc_req_pola_pr_langsung.sql`.

## 2026-10-01 — dipakai paket

### Changed
- Transisi `menjadi_paket → disetujui` diizinkan (pelepasan saat paket dibatalkan/tender ulang).

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-01 — modul baru

### Added
- Daftar dan detail Procurement Request (standar UI rule 25): kartu ringkasan, filter Tahun/Pola/Metode/Status, urut server, Export CSV, hero + riwayat persetujuan + aktivitas.
- Aksi `proc_req_list/get/submit/delete/cancel`; tiga pola pembentukan (RUP langsung, konsolidasi, pemecahan) dengan alokasi qty di level item.
- Tabel `proc_req*` (skrip `138`), registrasi + RBAC (`139`), alur dummy + grup `tim-pengadaan` untuk akun pengadaan dummy (`140`).
