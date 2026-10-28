# SPEC: plan

| Field | Nilai |
|-------|-------|
| Status | Implementasi (form ringkas + approval berjenjang) |
| Plan | `docs/plans/06-plan.md`; `docs/superpowers/plans/2026-09-08-plan-rup-paket-form.md` |
| Requirement | FSD-2.1, PRD §5.2; Tech Spec §4 / §6.1 (`plan`, `plan_item`) / §7 |

## Tujuan Modul

Modul ini adalah **abstraksi plan anggaran** per tenant: RUP, RKAT, atau RKAP. Satu baris UI = **satu paket** (`plan_item`) dengan form dua kolom bergaya desain RUP dengan 11 isian pada lima bagian: Informasi Paket (tahun, unit pengusul, nama, penanggung jawab), Klasifikasi Pengadaan (jenis, metode, sumber anggaran), Anggaran (pagu), Jadwal Pengadaan (target mulai, target kontrak), Uraian Kebutuhan (uraian singkat). Panel kanan menampilkan ringkasan paket + kelengkapan informasi (maks. 90%; 10% dicadangkan untuk dokumen pendukung yang belum tersedia). Header `plan` dibuat otomatis per tenant+tahun+tipe (tersembunyi). Bila `plan_type=none`, mutasi ditolak dan UI menampilkan pesan nonaktif.

Saldo item diinisialisasi = pagu saat insert. **Konsumsi saldo** dilakukan handler `request` / `paket` lewat query ke `plan_item`. Paket **boleh** diajukan ke approval berjenjang (`plan_submit` → `startApproval` tipe `plan`); keputusan di modul `plan-approval` — **approval tidak wajib**. Picklist request/paket menerima paket berstatus **`draft` atau `disetujui`**. Status **Final** dikunci; writer dari pengadaan belum ada.

## Flow

### Onboarding flag

1. Admin Sistem mengatur `plan_type` di `config-engine` (`none` \| `rup` \| `rkat` \| `rkap`).
2. Opsional: `plan_binding` = `strict` \| `loose` \| `multiple` (default `loose`).
3. Handler `plan` memanggil `loadFlags(knex, tenantId)` — **bukan** `module('config-engine', …)`.

### CRUD paket

1. Unit Pemohon membuka modul → halaman daftar bergaya desain RUP: breadcrumb, judul (dari `fw_modules.name`/`description`), 4 kartu ringkasan (total paket, total pagu, disetujui, draft & revisi), filter **tahun / unit / jenis / status** + pencarian + Export CSV, tabel (paket, unit, jenis & metode, jadwal, pagu & saldo, status, aksi; urut per kolom), paginasi (`plan_list`); **Detail** dibuka dari baris (tampilan list ⇄ detail bergaya `dev-ref-customer`).
2. Tambah / Ubah membuka **tab penuh modul `plan-edit`** (rule 26): **Simpan Draft** = simpan (wajib minimal tahun, nama, pagu ≥ 0) dan tetap di form; **Simpan & Lanjutkan** = semua 11 isian wajib, simpan, tutup tab, lalu daftar RUP membuka halaman detail (tempat Kirim approval) lewat event `fw:plan-saved`. Aturan kelengkapan/validasi ada di `apps/mod/plan-edit/form-rules.ts`. Insert: header tahun di-find-or-create (`plan_status=aktif`); item status `draft`. Wajib: tahun, nama paket, pagu ≥ 0. Unit pengusul dipilih dari daftar Direktorat / Kantor Cabang (disimpan sebagai nama unit). Field lama (lokasi, latar belakang, tujuan, ruang lingkup, volume, satuan, kode anggaran, jenis kontrak, jadwal pelaksanaan, unit kerja) tidak lagi tampil di UI tetapi tetap diterima API.
3. Ubah (`plan_update`) hanya pada `draft` dan `dikembalikan`. Paket `disetujui` hanya dapat **dilihat** (detail); pagu tidak boleh diubah jika saldo sudah beda dari pagu (terikat request).
4. **Kirim approval** (`plan_submit`): `draft` / `dikembalikan` → `menunggu_approval`; wajib unit pengusul, `jenis_pengadaan_id`, `metode_id`, pagu > 0. `startApproval(tipeDokumen:'plan', nilai: pagu)`; alur tidak ditemukan → pesan pengguna.
5. Hapus (`plan_delete`) pada `draft`, `dikembalikan`, `ditolak`.
6. Detail (`plan_get`) tampil bergaya desain RUP: breadcrumb, hero (kode paket, unit • tahun, status, kartu Pagu/Terpakai/Saldo/Utilisasi), Informasi Paket, Jadwal Pengadaan (relatif hari + durasi), Dokumen Pendukung (keadaan kosong; fitur unggah menyusul), Riwayat Persetujuan dan Aktivitas Terakhir (`aktivitas` dari `audit_log`). Menu **Proses Lanjutan**: Kirim Approval/Ajukan ulang (draft/revisi), **Buat Purchase Request** (`draft` atau `disetujui`; membuka `request-edit` dengan paket RUP terpilih), Hapus. Detail juga menyertakan timeline persetujuan (`approval`); paket `menunggu_approval` disinkronkan dengan instance approval terminal (lazy, `syncPlanItemApproval`).

