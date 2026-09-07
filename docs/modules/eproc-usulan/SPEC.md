# SPEC: eproc-usulan

| Field | Nilai |
|-------|-------|
| Status | Draft (Plan 08 Task 1 — SPEC + DDL) |
| Plan | `docs/plans/08-eproc-usulan.md` |
| Requirement | FSD-3.1–3.3, PRD §5.3; Tech Spec §4 / §6.1 (`usulan*`) / §7 |

## Tujuan Modul

Modul ini adalah **permintaan/usulan pengadaan** (procurement requisition): Unit Pemohon mengisi form mandiri, melampirkan dokumen, menyusun tim, mengundang vendor (metode terbatas), lalu submit ke approval. Setelah **disetujui**, baris usulan menjadi sumber **satu paket** yang dibentuk di `eproc-paket` (Plan 09) lewat baca tabel domain — bukan panggilan handler antar-modul.

MVP mengasumsikan `request_form=standalone_form`. Bentuk `embedded_in_letter` (surat/nota dinas) = Fase 2 / **bukan** tanggung jawab modul ini di Plan 08.

## Flow

### Onboarding flag

1. Admin Sistem mengatur `request_form`, `plan_type`, dan ekstensi `plan_binding` di `eproc-config-engine`.
2. Handler usulan memanggil `loadFlags(knex, tenantId)` (+ baca JSON ekstensi) — **bukan** `module('eproc-config-engine', …)`.
3. Bila `request_form != standalone_form` (MVP): mutasi boleh ditolak dengan pesan jelas, atau UI menampilkan hanya mode form mandiri.

### CRUD usulan (draft)

1. Unit Pemohon membuka modul → `data_list` / `usulan_list`.
2. Buat header (`usulan_insert`): status `draft`; isi judul, deskripsi, HPS, `metode_id`, opsional `unit_id`, `rencana_item_id`, `prinsip_id`, `anggaran_id`.
3. Lengkapi `usulan_detail` (1:1): ruang lingkup; untuk metode penunjukan — justifikasi, penunjukan ke, potensi kenaikan harga.
4. Lampiran (`usulan_dokumen_*`), susun tim (`usulan_tim_sync`), undang vendor (`usulan_vendor_add` / remove).
5. Ubah draft (`usulan_update`) — **hanya** status `draft` atau `dikembalikan` (revisi). Setelah submit, edit dikunci.

### Heuristik metode penunjukan (justifikasi wajib)

Justifikasi (`usulan_detail.usulan_justifikasi`) **wajib** saat submit bila metode terpilih memenuhi salah satu:

1. `metode.metode_kode ILIKE '%penunjukan%'`, **atau**
2. flag/ekstensi di meta metode / tenant (bila ditambahkan kemudian).

Tanpa justifikasi → `ERR_VALIDATE_422` pesan user-facing.

### Aturan ikatan pagu (`plan_binding` + `plan_type`)

Dibaca dari `tenant_config` (flag `plan_type` + ekstensi `plan_binding`, default `loose`). Validasi utama di `usulan_submit` (Task 2).

| `plan_type` | Perilaku |
|-------------|----------|
| `none` | Tidak wajib / tidak validasi ikatan ke `rencana_item`. Kolom `rencana_item_id` boleh null. |
| `rup` / `rkat` / `rkap` | Terapkan mode `plan_binding` di bawah. |

| `plan_binding` | Aturan |
|----------------|--------|
| `strict` | Wajib `rencana_item_id` (satu baris). `usulan_hps` **tidak boleh** melebihi `rencana_item_saldo` baris tersebut. |
| `loose` (default) | `rencana_item_id` indikatif (disarankan, tidak wajib ketat). HPS **boleh** melebihi saldo — hanya peringatan/audit, bukan blokir keras. |
| `multiple` | HPS dibatasi **jumlah saldo** beberapa baris rencana yang dipilih di payload submit. DDL Task 1 hanya punya **satu** FK `rencana_item_id` (ikatan primer); penyimpanan multi-item (junction) = follow-up bila dibutuhkan — validasi multi-baris tetap di handler dari daftar ID payload. |

