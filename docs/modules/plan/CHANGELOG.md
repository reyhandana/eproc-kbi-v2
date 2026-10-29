# Changelog: plan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-30 — detail dipindah ke plan-view

### Changed
- Orkestrator hanya daftar; klik judul/mata → tab `plan-view` (`usePlanView`).

### Removed
- `components/PlanDetailView.vue` (inline detail).

## 2026-10-28 — organisasi_kode + unit pengusul hierarki (skrip 442)

### Added
- Kolom `plan.organisasi_kode` (skrip `442`).

### Changed
- Simpan paket: `instansi_id`, `organisasi_id`, `organisasi_kode`, `organisasi_nama` dari pilihan Unit Pengusul (jalur hierarki, pola `request-edit`).
- Header `plan` unik per `(instansi_id, plan_tahun, plan_tipe, organisasi_id)`.
- Seed `440_seed_10_plan_rup_tono.sql` mengisi `organisasi_kode`.
- Daftar / get / picklist: filter `organisasi_kode` exact + `LIKE kode.%` (unit atas melihat turunan; `1.02` tidak melihat `1.01.*`).

## 2026-10-28 — status paket: Draft & Dikirim (skrip 441)

### Changed
- `plan_item_status` hanya `draft` | `dikirim` (constraint DB 441); UI badge/filter/KPI selaras.
- Kirim approval → status `dikirim`; sinkron approval terminal: disetujui tetap `dikirim`, ditolak/dikembalikan → `draft`.
- Picklist PR/paket: `draft` dan `dikirim`. Seed contoh: `440_seed_10_plan_rup_tono.sql`.

## 2026-10-28 — instansi_id / organisasi_id (skrip 437)

### Fixed
- Skrip 437: gabung header plan duplikat (legacy per `unit_id`) sebelum unique `(instansi_id, plan_tahun, plan_tipe)`; `plan_rkap` drop/recreate constraint `uq_plan_rkap_sumber`.

### Changed
- Tabel `plan`: `tenant_id` → `instansi_id`, `unit_id` → `organisasi_id` + snapshot `organisasi_nama`.
- Tabel `plan_item`, `plan_rkap`: `tenant_id` → `instansi_id`.
- Query modul plan/plan-rkap/request picklist/dashboard memakai `work.instansi_id`; MD/approval/audit tetap `config_tenant_id`.

## 2026-10-28 — list/picklist tanpa meta tenant_id

### Changed
- `plan_list` / get / mutasi / picklist memakai `resolveRequestWorkContext` (`config_tenant_id` + scope `jabatan_id` pada header `plan`).
- UI daftar: Select **Jabatan aktif** bila user punya >1 penempatan (`useActorWorkContext`); action `user_jabatan_list` (skrip `394`).

## 2026-10-28 — konteks jabatan di header plan

### Added
- Kolom `plan.user_id`, `organisasi_id`, `user_jabatan_id`, `jabatan_id`, plus snapshot `jabatan_nama` / `organisasi_nama` (skrip `387`).
- Header baru diisi dari penempatan jabatan aktif (pola sama `request`); find-or-create per tenant+tahun+tipe+organisasi.

## 2026-10-28 — picklist RUP tanpa wajib Disetujui

### Changed
- Approval RUP tetap opsional; paket berstatus **`draft` atau `disetujui`** muncul di picklist request/paket dan boleh **Buat Purchase Request** dari detail.
- Konstanta siap pakai: `PLAN_ITEM_STATUSES_SIAP` / `isPlanItemSiap` (bukan hanya `disetujui`).

## 2026-10-25 — batas dengan plan-rkap

### Changed

- SPEC: pos anggaran dari sistem penganggaran hidup di modul `plan-rkap`, terpisah dari paket RUP.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-21 — Show Summary

### Changed
- Kartu ringkasan daftar default tersembunyi; tombol **Show Summary** / **Hide Summary** di samping **Tambah Paket RUP**.

## 2026-09-30 — form tambah/ubah jadi tab penuh

### Changed
- Dialog tambah/ubah paket dihapus; daftar dan detail membuka modul `plan-edit` sebagai tab baru (`usePlanEdit`). Daftar memuat ulang lewat event `fw:plan-saved`.
- Service/helper RUP dipindah ke `_shared/eprocPlanService.ts` + `eprocPlanHelpers.ts` (dipakai `plan` dan `plan-edit`); `plan.ts` kini hanya dispatch.

## 2026-09-30 — desain detail paket RUP

### Added
- Halaman detail sesuai desain: breadcrumb, hero dengan kode paket + kartu Pagu/Terpakai/Saldo/Utilisasi, Informasi Paket (avatar penanggung jawab), Jadwal Pengadaan (relatif hari, durasi), kartu Dokumen Pendukung (keadaan kosong), Riwayat Persetujuan bergaya timeline, Aktivitas Terakhir.
- Menu **Proses Lanjutan** menurut status; **Buat Purchase Request** membuka `request-edit` dengan paket RUP terpilih.
- Kolom `plan_item_kode` (`RUP-{tahun}-{urut}`) + generator saat insert; kode ikut pencarian daftar (skrip `130`).
- `plan_get` mengembalikan `aktivitas` (10 aktivitas audit terakhir); `detail-rules.ts` (hari relatif, durasi, utilisasi, inisial) + tes.

