# Changelog: request

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-21 — HPS disembunyikan di UI

### Removed
- KPI Total HPS, kolom HPS di tabel, dan kolom HPS di ekspor CSV (diganti KPI Menunggu).
- Kolom `request_hps` tetap di DB/API.

## 2026-10-21 — Show Summary

### Changed
- Kartu ringkasan daftar default tersembunyi; tombol **Show Summary** / **Hide Summary** di samping **Buat Request** (composable `useListSummaryToggle`).

## 2026-10-01 — keterkaitan Procurement Request

### Added
- `request_get` memuat `proc_req[]` (nomor, status, jumlah dialokasikan) dan `alokasi_status` (belum/sebagian/penuh, dihitung dari alokasi aktif). Detail PR menampilkan kartu "Procurement Request".

## 2026-09-30 — tautan inbox approval

### Changed

- Keputusan approver Purchase Request ada di modul `request-approval` (inbox tugas milik user), bukan di daftar `request`. `request_submit` tetap membuat `approval_instance` tipe `request` dan `request_status` `pending`; approver membuka inbox itu untuk setuju / tolak / kembalikan (sinkron status + saldo).

## 2026-09-30 — standar UI baru (rule 25)

### Added
- Aksi `request_delete`: hapus request berstatus draft / dikembalikan / ditolak (saldo paket RUP dilepas bila sempat dicadangkan; lingkup, rincian, lampiran, tim, vendor ikut terhapus; audit `delete`).
- Nomor request otomatis `PR-{tahun}-{urut 4 digit}` saat nomor dikosongkan (urutan per tenant + tahun, dikunci dalam transaksi). Skrip `131_request_delete_and_nomor.sql` mendaftarkan action dan mengisi nomor data lama.
- `request_list`: filter `tahun`, `organisasi_id`/`unit_id`, `jenis_pengadaan_id`, `status`, kata kunci (termasuk nomor); urutan server `sort_field`/`sort_order` (whitelist: nomor, judul, unit, jenis, tanggal, hps, status); `summary` berisi `status_counts`, `total_hps`, `tahun_options`, `unit_options`, `jenis_options`; baris memuat `unit_nama`, `jenis_pengadaan_nama`, `metode_nama`.

### Changed
- Daftar request memakai tampilan standar: breadcrumb, 4 kartu ringkasan, filter + cari + Export CSV, tabel urut server, pil status berikon, aksi mata/pensil/menu (Lihat detail, Ajukan, Hapus), paginasi bernomor. Label status: Draft, Dikirim, Proses Persetujuan, Disetujui, Ditolak, Revisi.
- `request_get`: menambah `unit_nama`, `approval` (timeline) dan `aktivitas`.

## 2026-09-29 — approval berjenjang dari alur master

### Changed
- `request_submit` mengirim `nilai` (HPS) ke `startApproval` agar alur master alur sistem dipilih menurut rentang nilai.

## 2026-09-10 — Rename usulan → request + N:M paket

### Changed

- `module_id` / tabel / folder: `usulan*` → `request*` (skrip `114`, `116`).
- Satu request boleh masuk banyak paket (`paket_request`); paket boleh tanpa request (plan-only).
- Approval tipe dokumen: `usulan` → `request`.

## 2026-09-10 — picklist jenis kontrak

### Added

- Action `request_jenis_kontrak_picklist` di `request-edit` (baca `md_jenis_kontrak`); form menyimpan `jenis_kontrak_kode`. Skrip `111_insert_jenis_kontrak_picklist_actions.sql`.

### Changed

- Deteksi Lumsum menerima kode `lumsum` dan teks legacy `Lumpsum`.

## 2026-09-08 — picklist RUP + autofill

### Changed

- `request_plan_item_picklist` mengembalikan field paket RUP untuk autofill form request.

## 2026-09-08 — picklist RUP dikirim

### Changed
- Picklist item plan hanya status `dikirim` (bukan header `aktif`).

## 2026-09-08 — tanpa tim & penyedia