Konsumsi/pengurangan `rencana_item_saldo` dilakukan handler usulan (saat submit/approve sesuai desain Task 2) dan/atau `eproc-paket` lewat Knex ke `rencana_item` — **bukan** lewat action `eproc-rencana`.

### Submit & approval

1. `usulan_submit`: validasi field wajib + pagu (bila `plan_type != none`) + justifikasi penunjukan; kunci edit; status `dikirim` lalu `pending` saat instance approval aktif.
2. Tim otomatis: bila HPS ≥ ambang di `tenant_config` (ekstensi), sisipkan anggota group `kepatuhan` dengan `usulan_tim_otomatis=true`.
3. `startApproval(knex, ctx, { tipeDokumen: 'usulan', dokumenId, snapshot })` — keputusan lewat **approval engine** shared (bukan action `usulan_approve` di modul ini).
4. Terminal: `disetujui` \| `ditolak` \| `dikembalikan` (boleh edit ulang → submit lagi).
5. **Satu usulan `disetujui` = satu paket** — pembentukan paket di Plan 09 (`paket.insert` baca usulan).

### Status / state

`draft` → `dikirim` → `pending` → `disetujui` \| `ditolak` \| `dikembalikan`

- Tidak edit setelah submit kecuali `dikembalikan` (atau kembali ke `draft` setelah dikembalikan).
- Tidak double-approval pada level yang sudah selesai (aturan engine).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `unit-pemohon` | CRUD draft, dokumen, tim, vendor, submit |
| `approver` | Baca daftar/detail; keputusan lewat approval engine |
| `keu` | Baca (anggota tim kontrol / pantau) |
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
| `usulan` | Header usulan + status + HPS + FK metode/rencana | `tenant_id` |
| `usulan_detail` | Detail 1:1 (ruang lingkup, justifikasi penunjukan, …) | `tenant_id`; PK = `usulan_id` |
| `usulan_dokumen` | Lampiran pendukung | `tenant_id` |
| `usulan_tim` | Anggota tim pengadaan per usulan | `tenant_id`; UNIQUE `(usulan_id, user_id)` |
| `usulan_vendor` | Vendor diundang | `tenant_id`; UNIQUE `(usulan_id, vendor_id)` |

Kolom kunci:

- `usulan`: `usulan_id` UUID PK, `tenant_id`, `unit_id` VARCHAR(50) nullable **tanpa FK**, `metode_id` UUID FK → `metode` ON DELETE RESTRICT, `rencana_item_id` UUID nullable FK → `rencana_item` ON DELETE SET NULL, `prinsip_id` / `anggaran_id` UUID nullable **tanpa FK** (tabel Plan 07 belum ada), `usulan_judul`, `usulan_deskripsi`, `usulan_hps`, `usulan_status` CHECK (`draft`\|`dikirim`\|`pending`\|`disetujui`\|`ditolak`\|`dikembalikan`), audit.
- `usulan_detail`: PK `usulan_id`, `usulan_ruang_lingkup`, `usulan_justifikasi`, `usulan_penunjukan_ke`, `usulan_potensi_kenaikan_harga`.
- `usulan_dokumen`: `usulan_dokumen_id`, `usulan_id`, `usulan_dokumen_jenis`, `usulan_dokumen_url`, `usulan_dokumen_nama`, audit.
- `usulan_tim`: `usulan_tim_id`, `usulan_id`, `user_id` → `fw_users`, `usulan_tim_peran`, `usulan_tim_otomatis` bool.
- `usulan_vendor`: `usulan_vendor_id`, `usulan_id`, `vendor_id` → `vendor`, `usulan_vendor_diundang_pada`.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `metode` | `eproc-master-data` | Pilih metode; heuristik penunjukan (`metode_kode`) |
| `rencana_item` / `rencana` | `eproc-rencana` | Ikatan pagu + (nanti) update saldo |
| `vendor` | `eproc-vendor` | Undangan vendor |
| `tenant_config` | `eproc-config-engine` | `plan_type`, `request_form`, `plan_binding`, ambang HPS tim |
| `approval_matrix` / `approval_*` | approval shared | `startApproval`; sinkron status |
| `fw_users` | framework | FK audit + anggota tim |
| `audit_log` | `_shared` | Jejak mutasi (opsional) |

