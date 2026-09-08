# SPEC: rencana

| Field | Nilai |
|-------|-------|
| Status | Implementasi (Plan 06 Task 1) |
| Plan | `docs/plans/06-rencana.md` |
| Requirement | FSD-2.1, PRD §5.2; Tech Spec §4 / §6.1 (`rencana`, `rencana_item`) / §7 |

## Tujuan Modul

Modul ini adalah **abstraksi rencana anggaran** per tenant: RUP, RKAT, atau RKAP (CAPEX/OPEX). Unit Pemohon menyusun header rencana + item pagu/saldo; status mengikuti tipe (`plan_type` dari `tenant_config`). Bila `plan_type=none`, modul tetap terdaftar di menu/RBAC tetapi **mutasi ditolak** dan UI menampilkan pesan nonaktif.

Saldo item diinisialisasi = pagu saat insert. **Konsumsi saldo** (usulan/paket) dilakukan oleh handler `usulan` / `paket` (plan 08/09) lewat query langsung ke `rencana_item` — bukan di modul ini.

## Flow

### Onboarding flag

1. Admin Sistem mengatur `plan_type` di `config-engine` (`none` \| `rup` \| `rkat` \| `rkap`).
2. Opsional: ekstensi `plan_binding` = `strict` \| `loose` \| `multiple` (default `loose`) di `tenant_config_json` — dibaca usulan nanti; modul ini hanya **membaca** (dan config-engine boleh menyimpan lewat UI Select).
3. Handler `rencana` memanggil `loadFlags(knex, tenantId)` — **bukan** `module('config-engine', …)`.

### CRUD rencana (tipe = flag aktif)

1. Unit Pemohon membuka modul → `data_list` / `rencana_list` (filter tahun / unit).
2. Buat header (`rencana_insert`): `rencana_tipe` **wajib sama** dengan `plan_type`; status awal `draft`. Tidak boleh insert tipe lain. `none` tidak disimpan di baris.
3. Kelola item (`rencana_item_*`): nama, pagu; `rencana_item_saldo` = pagu saat insert; kategori `capex`/`opex` opsional (relevan RKAP).
4. Ubah header draft (`rencana_update`) — hanya status `draft` (atau `ditolak` → boleh edit kembali ke draft).

### Submit

| `rencana_tipe` | Perilaku `rencana_submit` |
|----------------|---------------------------|
| `rup` | `startApproval(knex, ctx, { tipeDokumen: 'rencana', dokumenId, snapshot })` → status `menunggu_approval`. Bila matrix/level belum ada → 422 jelas: *matrix approval rencana belum dikonfigurasi*. Admin harus isi `approval_matrix` tipe `rencana` per tenant. |
| `rkat` / `rkap` | Tanpa matrix: status langsung `aktif` (submit tanpa approval berjenjang). |

Approver memutuskan lewat **approval engine** shared (`decideApproval` / antrian tugas) — **bukan** action `rencana_approve` wajib di modul ini. Saat instance terminal, `rencana_get` menyelaraskan status header (`aktif` / `ditolak` / kembali `draft`).

### Impor

`rencana_import` → stub Fase 2: `ERR_VALIDATE_422` pesan *impor E-RKAP belum aktif (Fase 2)*.

### Gate `plan_type=none`

- `data_list` / `rencana_list` / `rencana_get` / `rencana_item_list` **boleh** (daftar kosong + meta `plan_type`).
- Semua mutate (`insert` / `update` / `item_*` / `submit` / `import`) → 422: *rencana dinonaktifkan (plan_type=none)*.

### Status / state

`draft` → (`menunggu_approval` bila RUP) → `aktif` \| `ditolak` → `arsip` (arsip opsional fase lanjut)

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `unit-pemohon` | Buat/ubah rencana & item; submit; impor stub |
| `approver` | Baca daftar/detail; keputusan lewat approval engine (bukan action mutate modul) |

Tidak assign `admin-master-data` (plan tidak meminta).

## Requirement yang Dicakup

- FSD-2.1 — Plan abstraction RUP / RKAT / RKAP / none; mode ikatan `plan_binding`
- PRD §5.2 — Perencanaan & prakondisi (bagian rencana)
- Tech Spec §6.1 — tabel `rencana`, `rencana_item`
- Tech Spec §7 — `unit-pemohon` buat; `approver` approve rencana

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `rencana` | Header rencana per tahun/unit/tipe | `tenant_id` |
| `rencana_item` | Baris pagu + saldo | `tenant_id`; FK `rencana_id` |