### Changed
- Tombol Ubah tetap tidak tampil untuk paket Disetujui (hanya lihat).

## 2026-09-30 — desain dialog Tambah/Ubah Paket RUP

### Added
- Dialog dua kolom sesuai desain: bagian Informasi Paket, Klasifikasi Pengadaan, Anggaran, Jadwal Pengadaan, Uraian Kebutuhan; panel Ringkasan Paket live + Kelengkapan Informasi (persen, checklist per bagian) + kartu informasi dokumen pendukung.
- Tombol **Simpan Draft** (simpan & kembali ke daftar) dan **Simpan & Lanjutkan** (semua isian wajib, buka detail).
- `form-rules.ts` (`evaluateForm`, `validateForSave`) + tes.
- Locale Indonesia untuk PrimeVue (`app.js`): DatePicker menampilkan "15 Oktober 2026".

### Changed
- Field **Catatan** tidak lagi di form (nilai lama tetap tersimpan); Penanggung Jawab dan Sumber Anggaran kini wajib untuk Simpan & Lanjutkan; Tahun Anggaran berupa pilihan.

## 2026-09-29 — desain daftar RUP

### Added
- Daftar paket mengikuti desain RUP: kartu ringkasan (total paket, total pagu, disetujui, draft & revisi), filter tahun/unit/jenis/status, Export CSV, kolom jadwal + durasi, pagu & saldo, badge status berikon, menu aksi (kebab), paginasi bernomor.
- `plan_list`: filter `unit`, `jenis_pengadaan_id`; urut server-side (`sort_field`, `sort_order`, whitelist); `summary.total_pagu`, `summary.tahun_options`.
- Skrip `129`: judul halaman "Rencana Umum Pengadaan (RUP)" dari `fw_modules`.

### Changed
- Label status: `menunggu_approval` → "Proses Persetujuan", `dikembalikan` → "Revisi".

## 2026-09-29 — unit pengusul dari master organisasi

### Added
- Action `plan_unit_picklist` (skrip `128`): daftar Direktorat / Kantor Cabang (`organisasi.level_sort = 1`).

### Changed
- Field **Unit pengusul** pada form paket kini berupa pilihan (bukan teks bebas); nilai lama di luar daftar tetap tampil.

## 2026-09-29 — paket disetujui hanya lihat

### Changed
- Paket berstatus `disetujui` tidak dapat diubah lagi (`plan_update` ditolak dengan pesan pengguna); UI hanya menampilkan Detail.

## 2026-09-29 — approval berjenjang, detail, form ringkas

### Added
- Status `menunggu_approval`, `disetujui`, `ditolak`, `dikembalikan` (skrip `121`); `plan_submit` mengajukan ke approval (alur master, nilai = pagu).
- Halaman **detail** paket (hero, info, timeline persetujuan); `plan_get` menyertakan `approval`; `plan_list` menerima filter `status` dan mengembalikan `summary.status_counts`.
- Sinkron status dari instance approval (`_shared/eprocPlanApproval.ts`).

### Changed
- UI mengikuti pola `dev-ref-customer` (list ⇄ detail); form dipersempit menjadi 12 field (kolom DB lama tetap ada).
- Picklist request/paket kini membaca `disetujui` (bukan `dikirim`); `dikirim` lama dimigrasi menjadi `disetujui`.
- Hapus paket diizinkan untuk `draft`/`dikembalikan`/`ditolak`.

## 2026-09-10 — Rename rencana → plan

### Changed

- `module_id` / tabel / folder: `rencana*` → `plan*` (skrip `114`, `116`).
- Relasi ke paket: jalur plan-only lewat `paket.plan_item_id` (lihat modul `paket`).

## 2026-09-10 — picklist jenis kontrak

### Added

- Action `plan_jenis_kontrak_picklist`; form paket memilih dari `md_jenis_kontrak` (simpan kode). Skrip `111`.

## 2026-09-08

### Added
- Form paket RUP lima bagian (informasi umum, kebutuhan, anggaran, jadwal, PIC); daftar + filter tahun.
- Kolom `plan_item_status` (`draft` \| `dikirim` \| `final`) dan field form; skrip `085`, `086`.
- Action `plan_delete`, `plan_jenis_picklist`, `plan_metode_picklist`.

### Changed
- Satu baris UI = satu `plan_item`; header `plan` otomatis per tahun.
- Submit: Draft → Dikirim tanpa approval.
- Picklist request hanya status Dikirim.
- Tambah / ubah paket membuka dialog form; daftar tetap di layar.

## 2026-09-08 — UI card

### Changed
- UI list/detail memakai `EprocDomainCard` + `AppTable` (pola master-metode); shell custom `er-shell` dihapus.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

## 2026-09-07 — Plan 06 Task 1

### Added
- `SPEC.md` — flow per `plan_tipe`, gate `plan_type=none`, `plan_binding`, matriks action/RBAC.
- Skrip `docs/database/script/036_create_plan_tables.sql` — DDL `plan` + `plan_item`.
- Skrip `docs/database/script/037_insert_plan_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver`.
- Handler `apps/mod/plan/plan.ts` + `helpers.ts` + tes unit gate/import.
- UI `plan.vue` + CSS — list filter tahun/unit, detail item pagu/saldo, Message bila nonaktif.
- Config-engine: Select `plan_binding` di grup Plan (ekstensi JSON).
