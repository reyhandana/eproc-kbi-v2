# SPEC: request

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 08 Task 2 — Handler + UI) |
| Plan | `docs/plans/08-request.md` |
| Requirement | FSD-3.1–3.3, PRD §5.3; Tech Spec §4 / §6.1 (`request*`) / §7 |

## Tujuan Modul

Modul ini adalah **permintaan/request pengadaan** (procurement requisition): Unit Pemohon mengisi form mandiri, melampirkan dokumen, lalu submit ke approval. Setelah **disetujui**, baris request menjadi sumber **satu paket** yang dibentuk di `paket` (Plan 09) lewat baca tabel domain — bukan panggilan handler antar-modul. Tim pengadaan dan undangan penyedia **bukan** bagian form request unit.

MVP mengasumsikan `request_form=standalone_form`. Bentuk `embedded_in_letter` (surat/nota dinas) = Fase 2 — mutasi ditolak `422` pesan *"Bentuk surat tertanam belum aktif"*.

## Flow

### Konteks kerja — `user_jabatan_id` + scope `jabatan_id`

1. Konteks create/simpan = penempatan jabatan aktif (`user_jabatan`, `active = 1`): payload `user_jabatan_id` → resolve `organisasi_id`, `jabatan_id`, snapshot nama.
2. **Stempel kolom `request` (simpan):**
   | Kolom | Sumber |
   |-------|--------|
   | `instansi_id` | Instansi dari jabatan login (kolom ke-2 setelah `request_id`) |
   | `user_jabatan_id` / `user_id` / `jabatan_id` / `jabatan_nama` / `organisasi_id` / `organisasi_nama` | Jabatan & unit **login** aktif |
   | `pengusul_organisasi_id` / `pengusul_organisasi_nama` | Picklist **Unit Pemohon** (jalur hierarki) |
3. **Visibilitas list/get/mutasi** memakai **`request.jabatan_id`** (jabatan login pengusul). Dua orang dengan `jabatan_id` sama melihat PR yang sama. Fallback: `organisasi_id` bila kolom jabatan belum ada.
4. User dengan **satu** penempatan aktif: dipilih otomatis. **Lebih dari satu**: Select jabatan aktif di daftar; Unit Pemohon di form = organisasi hierarki.
5. Action `user_jabatan_list`: `flag=placements` (konteks kerja) atau `flag=hierarchy` (Unit Pemohon = organisasi saja) — rule **`33`**.
6. Master data / `tenant_config` / audit: `config_tenant_id` dari penempatan login. Nomor PR per `organisasi_id` (unit **login**)+tahun.

### Onboarding flag

1. Admin Sistem mengatur `request_form`, `plan_type`, dan ekstensi `plan_binding` / `request_hps_tim_otomatis` di `config-engine`.
2. Handler request memanggil `loadFlags(knex, configTenantId)` dari konteks jabatan (+ baca JSON ekstensi) — **bukan** `module('config-engine', …)`.
3. Bila `request_form != standalone_form` (MVP): mutasi ditolak dengan pesan jelas.

### CRUD request (draft)

1. Unit Pemohon membuka modul → `data_list` / `request_list`. UI daftar memakai `EprocDomainCard` + `AppTable` (pola chrome `master-metode`).
2. **Buat / ubah** dibuka di modul `request-edit` (wizard panel/tab) lewat `useRequestEdit` — bukan form inline.
3. **Detail** dibuka di modul `request-view` (tab profil) lewat `useRequestView`.
4. Setelah wizard menyimpan/mengajukan, daftar mendengar event `fw:request-saved`.
5. Handler list tetap dapat memproses mutasi lama (`request_insert` dst.) untuk kompatibilitas API; Vue daftar tidak memanggilnya.

### Heuristik metode penunjukan (justifikasi wajib)

Justifikasi (`request_detail.request_justifikasi`) **wajib** saat submit bila metode terpilih memenuhi:

1. `metode.metode_kode ILIKE '%penunjukan%'`

