# SPEC: eproc-usulan

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 08 Task 2 — Handler + UI) |
| Plan | `docs/plans/08-eproc-usulan.md` |
| Requirement | FSD-3.1–3.3, PRD §5.3; Tech Spec §4 / §6.1 (`usulan*`) / §7 |

## Tujuan Modul

Modul ini adalah **permintaan/usulan pengadaan** (procurement requisition): Unit Pemohon mengisi form mandiri, melampirkan dokumen, menyusun tim, mengundang vendor (metode terbatas), lalu submit ke approval. Setelah **disetujui**, baris usulan menjadi sumber **satu paket** yang dibentuk di `eproc-paket` (Plan 09) lewat baca tabel domain — bukan panggilan handler antar-modul.

MVP mengasumsikan `request_form=standalone_form`. Bentuk `embedded_in_letter` (surat/nota dinas) = Fase 2 — mutasi ditolak `422` pesan *"Bentuk surat tertanam belum aktif"*.

## Flow

### Onboarding flag

1. Admin Sistem mengatur `request_form`, `plan_type`, dan ekstensi `plan_binding` / `usulan_hps_tim_otomatis` di `eproc-config-engine`.
2. Handler usulan memanggil `loadFlags(knex, tenantId)` (+ baca JSON ekstensi) — **bukan** `module('eproc-config-engine', …)`.
3. Bila `request_form != standalone_form` (MVP): mutasi ditolak dengan pesan jelas.

### CRUD usulan (draft)

1. Unit Pemohon membuka modul → `data_list` / `usulan_list`.
2. Buat header (`usulan_insert`): status `draft`; isi judul, deskripsi, HPS, `metode_id`, opsional `unit_id`, `rencana_item_id`, `prinsip_id`, `anggaran_id`.
3. Lengkapi `usulan_detail` (1:1): ruang lingkup; untuk metode penunjukan — justifikasi, penunjukan ke, potensi kenaikan harga.
4. Lampiran (`usulan_dokumen_*`), susun tim (`usulan_tim_sync`), undang vendor (`usulan_vendor_add` / remove).
5. Ubah draft (`usulan_update`) — **hanya** status `draft` atau `dikembalikan` (revisi). Setelah submit, edit dikunci.

### Heuristik metode penunjukan (justifikasi wajib)

Justifikasi (`usulan_detail.usulan_justifikasi`) **wajib** saat submit bila metode terpilih memenuhi:

1. `metode.metode_kode ILIKE '%penunjukan%'`

Tanpa justifikasi → `ERR_VALIDATE_422` pesan user-facing.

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
2. Tim otomatis: bila HPS ≥ `usulan_hps_tim_otomatis` di ekstensi tenant, sisipkan anggota group `kepatuhan` (+ `keu`) dengan `usulan_tim_otomatis=true`.
3. Sync terminal pada `usulan_list` / `usulan_get`: baca `approval_instance` → `disetujui` \| `ditolak` \| `dikembalikan` (+ release/commit saldo).
4. **Satu usulan `disetujui` = satu paket** — pembentukan paket di Plan 09.

### Status / state

`draft` → `pending` (via submit; `dikirim` tersedia di CHECK untuk alur antara) → `disetujui` \| `ditolak` \| `dikembalikan`

- Tidak edit setelah submit kecuali `dikembalikan`.
- Tidak double-approval pada level yang sudah selesai (aturan engine).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `unit-pemohon` | CRUD draft, dokumen, tim, vendor, submit, picklist |
| `approver` | Baca daftar/detail/picklist; keputusan lewat approval engine |
| `keu` | Baca; dapat masuk tim otomatis |
| `kepatuhan` | Baca; dapat masuk tim otomatis berdasar ambang HPS |
| `tim-pengadaan` | Baca (pantau usulan approved sebelum/saat bentuk paket) |

## Requirement yang Dicakup

- FSD-3.1 — Bentuk permintaan (`standalone_form` MVP; embedded = Fase 2)
- FSD-3.2 — Pengisian usulan, tim, vendor, penunjukan, submit → 1 usulan = 1 paket
- FSD-3.3 — Monitoring & notifikasi status
- FSD-2.1 — Mode ikatan `plan_binding` saat `plan_type != none`
- PRD §5.3 — Procurement requisition
- Tech Spec §6.1 / §7 — tabel `usulan*` + matriks grup

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `usulan` | Header + status + HPS + FK + `usulan_saldo_reserved` | `tenant_id` |
| `usulan_detail` | Detail 1:1 | `tenant_id`; PK = `usulan_id` |
| `usulan_dokumen` | Lampiran | `tenant_id` |
| `usulan_tim` | Anggota tim | `tenant_id`; UNIQUE `(usulan_id, user_id)` |
| `usulan_vendor` | Vendor diundang | `tenant_id`; UNIQUE `(usulan_id, vendor_id)` |

