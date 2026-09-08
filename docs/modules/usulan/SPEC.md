# SPEC: usulan

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 08 Task 2 — Handler + UI) |
| Plan | `docs/plans/08-usulan.md` |
| Requirement | FSD-3.1–3.3, PRD §5.3; Tech Spec §4 / §6.1 (`usulan*`) / §7 |

## Tujuan Modul

Modul ini adalah **permintaan/usulan pengadaan** (procurement requisition): Unit Pemohon mengisi form mandiri, melampirkan dokumen, lalu submit ke approval. Setelah **disetujui**, baris usulan menjadi sumber **satu paket** yang dibentuk di `paket` (Plan 09) lewat baca tabel domain — bukan panggilan handler antar-modul. Tim pengadaan dan undangan penyedia **bukan** bagian form usulan unit.

MVP mengasumsikan `request_form=standalone_form`. Bentuk `embedded_in_letter` (surat/nota dinas) = Fase 2 — mutasi ditolak `422` pesan *"Bentuk surat tertanam belum aktif"*.

## Flow

### Onboarding flag

1. Admin Sistem mengatur `request_form`, `plan_type`, dan ekstensi `plan_binding` / `usulan_hps_tim_otomatis` di `config-engine`.
2. Handler usulan memanggil `loadFlags(knex, tenantId)` (+ baca JSON ekstensi) — **bukan** `module('config-engine', …)`.
3. Bila `request_form != standalone_form` (MVP): mutasi ditolak dengan pesan jelas.

### CRUD usulan (draft)

1. Unit Pemohon membuka modul → `data_list` / `usulan_list`. UI daftar memakai `EprocDomainCard` + `AppTable` (pola chrome `master-data-metode`).
2. **Buat / ubah** dibuka di modul `usulan-edit` (wizard panel/tab) lewat `useUsulanEdit` — bukan form inline.
3. **Detail** dibuka di modul `usulan-view` (tab profil) lewat `useUsulanView`.
4. Setelah wizard menyimpan/mengajukan, daftar mendengar event `fw:usulan-saved`.
5. Handler list tetap dapat memproses mutasi lama (`usulan_insert` dst.) untuk kompatibilitas API; Vue daftar tidak memanggilnya.

### Heuristik metode penunjukan (justifikasi wajib)

Justifikasi (`usulan_detail.usulan_justifikasi`) **wajib** saat submit bila metode terpilih memenuhi:

1. `metode.metode_kode ILIKE '%penunjukan%'`

Tanpa justifikasi → `ERR_VALIDATE_422` pesan user-facing.

`usulan.metode_id` **boleh kosong** pada draft dan submit. Metode dikunci Tim Pengadaan saat `paket_insert` (payload `metode_id` atau salinan dari usulan).

### Multi ruang lingkup + rincian HPS

- Satu usulan 1—N `usulan_lingkup`; tiap lingkup 1—N `usulan_lingkup_item` (barang/jasa, qty, satuan, harga satuan).
- **Pengecualian Lumpsum** (`usulan_detail.usulan_jenis_kontrak`): tepat **1** lingkup dan **1** baris. Ganti ke Lumpsum di wizard menghapus rincian lama (konfirmasi) lalu form inline 1+1.
- `usulan.usulan_hps` **dihitung server** = `SUM(usulan_lingkup_item_subtotal)`. Payload `usulan_hps` diabaikan.
- Submit: ≥1 lingkup; setiap lingkup punya nama + ≥1 item lengkap; total HPS > 0; Lumpsum = 1 lingkup / 1 baris.

### Aturan ikatan pagu (`plan_binding` + `plan_type`)

Dibaca dari `tenant_config` (flag `plan_type` + ekstensi `plan_binding`, default `loose`). Validasi di `usulan_submit`.

| `plan_type` | Perilaku |
|-------------|----------|
| `none` | Tidak validasi ikatan / tidak reserve saldo. |
| `rup` / `rkat` / `rkap` | Terapkan `plan_binding` di bawah. |