### Status / state

`draft` → (opsional) `menunggu_approval` → `disetujui` \| `ditolak` \| `dikembalikan`; `final` (writer dari pengadaan belum ada). Dari **`draft`** sudah boleh buat PR/paket tanpa menunggu Disetujui. `dikembalikan` dapat diubah dan diajukan ulang; `ditolak` final (hanya hapus); `disetujui` hanya dapat dilihat.

| Status | Edit | Ajukan | Hapus | Request/paket picklist |
|--------|------|--------|-------|------------------------|
| Draft | ya | ya | ya | **ya** |
| Menunggu approval | tidak | – | tidak | tidak |
| Dikembalikan | ya | ya (ulang) | ya | tidak |
| Ditolak | tidak | tidak | ya | tidak |
| Disetujui | tidak (hanya lihat) | – | tidak | **ya** |
| Final | tidak | – | tidak | tidak |

### Impor

`plan_import` → stub Fase 2.

### Gate `plan_type=none`

- `data_list` / `plan_list` / `plan_get` / picklist **boleh**.
- Mutasi → 422: *plan dinonaktifkan (plan_type=none)*.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `unit-pemohon` | Buat/ubah/ajukan/hapus paket; picklist jenis/metode |
| `approver` | Baca daftar/detail; picklist jenis/metode |

Tidak assign `admin-master-data`.

## Requirement yang Dicakup

- FSD-2.1 — Plan abstraction RUP / RKAT / RKAP / none; form paket (nama, jenis, pagu, jadwal); mode `plan_binding`
- PRD §5.2 — Peplanan
- Tech Spec §6.1 — tabel `plan`, `plan_item`
- Tech Spec §7 — `unit-pemohon` buat

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `plan` | Header otomatis per instansi+tahun+tipe+unit pengusul | `instansi_id`; daftar/get: `organisasi_kode` = kode actor **atau** `LIKE kode.%` (unit atas melihat turunan); snapshot `organisasi_id` / `organisasi_nama`; `user_jabatan_id`, `jabatan_id`, … |
| `plan_item` | Paket RUP + pagu/saldo + form A–E | `instansi_id`; FK `plan_id` |

Kolom kunci:

- `plan`: `plan_id`, `instansi_id`, `plan_tipe`, `plan_tahun`, `organisasi_id`, `organisasi_kode`, `organisasi_nama` (snapshot dari Unit Pengusul), `plan_status` (header selalu `aktif` pada insert baru), audit.
- `plan_item`: `plan_item_nama`, `plan_item_pagu`, `plan_item_saldo`, `plan_item_status` (`draft`\|`dikirim` — label UI Draft/Dikirim; skrip `441`), `plan_item_unit`, `jenis_pengadaan_id`, `metode_id`, uraian/latar/tujuan/lingkup, volume/satuan, sumber/kode anggaran, jenis kontrak, empat tanggal, PIC/unit kerja/catatan, `plan_item_kategori` (tetap di DB, tidak di form).