### Changed

- Submit tidak lagi menyisipkan anggota tim otomatis (kepatuhan/keu).

### Removed

- UI unit tidak lagi menyusun tim atau mengundang penyedia (tabel `request_tim` / `request_vendor` tetap; action lama hanya kompatibilitas API).

## 2026-09-08 — metode opsional

### Changed

- `request.metode_id` boleh kosong sampai Tim Pengadaan mengunci metode saat membentuk paket (`084_request_metode_optional.sql`).
- Insert/update/submit tidak mewajibkan metode; justifikasi penunjukan hanya jika metode penunjukan dipilih.

## 2026-09-08 — lumpsum 1 lingkup 1 baris

### Changed

- Submit Lumpsum menolak lebih dari satu ruang lingkup atau satu baris kebutuhan.

## 2026-09-08 — identitas & anggaran satu langkah

### Added

- Kolom identitas pengajuan (nomor, tanggal, PIC, jenis/kategori, lokasi, sumber/kode/pagu) + pelaksanaan/kontrak/TKDN di `request_detail` (`083_alter_request_identitas_fields.sql`).
- Picklist `request_jenis_pengadaan_picklist` (baca `md_jenis_pengadaan` dari handler sendiri).

### Changed

- Label `request_judul` = nama kegiatan.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-08 — multi ruang lingkup

### Added

- Tabel `request_lingkup` + `request_lingkup_item` (`082_create_request_lingkup_tables.sql`).
- Payload `lingkup[]` pada insert/update; HPS = jumlah subtotal rincian.
- Tes helper subtotal / submit lingkup di `eprocRequestHelpers.test.ts`.

### Changed

- HPS header tidak lagi diisi manual; `requireHps` menolak 0 saat submit.
- `request_detail.request_ruang_lingkup` tidak ditulis lagi (teks lama dimigrasi jadi satu lingkup).

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-08

### Added

- Chrome list/detail `EprocDomainCard` + `AppTable` (toolbar `AppTableSearchBar`, paginator di `#footer`).
- Buka form/detail lewat modul anak `request-edit` (wizard panel) dan `request-view` (profil tab).

### Changed

- UI daftar saja: form dialog dan detail in-page dipindah ke `request-edit` / `request-view`.
- Handler list menjadi wrapper `_shared/eprocRequestService` (mutasi API lama tetap ada).
- Helper domain dipindah ke `_shared/eprocRequestHelpers.ts`.

### Removed

- Form modal dan mode detail di `request.vue`.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 08 Task 2

### Added

- Handler `apps/mod/request/request.ts` — CRUD, submit + `startApproval`, sync status approval, reserve/release saldo, tim otomatis, dokumen/vendor, picklist lokal.
- Helper + tes `helpers.ts` / `helpers.test.ts` — gate `request_form`, justifikasi penunjukan, `plan_binding`, reserve/release.
- UI `request.vue` + `request.css` — shell list/detail, form, lampiran, tim, undangan vendor (tanpa `module('vendor')`).
- Action picklist di `041_insert_request_module.sql` (idempotent): `request_metode_picklist`, `request_vendor_picklist`, `request_plan_item_picklist`.
- Kolom `request_saldo_reserved` di `040_create_request_tables.sql` (idempotent ALTER).

### Changed

- `SPEC.md` — dokumentasi reserve/release/commit saldo, MVP `plan_binding=multiple`, daftar action picklist, status Implemented Task 2.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 08 Task 1

### Added

- `SPEC.md` — flow FSD-3, status draft→…→disetujui/ditolak/dikembalikan, aturan `plan_binding` (strict/loose/multiple), heuristik justifikasi penunjukan, matriks action/RBAC.
- Skrip `docs/database/script/040_create_request_tables.sql` — DDL `request`, `request_detail`, `request_dokumen`, `request_tim`, `request_vendor`.
- Skrip `docs/database/script/041_insert_request_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver` / `keu` / `kepatuhan` / `tim-pengadaan`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