| `plan_binding` | Aturan |
|----------------|--------|
| `strict` | Wajib `rencana_item_id`. `usulan_hps` ≤ `rencana_item_saldo`. Reserve pada submit. |
| `loose` (default) | Item indikatif. HPS boleh > saldo → warning di result, **tanpa** blokir; reserve hanya bila item ada dan HPS ≤ saldo. |
| `multiple` | **MVP:** perlakukan seperti **strict terhadap satu** `rencana_item_id`. Payload multi-ID (>1) → 422 *"Ikatan multi-item belum didukung penuh"*. Junction multi-item = follow-up. |

### Saldo rencana — reserve / release / commit

Pilihan implementasi (Task 2):

1. **Reserve on submit** — kurangi `rencana_item_saldo` sebesar HPS; set `usulan_saldo_reserved=true`.
2. **Release on reject / dikembalikan** — kembalikan HPS ke saldo bila flag reserved; clear flag.
3. **Commit on approve (`disetujui`)** — saldo tetap terpotong; clear flag tanpa menambah saldo.

Tidak memotong saldo bila approval bisa ditolak tanpa pernah reserve (mis. loose + HPS > saldo). Kolom `usulan_saldo_reserved` menjaga idempotensi release.

### Submit & approval

1. `usulan_submit`: validasi field wajib + pagu + justifikasi; kunci edit; status `pending`; `startApproval(tipeDokumen: 'usulan')`.
2. Sync terminal pada `usulan_list` / `usulan_get`: baca `approval_instance` → `disetujui` \| `ditolak` \| `dikembalikan` (+ release/commit saldo).
3. **Satu usulan `disetujui` = satu paket** — pembentukan paket di Plan 09.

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
| `keu` | Baca |
| `kepatuhan` | Baca |
| `tim-pengadaan` | Baca (pantau usulan approved sebelum/saat bentuk paket) |

## Requirement yang Dicakup

- FSD-3.1 — Bentuk permintaan (`standalone_form` MVP; embedded = Fase 2)
- FSD-3.2 — Pengisian usulan, penunjukan, submit → 1 usulan = 1 paket
- FSD-3.3 — Monitoring & notifikasi status
- FSD-2.1 — Mode ikatan `plan_binding` saat `plan_type != none`
- PRD §5.3 — Procurement requisition
- Tech Spec §6.1 / §7 — tabel `usulan*` + matriks grup

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `usulan` | Header + status + HPS (dihitung dari rincian) + identitas pengajuan + FK + `usulan_saldo_reserved` | `tenant_id` |
| `usulan_detail` | Justifikasi / penunjukan / pelaksanaan / kontrak / TKDN / PIC teknis | `tenant_id`; PK = `usulan_id` |
| `usulan_lingkup` | Ruang lingkup (nama, uraian, urutan) | `tenant_id` |
| `usulan_lingkup_item` | Rincian kebutuhan / HPS per lingkup | `tenant_id` |
| `usulan_dokumen` | Lampiran | `tenant_id` |
| `usulan_tim` | Tabel tetap ada; **tidak** diisi dari UI usulan unit | `tenant_id`; UNIQUE `(usulan_id, user_id)` |
| `usulan_vendor` | Tabel tetap ada; **tidak** diisi dari UI usulan unit | `tenant_id`; UNIQUE `(usulan_id, vendor_id)` |

### Dibaca / ditulis saldo (milik modul lain / fw)

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `metode` / `md_jenis_pengadaan` | `master-data` | Picklist + heuristik penunjukan |
| `rencana_item` / `rencana` | `rencana` | Ikatan pagu; **update saldo** reserve/release |
| `vendor` | `vendor` | Action picklist lama (UI usulan tidak memakai) |
| `tenant_config` | `config-engine` | Flags + ekstensi |
| `approval_*` | approval shared | `startApproval`; sync status |
| `fw_users` | framework | FK audit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flags | `loadFlags` + JSON ekstensi |
| `rencana` | baca/tulis saldo | Knex ke `rencana_item` |
| `vendor` | baca | Knex ke `vendor` hanya jika action picklist/undangan lama dipanggil |
| `master-data` | baca | Knex ke `metode` |
| `paket` | dibaca | Plan 09: baca usulan `disetujui` |
| `usulan-edit` | buka wizard | composable `useUsulanEdit` (bukan `module('usulan-edit')` dari Vue daftar untuk data) |
| `usulan-view` | buka profil | composable `useUsulanView` |
| Approval engine | mulai / putuskan | `_shared/eprocApproval` |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tetangga baca `usulan` langsung dari handler mereka (mis. `paket`). |