DDL: `docs/database/script/085_alter_plan_item_rup_fields.sql`; status approval: `121_alter_plan_item_status_approval.sql`; kode paket `plan_item_kode` (format `RUP-{tahun}-{urut 4 digit}`, per tenant+tahun, diisi otomatis saat insert dengan kunci advisory): `130_alter_plan_item_kode.sql`.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `tenant_config` | `config-engine` | `plan_type`; `plan_binding` |
| `md_jenis_pengadaan` / `md_metode` | master-data-* | Picklist + label list |
| `organisasi` | `master-organisasi` | Picklist Unit Pengusul (jalur hierarki actor → akar, pola request-edit) |
| `approval_instance` / `approval_tugas` | `_shared` (engine) | Sinkron status + timeline |
| `fw_users` | framework | FK audit + nama approver |
| `audit_log` | `_shared` | Jejak mutasi; dibaca untuk Aktivitas Terakhir |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flags | `loadFlags` |
| `request` | baca item siap pakai; tulis saldo | Knex; picklist `plan_item_status IN (draft, dikirim)` |
| `plan-approval` | keputusan approver | Modul terpisah; sama-sama memakai `_shared/eprocPlanApproval.ts` |
| `paket` | tulis saldo; **Final nanti** | Knex ke `plan_item` (bukan `module('plan')`) |
| `prakondisi` | terpisah | Bukan modul ini |
| `plan-rkap` | terpisah | Cermin pos anggaran CAPEX/OPEX dari sistem penganggaran. Bukan `plan_item`. |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada. Request baca `plan_item` dari handler sendiri.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Meta `plan_type` / `plan_binding` | `developer`, `unit-pemohon`, `approver` | 0 |
| `plan_list` | `plan` | `list` | Daftar paket (filter tahun/unit/jenis/status/kata kunci; urut `sort_field`+`sort_order`; `summary`: `status_counts`, `total_pagu`, `tahun_options`) | `developer`, `unit-pemohon`, `approver` | 0 |
| `plan_get` | `plan` | `get` | Detail satu paket (`plan_item_id`) + timeline approval | `developer`, `unit-pemohon`, `approver` | 0 |
| `plan_insert` | `plan` | `insert` | Buat paket draf | `developer`, `unit-pemohon` | 1 |
| `plan_update` | `plan` | `update` | Ubah paket (bukan final) | `developer`, `unit-pemohon` | 1 |
| `plan_submit` | `plan` | `submit` | Kirim approval (draft/dikembalikan → menunggu_approval) | `developer`, `unit-pemohon` | 1 |
| `plan_delete` | `plan` | `delete` | Hapus paket (draft/dikembalikan/ditolak) | `developer`, `unit-pemohon` | 1 |
| `plan_jenis_picklist` | `plan` | `jenis_picklist` | Picklist jenis pengadaan | `developer`, `unit-pemohon`, `approver` | 0 |
| `plan_metode_picklist` | `plan` | `metode_picklist` | Picklist metode | `developer`, `unit-pemohon`, `approver` | 0 |
| `plan_unit_picklist` | `plan` | `unit_picklist` | Picklist unit pengusul: unit aktif level Direktorat / Kantor Cabang (`organisasi.level_sort = 1`) | `developer`, `unit-pemohon`, `approver` | 0 |
| `plan_item_*` | `plan_item` | * | Kompatibilitas API — UI tidak memakai | sama seperti 037 | * |
| `plan_import` | `plan` | `import` | Stub impor E-RKAP | `developer`, `unit-pemohon` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Insert / update / submit / delete | `fw_log_activity` (`log=1`) | Audit |

## Dependensi Helper `_shared`

- `eprocFlags.ts` — `loadFlags`
- `eprocTenant.ts` — `resolveTenantId`
- `eprocMdHelpers.ts` — `MD_TABLE`
- `eprocAudit.ts` — `writeAudit`
- `fwUserFacingErrors.ts` — `errValidate`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`
- `eprocPlanApproval.ts` — `submitPlanItemForApproval`, `syncPlanItemApproval`, `loadPlanApprovalTimeline`, `loadPlanAktivitas`, `describeAktivitas`; re-export `PLAN_ITEM_STATUSES_SIAP` / `isPlanItemSiap`
- `eprocDetailRules.ts` — `relativeDays`, `durationDays`, `utilisasiPersen`, `initialsOf`
- UI: pola `dev-ref-customer` (`drc-shell`, `DataTable`), form paket di modul `plan-edit` (tab penuh)

Helper lokal: `apps/mod/plan/helpers.ts` (status paket, gate pagu, kirim lengkap).

## Bukan Tanggung Jawab Modul Ini

- Menandai Final dari pengadaan — handler `paket` nanti
- Konfigurasi alur persetujuan — `master-alur-sistem` (flag `plan`); keputusan approver — `plan-approval`
- Mengonsumsi saldo saat request/paket (kecuali menolak ubah pagu bila saldo beda)
- Izin prinsip — `prakondisi`
- Cermin rencana anggaran dari sistem penganggaran — modul `plan-rkap`
- Impor file ke paket RUP — stub `plan_import`
- Master unit / FK PIC ke `fw_users`