Tanpa justifikasi → `ERR_VALIDATE_422` pesan user-facing.

`request.metode_id` **boleh kosong** pada draft dan submit. Metode dikunci Tim Pengadaan saat `paket_insert` (payload `metode_id` atau salinan dari request).

### Multi ruang lingkup + rincian HPS

- Satu request 1—N `request_lingkup`; tiap lingkup 1—N `request_lingkup_item` (barang/jasa, qty, satuan, harga satuan).
- **Pengecualian Lumpsum** (`request_detail.request_jenis_kontrak`): tepat **1** lingkup dan **1** baris. Ganti ke Lumpsum di wizard menghapus rincian lama (konfirmasi) lalu form inline 1+1.
- `request.request_hps` **dihitung server** = `SUM(request_lingkup_item_subtotal)`. Payload `request_hps` diabaikan.
- Submit: ≥1 lingkup; setiap lingkup punya nama + ≥1 item lengkap; total HPS > 0; Lumpsum = 1 lingkup / 1 baris.

### Aturan ikatan pagu (`plan_binding` + `plan_type`)

Dibaca dari `tenant_config` (flag `plan_type` + ekstensi `plan_binding`, default `loose`). Validasi di `request_submit`.

| `plan_type` | Perilaku |
|-------------|----------|
| `none` | Tidak validasi ikatan / tidak reserve saldo. |
| `rup` / `rkat` / `rkap` | Terapkan `plan_binding` di bawah. |

| `plan_binding` | Aturan |
|----------------|--------|
| `strict` | Wajib `plan_item_id`. `request_hps` ≤ `plan_item_saldo`. Reserve pada submit. |
| `loose` (default) | Item indikatif. HPS boleh > saldo → warning di result, **tanpa** blokir; reserve hanya bila item ada dan HPS ≤ saldo. |
| `multiple` | **MVP:** perlakukan seperti **strict terhadap satu** `plan_item_id`. Payload multi-ID (>1) → 422 *"Ikatan multi-item belum didukung penuh"*. Junction multi-item = follow-up. |

### Saldo plan — reserve / release / commit

Pilihan implementasi (Task 2):

1. **Reserve on submit** — kurangi `plan_item_saldo` sebesar HPS; set `request_saldo_reserved=true`.
2. **Release on reject / dikembalikan** — kembalikan HPS ke saldo bila flag reserved; clear flag.
3. **Commit on approve (`disetujui`)** — saldo tetap terpotong; clear flag tanpa menambah saldo.

Tidak memotong saldo bila approval bisa ditolak tanpa pernah reserve (mis. loose + HPS > saldo). Kolom `request_saldo_reserved` menjaga idempotensi release.

### Nomor & hapus

- Nomor kosong saat insert → `PR-{tahun}-{urut 4 digit}` (tahun dari tanggal pengajuan; urut = angka akhir tertinggi + 1 per **organisasi** + tahun, `pg_advisory_xact_lock`). Isi manual tetap diterima.
- `request_delete`: hanya `draft`/`dikembalikan`/`ditolak`; saldo dilepas bila `request_saldo_reserved`; hapus anak lalu header dalam satu transaksi.

### Submit & approval

1. `request_submit`: validasi field wajib + pagu + justifikasi; kunci edit; status `pending`; `startApproval(tipeDokumen: 'request', nilai: HPS, user_jabatan_id)` → Workflow Management Engine (`PURCHASE_REQUEST_APPROVAL`, context `amount` / `origin_unit_id` = Unit Pemohon `pengusul_organisasi_id` bila ada). Tenant kolom `workflow_*` diisi dari organisasi/instansi penempatan jabatan — payload tidak memakai `tenant_id`. Definisi langkah dikelola modul `workflow` (bukan `md_alur`). Resolver hierarki memakai jalur `organisasi_kode` (rule **33**).
2. Sync terminal pada `request_list` / `request_get`: baca instance WME → `disetujui` \| `ditolak` \| `dikembalikan` (+ release/commit saldo).
3. **Satu request `disetujui` = satu paket** — pembentukan paket di Plan 09.