Picklist **internal** (bukan proxy antar-modul Vue): `usulan_metode_picklist`, `usulan_rencana_item_picklist`, `usulan_jenis_pengadaan_picklist`. `usulan_vendor_picklist` tetap di handler (kompatibilitas API) tetapi **tidak** dipakai UI.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + meta flag | read groups | 0 |
| `usulan_list` | `usulan` | `list` | Daftar usulan (+ sync approval) | read groups | 0 |
| `usulan_get` | `usulan` | `get` | Detail + anak (+ sync approval) | read groups | 0 |
| `usulan_insert` | `usulan` | `insert` | Buat draft | `developer`, `unit-pemohon` | 1 |
| `usulan_update` | `usulan` | `update` | Ubah draft / dikembalikan | `developer`, `unit-pemohon` | 1 |
| `usulan_submit` | `usulan` | `submit` | Submit + reserve + approval | `developer`, `unit-pemohon` | 1 |
| `usulan_tim_sync` | `usulan_tim` | `sync` | Kompatibilitas API — UI tidak memakai | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_add` | `usulan_vendor` | `add` | Kompatibilitas API — UI tidak memakai | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_remove` | `usulan_vendor` | `remove` | Kompatibilitas API — UI tidak memakai | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_list` | `usulan_dokumen` | `list` | Daftar lampiran | read + unit-pemohon | 0 |
| `usulan_dokumen_insert` | `usulan_dokumen` | `insert` | Tambah lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_delete` | `usulan_dokumen` | `delete` | Hapus lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_metode_picklist` | `usulan` | `metode_picklist` | Picklist metode | read + unit-pemohon | 0 |
| `usulan_vendor_picklist` | `usulan` | `vendor_picklist` | Kompatibilitas API — UI tidak memakai | read + unit-pemohon | 0 |
| `usulan_rencana_item_picklist` | `usulan` | `rencana_item_picklist` | Picklist RUP status Dikirim (+ field autofill) | read + unit-pemohon | 0 |
| `usulan_jenis_pengadaan_picklist` | `usulan` | `jenis_pengadaan_picklist` | Picklist jenis pengadaan | read + unit-pemohon | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Insert / update / submit / dokumen mutate | `fw_log_activity` (`log=1`) | Audit |
| Tugas approval usulan | approval engine / `fw-notifikasi` | Approver matrix |
| Status terminal | sync pada get/list (+ notifikasi fase UI) | Pemohon |
| Simpan/ajukan di wizard | `fw:usulan-saved` (window) | Daftar memuat ulang |

## Dependensi Helper `_shared`

- `EprocDomainCard.vue` — chrome Card daftar
- `eprocUsulanService.ts` — query/mutasi domain (dipakai juga `usulan-edit` / `usulan-view`)
- `eprocUsulanHelpers.ts` — gate request_form, penunjukan, pagu, reserve/release
- `eprocFlags.ts` — `loadFlags`, `extractExtensions`
- `eprocTenant.ts` — `resolveTenantId`
- `eprocApproval.ts` — `startApproval`
- `eprocAudit.ts` — `writeAudit`
- `fwUserFacingErrors.ts` — `errValidate`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`

Tes lokal tetap mengimpor `usulan/helpers.ts` (re-export `_shared`).

## Bukan Tanggung Jawab Modul Ini

- UI form wizard — `usulan-edit`
- UI profil detail — `usulan-view`
- Membentuk / menjalankan paket & tahap tender — `paket` (Plan 09+)
- Surat tertanam (`embedded_in_letter`) — Fase 2
- DDL/tabel `prinsip` / `anggaran` — Plan 07
- UI antrian approve generik — approval engine
- Action `usulan_approve` di modul ini
- Ikatan multi-item penuh (`plan_binding=multiple` junction) — follow-up
- Menyusun tim pengadaan / undang penyedia — bukan form unit; lanjut di `paket` / tahap berikutnya