Kolom kunci:

- `rencana`: `rencana_id` UUID PK, `tenant_id`, `rencana_tipe` (`rup`\|`rkat`\|`rkap`), `rencana_tahun` int, `unit_id` VARCHAR(50) nullable **tanpa FK** (master unit belum ada), `rencana_status`, audit.
- `rencana_item`: `rencana_item_id`, `rencana_id`, `tenant_id`, `rencana_item_nama`, `rencana_item_pagu`, `rencana_item_saldo`, `rencana_item_kategori` (`capex`\|`opex` nullable), audit.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `tenant_config` | `config-engine` | `loadFlags().plan_type`; `plan_binding` ekstensi |
| `approval_matrix` / `approval_level` / `approval_instance` / `approval_tugas` | approval shared | `startApproval`; sinkron status setelah keputusan |
| `fw_users` | framework | FK audit; tenant meta |
| `audit_log` | `_shared` | Jejak mutasi (opsional) |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flags / tulis `plan_binding` | `loadFlags` + JSON ekstensi; UI Select di grup Rencana config-engine |
| `usulan` | tulis saldo (nanti) | Knex update `rencana_item_saldo` dari handler usulan |
| `paket` | tulis saldo (nanti) | Sama — plan 09 |
| Approval engine | mulai / putuskan | `_shared/eprocApproval.startApproval` / `decideApproval` |
| `prakondisi` | terpisah | Izin prinsip = plan 07 — **bukan** modul ini |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada di Task 1. Modul tetangga baca/tulis `rencana` / `rencana_item` langsung dari handler mereka. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + meta `plan_type` / `plan_binding` | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_list` | `rencana` | `list` | Daftar rencana (filter tahun/unit) | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_get` | `rencana` | `get` | Detail + item + sinkron status approval | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_insert` | `rencana` | `insert` | Buat header draft | `developer`, `unit-pemohon` | 1 |
| `rencana_update` | `rencana` | `update` | Ubah header (draft/ditolak) | `developer`, `unit-pemohon` | 1 |
| `rencana_item_list` | `rencana_item` | `list` | Daftar item satu rencana | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_item_insert` | `rencana_item` | `insert` | Tambah item (saldo=pagu) | `developer`, `unit-pemohon` | 1 |
| `rencana_item_update` | `rencana_item` | `update` | Ubah item (draft) | `developer`, `unit-pemohon` | 1 |
| `rencana_item_delete` | `rencana_item` | `delete` | Hapus item (draft) | `developer`, `unit-pemohon` | 1 |
| `rencana_submit` | `rencana` | `submit` | Submit RUP→approval / non-RUP→aktif | `developer`, `unit-pemohon` | 1 |
| `rencana_import` | `rencana` | `import` | Stub impor E-RKAP (Fase 2) | `developer`, `unit-pemohon` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Submit / mutasi header-item | `fw_log_activity` (`log=1`) | Audit |
| Tugas approval RUP | approval engine / `fw-notifikasi` (fase approval UI) | Approver matrix |

## Dependensi Helper `_shared`

- `eprocFlags.ts` — `loadFlags`
- `eprocTenant.ts` — `resolveTenantId`
- `eprocApproval.ts` — `startApproval`
- `eprocAudit.ts` — `writeAudit` (opsional)
- `fwUserFacingErrors.ts` — `errValidate`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`

- UI: `EprocDomainCard` (chrome Card), `AppTable` / `AppTableToolbar` (list + detail item)

Helper lokal: `apps/mod/rencana/helpers.ts` (gate `plan_type`, `plan_binding`, stub import, pesan matrix).

## Bukan Tanggung Jawab Modul Ini

- Mengonsumsi / mengurangi saldo saat usulan/paket — plan 08/09
- Izin prinsip / prakondisi — `prakondisi` (plan 07)
- Seed fiktif `approval_matrix` multi-tenant — admin isi per tenant; handler hanya pesan jelas
- Impor file E-RKAP/RKAT penuh — Fase 2 (`rencana_import` stub)
- UI antrian approve generik — approval engine / modul tugas