Tidak membuat tabel `prinsip` / `anggaran` / `paket` di modul ini.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-config-engine` | baca flags | `loadFlags` + JSON ekstensi |
| `eproc-rencana` | baca/tulis saldo | Knex ke `rencana_item` dari handler usulan |
| `eproc-vendor` | baca | Knex ke `vendor` untuk undangan |
| `eproc-master-data` | baca | Knex ke `metode` |
| `eproc-paket` | dibaca | Plan 09: `paket.insert` baca usulan `disetujui` |
| `eproc-prakondisi` | ref opsional | `prinsip_id` / `anggaran_id` UUID tanpa FK sampai Plan 07 |
| Approval engine | mulai / putuskan | `_shared/eprocApproval` |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada di Task 1. Tetangga baca `usulan` langsung dari handler mereka (mis. `eproc-paket`). |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + meta flag | `developer`, `unit-pemohon`, `approver`, `keu`, `kepatuhan`, `tim-pengadaan` | 0 |
| `usulan_list` | `usulan` | `list` | Daftar usulan (filter status/unit) | sama read groups | 0 |
| `usulan_get` | `usulan` | `get` | Detail + detail/dokumen/tim/vendor | sama read groups | 0 |
| `usulan_insert` | `usulan` | `insert` | Buat usulan draft | `developer`, `unit-pemohon` | 1 |
| `usulan_update` | `usulan` | `update` | Ubah draft / dikembalikan | `developer`, `unit-pemohon` | 1 |
| `usulan_submit` | `usulan` | `submit` | Submit + kunci edit + mulai approval | `developer`, `unit-pemohon` | 1 |
| `usulan_tim_sync` | `usulan_tim` | `sync` | Sinkron anggota tim (+ otomatis kepatuhan) | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_add` | `usulan_vendor` | `add` | Undang vendor | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_remove` | `usulan_vendor` | `remove` | Hapus undangan vendor | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_list` | `usulan_dokumen` | `list` | Daftar lampiran | read + unit-pemohon | 0 |
| `usulan_dokumen_insert` | `usulan_dokumen` | `insert` | Unggah/daftar lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_delete` | `usulan_dokumen` | `delete` | Hapus lampiran (draft) | `developer`, `unit-pemohon` | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Insert / update / submit / tim / vendor / dokumen mutate | `fw_log_activity` (`log=1`) | Audit |
| Tugas approval usulan | approval engine / `fw-notifikasi` | Approver matrix |
| Status terminal (disetujui/ditolak/dikembalikan) | `fw-notifikasi` (fase UI) | Pemohon (+ tim) |

## Dependensi Helper `_shared`

- `eprocFlags.ts` — `loadFlags`
- `eprocTenant.ts` — `resolveTenantId`
- `eprocApproval.ts` — `startApproval`
- `eprocAudit.ts` — `writeAudit` (opsional)
- `fwUserFacingErrors.ts` — `errValidate`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`

Helper lokal (Task 2): validasi `plan_binding`, heuristik penunjukan, gate edit setelah submit.

## Bukan Tanggung Jawab Modul Ini

- Membentuk / menjalankan paket & tahap tender — `eproc-paket` / stage engine (Plan 09+)
- Surat tertanam (`embedded_in_letter`) — Fase 2
- DDL/tabel `prinsip` / `anggaran` — Plan 07 (dilewati Fase 2; kolom UUID tanpa FK)
- UI antrian approve generik — approval engine / modul tugas
- Action `usulan_approve` di modul ini — keputusan lewat shared engine