### Dibaca / ditulis saldo (milik modul lain / fw)

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `metode` | `eproc-master-data` | Picklist + heuristik penunjukan |
| `rencana_item` / `rencana` | `eproc-rencana` | Ikatan pagu; **update saldo** reserve/release |
| `vendor` | `eproc-vendor` | Undangan (status `active`) |
| `tenant_config` | `eproc-config-engine` | Flags + ekstensi |
| `approval_*` | approval shared | `startApproval`; sync status |
| `fw_group_has_users` / `fw_users` | framework | Tim otomatis + FK |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-config-engine` | baca flags | `loadFlags` + JSON ekstensi |
| `eproc-rencana` | baca/tulis saldo | Knex ke `rencana_item` |
| `eproc-vendor` | baca | Knex ke `vendor` (bukan `module('eproc-vendor')`) |
| `eproc-master-data` | baca | Knex ke `metode` |
| `eproc-paket` | dibaca | Plan 09: baca usulan `disetujui` |
| Approval engine | mulai / putuskan | `_shared/eprocApproval` |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tetangga baca `usulan` langsung dari handler mereka (mis. `eproc-paket`). |

Picklist **internal** (bukan proxy antar-modul Vue): `usulan_metode_picklist`, `usulan_vendor_picklist`, `usulan_rencana_item_picklist`.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + meta flag | read groups | 0 |
| `usulan_list` | `usulan` | `list` | Daftar usulan (+ sync approval) | read groups | 0 |
| `usulan_get` | `usulan` | `get` | Detail + anak (+ sync approval) | read groups | 0 |
| `usulan_insert` | `usulan` | `insert` | Buat draft | `developer`, `unit-pemohon` | 1 |
| `usulan_update` | `usulan` | `update` | Ubah draft / dikembalikan | `developer`, `unit-pemohon` | 1 |
| `usulan_submit` | `usulan` | `submit` | Submit + reserve + approval | `developer`, `unit-pemohon` | 1 |
| `usulan_tim_sync` | `usulan_tim` | `sync` | Sinkron tim manual | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_add` | `usulan_vendor` | `add` | Undang vendor aktif | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_remove` | `usulan_vendor` | `remove` | Hapus undangan | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_list` | `usulan_dokumen` | `list` | Daftar lampiran | read + unit-pemohon | 0 |
| `usulan_dokumen_insert` | `usulan_dokumen` | `insert` | Tambah lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_delete` | `usulan_dokumen` | `delete` | Hapus lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_metode_picklist` | `usulan` | `metode_picklist` | Picklist metode | read + unit-pemohon | 0 |
| `usulan_vendor_picklist` | `usulan` | `vendor_picklist` | Picklist vendor aktif | read + unit-pemohon | 0 |
| `usulan_rencana_item_picklist` | `usulan` | `rencana_item_picklist` | Picklist item rencana aktif | read + unit-pemohon | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Insert / update / submit / tim / vendor / dokumen mutate | `fw_log_activity` (`log=1`) | Audit |
| Tugas approval usulan | approval engine / `fw-notifikasi` | Approver matrix |
| Status terminal | sync pada get/list (+ notifikasi fase UI) | Pemohon |

## Dependensi Helper `_shared`

- `eprocFlags.ts` — `loadFlags`, `extractExtensions`
- `eprocTenant.ts` — `resolveTenantId`
- `eprocApproval.ts` — `startApproval`
- `eprocAudit.ts` — `writeAudit`
- `fwUserFacingErrors.ts` — `errValidate`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`

Helper lokal: `helpers.ts` — gate request_form, penunjukan, pagu binding, reserve/release angka, map approval.

## Bukan Tanggung Jawab Modul Ini

- Membentuk / menjalankan paket & tahap tender — `eproc-paket` (Plan 09+)
- Surat tertanam (`embedded_in_letter`) — Fase 2
- DDL/tabel `prinsip` / `anggaran` — Plan 07
- UI antrian approve generik — approval engine
- Action `usulan_approve` di modul ini
- Ikatan multi-item penuh (`plan_binding=multiple` junction) — follow-up
