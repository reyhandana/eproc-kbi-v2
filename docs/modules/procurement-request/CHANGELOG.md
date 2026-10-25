# Changelog: procurement-request

## 2026-10-25 — breakdown multi ruang lingkup

### Added
- Detail: kartu **Ruang Lingkup** (jenis, kontrak, skema PO/SPK, item + subtotal) bila `struktur_lingkup = multi`.
- Daftar: hint **Multi lingkup** di sub kolom Metode.

### Changed
- Mode multi: jenis pengadaan / kategori / jenis kontrak di kartu Informasi diganti ringkasan struktur (detail per lingkup).

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-22 — daftar: kolom Pola dihapus, Sumber berupa list

### Changed
- Kolom **Pola** dihapus dari tabel (dan ekspor CSV); jumlah item dipindah ke sub kolom Metode. Filter Pola tetap ada.
- Kolom **Sumber**: bila lebih dari satu (PR / kode RUP) tampil sebagai daftar `li`; satu sumber tetap teks biasa.

## 2026-10-22 — edit user + kunci published

### Changed
- User (`proc_req_update`) boleh ubah **Draft / Revisi / Disetujui**.
- Status **published+** hanya superadmin lewat `proc_req_update_published` (modul form).
- Skrip RBAC `225_insert_proc_req_update_published_action.sql` (grup `developer`, `admin-sistem`).

## 2026-10-22 — aksi publish langsung / terjadwal

### Added
- Action `proc_req_publish` + dialog **Umumkan paket** (langsung atau jadwal tanggal/waktu).
- Jadwal lewat: naik otomatis ke `published` saat list/get.
- Skrip RBAC `224_insert_proc_req_publish_action.sql`.

## 2026-10-22 — satu pintu edit data pengadaan

### Changed
- Katalog `paket*` tidak membentuk/mengubah data; entry form hanya modul ini → **`procurement-paket-edit`**.

## 2026-10-22 — merge ProcReq → paket

### Changed
- Backend daftar/detail/mutasi memakai tabel **`paket*`** (status digabung draft…published…).
- Form tab penuh: modul **`procurement-paket-edit`** (bukan `procurement-request-edit`).

## 2026-10-22 — detail ke procurement-paket-view

### Changed
- Detail inline diganti: klik baris / aksi lihat membuka tab `procurement-paket-view` (`useProcReqView`).
- Orkestrator hanya daftar + aksi submit/hapus/batal; event `open_detail` membuka modul view.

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