### Status / state

`draft` → `pending` (via submit; `dikirim` tersedia di CHECK untuk alur antara) → `disetujui` \| `ditolak` \| `dikembalikan`

- Tidak edit setelah submit kecuali `dikembalikan`.
- Tidak double-approval pada level yang sudah selesai (aturan engine).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `unit-pemohon` | CRUD draft, dokumen, submit, picklist |
| `approver` | Baca daftar/detail/picklist; keputusan lewat approval engine |
| `tim-pengadaan` | Baca (pantau request approved sebelum/saat bentuk paket) |

## Requirement yang Dicakup

- FSD-3.1 — Bentuk permintaan (`standalone_form` MVP; embedded = Fase 2)
- FSD-3.2 — Pengisian request, penunjukan, submit → N:M request↔paket + plan-only
- FSD-3.3 — Monitoring & notifikasi status
- FSD-2.1 — Mode ikatan `plan_binding` saat `plan_type != none`
- PRD §5.3 — Procurement requisition
- Tech Spec §6.1 / §7 — tabel `request*` + matriks grup

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `request` | Header + status + HPS (dihitung dari rincian) + identitas pengajuan + FK + `request_saldo_reserved` | `instansi_id` (bukan `tenant_id` / `unit_id`) |
| `request_detail` | Justifikasi / penunjukan / pelaksanaan / kontrak / TKDN / PIC teknis | `tenant_id`; PK = `request_id` |
| `request_lingkup` | Ruang lingkup (nama, uraian, urutan) | `tenant_id` |
| `request_lingkup_item` | Rincian kebutuhan / HPS per lingkup | `tenant_id` |
| `request_dokumen` | Lampiran | `tenant_id` |
| `request_tim` | Tabel tetap ada; **tidak** diisi dari UI request unit | `tenant_id`; UNIQUE `(request_id, user_id)` |
| `request_vendor` | Calon vendor usulan unit (preferensi opsional; terdaftar atau baru) | `tenant_id`; partial UNIQUE `(request_id, vendor_id)` bila terdaftar |

### Dibaca / ditulis saldo (milik modul lain / fw)

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `metode` / `md_jenis_pengadaan` | `master-data` | Picklist + heuristik penunjukan |
| `plan_item` / `plan` | `plan` | Ikatan pagu; **update saldo** reserve/release |
| `vendor` | `vendor` | Action picklist lama (UI request tidak memakai) |
| `tenant_config` | `config-engine` | Flags + ekstensi |
| `approval_*` | approval shared | `startApproval`; sync status |
| `fw_users` | framework | FK audit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flags | `loadFlags` + JSON ekstensi |
| `plan` | baca/tulis saldo | Knex ke `plan_item` |
| `vendor` | baca | Knex ke `vendor` hanya jika action picklist/undangan lama dipanggil |
| `master-data` | baca | Knex ke `metode` |
| `paket` | dibaca | Plan 09: baca request `disetujui` |
| `request-edit` | buka wizard | composable `useRequestEdit` (bukan `module('request-edit')` dari Vue daftar untuk data) |
| `request-view` | buka profil | composable `useRequestView` |
| `request-approval` | keputusan approver (inbox) | Modul terpisah; Knex + `_shared/eprocRequestApproval.ts` (bukan `module('request-approval')`). `request_submit` membuat instance tipe `request` (`request_status` `pending`); approver memutuskan di inbox itu |
| Approval engine | mulai | `_shared/eprocApproval` (`startApproval`); putusan UI di `request-approval` (`decideApproval`) |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tetangga baca `request` langsung dari handler mereka (mis. `paket`). |

