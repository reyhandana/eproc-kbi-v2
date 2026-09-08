# SPEC: rencana

| Field | Nilai |
|-------|-------|
| Status | Implementasi (form paket RUP) |
| Plan | `docs/plans/06-rencana.md`; `docs/superpowers/plans/2026-09-08-rencana-rup-paket-form.md` |
| Requirement | FSD-2.1, PRD §5.2; Tech Spec §4 / §6.1 (`rencana`, `rencana_item`) / §7 |

## Tujuan Modul

Modul ini adalah **abstraksi rencana anggaran** per tenant: RUP, RKAT, atau RKAP. Satu baris UI = **satu paket** (`rencana_item`) dengan form lima bagian (informasi umum, kebutuhan, anggaran, jadwal pengadaan, PIC). Header `rencana` dibuat otomatis per tenant+tahun+tipe (tersembunyi). Bila `plan_type=none`, mutasi ditolak dan UI menampilkan pesan nonaktif.

Saldo item diinisialisasi = pagu saat insert. **Konsumsi saldo** dilakukan handler `usulan` / `paket` lewat query ke `rencana_item`. **Tidak ada approval RUP.** Submit user: Draft → Dikirim. Status **Final** dikunci; writer dari pengadaan belum ada.

## Flow

### Onboarding flag

1. Admin Sistem mengatur `plan_type` di `config-engine` (`none` \| `rup` \| `rkat` \| `rkap`).
2. Opsional: `plan_binding` = `strict` \| `loose` \| `multiple` (default `loose`).
3. Handler `rencana` memanggil `loadFlags(knex, tenantId)` — **bukan** `module('config-engine', …)`.

### CRUD paket

1. Unit Pemohon membuka modul → daftar paket (`rencana_list`) filter **tahun**.
2. Tambah / Ubah membuka **dialog** (`AppModalDialog`); daftar tetap di belakang. Insert: header tahun di-find-or-create (`rencana_status=aktif`); item status `draft`. Wajib: tahun, nama paket, pagu ≥ 0. Cara pengadaan = **metode** (`metode_id`).
3. Ubah (`rencana_update`) bila status bukan `final`. Pagu tidak boleh diubah jika saldo sudah beda dari pagu (terikat usulan).
4. Kirim (`rencana_submit`): Draft → Dikirim; wajib unit pengusul, `jenis_pengadaan_id`, `metode_id`. Tanpa approval.
5. Hapus (`rencana_delete`) hanya Draft.

### Status / state

`draft` → `dikirim` → `final` (final ditandai nanti dari pengadaan)

| Status | Edit | Usulan picklist |
|--------|------|-----------------|
| Draft | ya | tidak |
| Dikirim | ya (pagu terkunci bila saldo berubah) | ya |
| Final | tidak | tidak (writer Final di luar modul ini) |

### Impor

`rencana_import` → stub Fase 2.

### Gate `plan_type=none`

- `data_list` / `rencana_list` / `rencana_get` / picklist **boleh**.
- Mutasi → 422: *rencana dinonaktifkan (plan_type=none)*.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `unit-pemohon` | Buat/ubah/kirim/hapus draf; picklist jenis/metode |
| `approver` | Baca daftar/detail; picklist jenis/metode |

Tidak assign `admin-master-data`.

## Requirement yang Dicakup

- FSD-2.1 — Plan abstraction RUP / RKAT / RKAP / none; form paket (nama, jenis, pagu, jadwal); mode `plan_binding`
- PRD §5.2 — Perencanaan
- Tech Spec §6.1 — tabel `rencana`, `rencana_item`
- Tech Spec §7 — `unit-pemohon` buat

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `rencana` | Header otomatis per tahun/tipe | `tenant_id` |
| `rencana_item` | Paket RUP + pagu/saldo + form A–E | `tenant_id`; FK `rencana_id` |

Kolom kunci:

- `rencana`: `rencana_id`, `tenant_id`, `rencana_tipe`, `rencana_tahun`, `unit_id` nullable tanpa FK, `rencana_status` (header selalu `aktif` pada insert baru), audit.
- `rencana_item`: `rencana_item_nama`, `rencana_item_pagu`, `rencana_item_saldo`, `rencana_item_status` (`draft`\|`dikirim`\|`final`), `rencana_item_unit`, `jenis_pengadaan_id`, `metode_id`, uraian/latar/tujuan/lingkup, volume/satuan, sumber/kode anggaran, jenis kontrak, empat tanggal, PIC/unit kerja/catatan, `rencana_item_kategori` (tetap di DB, tidak di form).

DDL: `docs/database/script/085_alter_rencana_item_rup_fields.sql`.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `tenant_config` | `config-engine` | `plan_type`; `plan_binding` |
| `md_jenis_pengadaan` / `md_metode` | master-data-* | Picklist + label list |
| `fw_users` | framework | FK audit |
| `audit_log` | `_shared` | Jejak mutasi |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flags | `loadFlags` |
| `usulan` | baca item dikirim; tulis saldo | Knex; picklist `rencana_item_status=dikirim` |
| `paket` | tulis saldo; **Final nanti** | Knex ke `rencana_item` (bukan `module('rencana')`) |
| `prakondisi` | terpisah | Bukan modul ini |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada. Usulan baca `rencana_item` dari handler sendiri.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Meta `plan_type` / `plan_binding` | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_list` | `rencana` | `list` | Daftar paket (filter tahun) | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_get` | `rencana` | `get` | Detail satu paket (`rencana_item_id`) | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_insert` | `rencana` | `insert` | Buat paket draf | `developer`, `unit-pemohon` | 1 |
| `rencana_update` | `rencana` | `update` | Ubah paket (bukan final) | `developer`, `unit-pemohon` | 1 |
| `rencana_submit` | `rencana` | `submit` | Draft → Dikirim | `developer`, `unit-pemohon` | 1 |
| `rencana_delete` | `rencana` | `delete` | Hapus paket draf | `developer`, `unit-pemohon` | 1 |
| `rencana_jenis_picklist` | `rencana` | `jenis_picklist` | Picklist jenis pengadaan | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_metode_picklist` | `rencana` | `metode_picklist` | Picklist metode | `developer`, `unit-pemohon`, `approver` | 0 |
| `rencana_item_*` | `rencana_item` | * | Kompatibilitas API — UI tidak memakai | sama seperti 037 | * |
| `rencana_import` | `rencana` | `import` | Stub impor E-RKAP | `developer`, `unit-pemohon` | 0 |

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
- UI: `EprocDomainCard`, `AppTable`, `AppModalDialog` (form paket)

Helper lokal: `apps/mod/rencana/helpers.ts` (status paket, gate pagu, kirim lengkap).

## Bukan Tanggung Jawab Modul Ini

- Menandai Final dari pengadaan — handler `paket` nanti
- Approval matrix tipe `rencana`
- Mengonsumsi saldo saat usulan/paket (kecuali menolak ubah pagu bila saldo beda)
- Izin prinsip — `prakondisi`
- Impor file E-RKAP — Fase 2
- Master unit / FK PIC ke `fw_users`