Picklist **internal** (bukan proxy antar-modul Vue): `request_metode_picklist`, `request_plan_item_picklist`, `request_jenis_pengadaan_picklist`, `request_vendor_picklist` (calon vendor terdaftar di Preferensi Pengadaan).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + meta flag | read groups | 0 |
| `request_list` | `request` | `list` | Daftar request (+ sync approval) | read groups | 0 |
| `request_get` | `request` | `get` | Detail + anak (+ sync approval) | read groups | 0 |
| `request_insert` | `request` | `insert` | Buat draft | `developer`, `unit-pemohon` | 1 |
| `request_update` | `request` | `update` | Ubah draft / dikembalikan | `developer`, `unit-pemohon` | 1 |
| `request_submit` | `request` | `submit` | Submit + reserve + approval | `developer`, `unit-pemohon` | 1 |
| `request_delete` | `request` | `delete` | Hapus request draft / dikembalikan / ditolak (lepas saldo) | `developer`, `unit-pemohon` | 1 |
| `request_tim_sync` | `request_tim` | `sync` | Kompatibilitas API — UI tidak memakai | `developer`, `unit-pemohon` | 1 |
| `request_vendor_add` | `request_vendor` | `add` | Kompatibilitas API — UI tidak memakai | `developer`, `unit-pemohon` | 1 |
| `request_vendor_remove` | `request_vendor` | `remove` | Kompatibilitas API — UI tidak memakai | `developer`, `unit-pemohon` | 1 |
| `request_dokumen_list` | `request_dokumen` | `list` | Daftar lampiran | read + unit-pemohon | 0 |
| `request_dokumen_insert` | `request_dokumen` | `insert` | Tambah lampiran | `developer`, `unit-pemohon` | 1 |
| `request_dokumen_delete` | `request_dokumen` | `delete` | Hapus lampiran | `developer`, `unit-pemohon` | 1 |
| `request_metode_picklist` | `request` | `metode_picklist` | Picklist metode | read + unit-pemohon | 0 |
| `request_vendor_picklist` | `request` | `vendor_picklist` | Kompatibilitas API — UI tidak memakai | read + unit-pemohon | 0 |
| `request_plan_item_picklist` | `request` | `plan_item_picklist` | Picklist RUP status Dikirim (+ field autofill) | read + unit-pemohon | 0 |
| `request_jenis_pengadaan_picklist` | `request` | `jenis_pengadaan_picklist` | Picklist jenis pengadaan | read + unit-pemohon | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Insert / update / submit / dokumen mutate | `fw_log_activity` (`log=1`) | Audit |
| Tugas approval request | approval engine / `fw-notifikasi` | Approver matrix |
| Status terminal | sync pada get/list (+ notifikasi fase UI) | Pemohon |
| Simpan/ajukan di wizard | `fw:request-saved` (window) | Daftar memuat ulang |

## Dependensi Helper `_shared`

- `EprocDomainCard.vue` — chrome Card daftar
- `eprocRequestService.ts` — query/mutasi domain (dipakai juga `request-edit` / `request-view`)
- `eprocRequestHelpers.ts` — gate request_form, penunjukan, pagu, reserve/release
- `eprocFlags.ts` — `loadFlags`, `extractExtensions`
- `eprocTenant.ts` — `resolveTenantId`
- `eprocApproval.ts` — `startApproval`
- `eprocApprovalView.ts` — timeline persetujuan + aktivitas untuk detail
- `eprocAudit.ts` — `writeAudit`
- `fwUserFacingErrors.ts` — `errValidate`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`

Tes lokal tetap mengimpor `request/helpers.ts` (re-export `_shared`).

## Bukan Tanggung Jawab Modul Ini

- UI form wizard — `request-edit`
- UI profil detail — `request-view`
- Membentuk / menjalankan paket & tahap tender — `paket` (Plan 09+)
- Surat tertanam (`embedded_in_letter`) — Fase 2
- DDL/tabel `prinsip` / `anggaran` — Plan 07
- UI antrian approve generik — approval engine
- Action `request_approve` di modul ini
- Ikatan multi-item penuh (`plan_binding=multiple` junction) — follow-up
- Menyusun tim pengadaan / undang penyedia — bukan form unit; lanjut di `paket` / tahap berikutnya
