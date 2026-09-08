# SPEC: config-engine

| Field | Nilai |
|-------|-------|
| Status | Draft |
| Plan | `docs/plans/04-config-engine.md` |
| Requirement | FSD-4.1 (onboarding konfigurasi tenant), FSD konfigurasi `plan_type` / `require_ba_approval`; Tech Spec §4 (`TenantConfig`), §6.1 (`tenant_config`), §7 (`admin-sistem`) |

## Tujuan Modul

Modul ini menyimpan **konfigurasi mesin pengadaan per tenant** (feature flag) dalam satu baris `tenant_config`. Admin Sistem mengisi form onboarding agar jenis rencana, bentuk usulan, model verifikasi vendor, pola penutupan kontrak, dan flag BA evaluasi dapat diubah **tanpa mengubah kode**.

Nilai dibaca runtime oleh semua handler eProcurement lewat `_shared/eprocFlags.loadFlags(knex, tenantId)`. Modul ini **bukan** tempat mengedit master metode/tahap (itu `master-data`).

## Flow

1. Admin Sistem (atau developer) membuka modul `config-engine` (`data_list`) — form di chrome `EprocDomainCard` (tanpa tabel).
2. UI memanggil `config_get` untuk tenant sesi (`resolveTenantId` dari `fw_users.meta.tenant_id`).
3. Jika belum ada baris `tenant_config`, respons memakai `defaultFlags()` dengan `is_default: true` — form menampilkan nilai default sebagai titik awal onboarding.
4. Admin mengisi form berkelompok: **Rencana**, **Usulan**, **Vendor**, **Kontrak**, **Modul tambahan**, **Evaluasi**.
5. Simpan memanggil `config_update` — upsert by `tenant_id`, validasi enum `EprocFlags`, tulis `audit_log` bila tabel ada.
6. Modul / handler lain membaca flag lewat `loadFlags` (bukan memanggil action modul ini dari Vue).

### Status / state

Bukan dokumen berjenjang. State konfigurasi:

- **Belum ada baris** → runtime & `config_get` memakai default (`is_default: true`).
- **Ada baris** → JSON tersimpan; `is_default: false`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib development) |
| `admin-sistem` | Aktor utama: lihat & ubah konfigurasi tenant |

Grup `admin-master-data` **tidak** di-assign ke modul ini (hanya master data). Grup operasional lain memakai flag lewat handler mereka sendiri.

## Requirement yang Dicakup

- FSD konfigurasi tenant — `plan_type` = `none` \| `rup` \| `rkat` \| `rkap`
- FSD evaluasi / BA — `require_ba_approval`
- Tech Spec §4 — `TenantConfig` milik `config-engine`
- Tech Spec §6.1 — tabel `tenant_config`
- Tech Spec §7 — `admin-sistem` mengelola config engine
- Plan 01 — `loadFlags` membaca `tenant_config` (mengganti stub default)

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `tenant_config` | Satu baris konfigurasi JSONB per tenant (`tenant_id` UNIQUE) | `tenant_id` |

Kolom utama: `tenant_config_id` (PK UUID), `tenant_id` (UUID UNIQUE NOT NULL), `tenant_config_json` (JSONB NOT NULL), audit `created_by` / `updated_by` / `approved_by` / `created_at` / `updated_at` → `fw_users.user_id`.

### Bentuk `tenant_config_json`

**Wajib (field `EprocFlags`):**

| Field | Nilai valid |
|-------|-------------|
| `plan_type` | `none` \| `rup` \| `rkat` \| `rkap` |
| `request_form` | `standalone_form` \| `embedded_in_letter` |
| `verification_model` | `drt_simple` \| `compliance_review` \| `staged_onboarding` |
| `contract_closure_pattern` | `legal_handoff` \| `po_spk_agreement_bast` \| `simple_spk` |
| `require_ba_approval` | boolean |
| `prinsip_enabled` | boolean |
| `anggaran_enabled` | boolean |
| `inventory_enabled` | boolean |
| `customer_enabled` | boolean |
| `tte_enabled` | boolean |
| `blast_vendor_enabled` | boolean |

**Ekstensi (reserved keys):** kunci di luar `EprocFlags` (mis. `plan_binding`, ambang HPS) **boleh disimpan** di JSON yang sama. Mutasi:

- Field `EprocFlags` **wajib valid** — nilai enum/boolean salah → `ERR_VALIDATE_422`.
- Kunci tidak dikenal **dipertahankan** (merge: payload flags menimpa field dikenal; kunci ekstensi lama yang tidak dikirim tetap ada; kunci ekstensi baru di payload `extensions` digabung).
- Rumus bisnis **tidak** di-hardcode di modul ini.
- **`plan_binding`** (`strict` \| `loose` \| `multiple`, default `loose`): UI Select di grup Rencana; disimpan lewat `extensions` pada `config_update`. Dibaca modul `rencana` / usulan — bukan field inti `EprocFlags`.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | framework | FK audit; `meta.tenant_id` sesi |
| `fw_groups` / `fw_actions` | framework | RBAC |
| `audit_log` | `_shared` (Plan 01) | Ditulis via `eprocAudit.writeAudit` saat update |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| Semua handler eproc | baca flags | `loadFlags(knex, tenantId)` → tabel `tenant_config` |
| `master-data` | terpisah | Master metode/tahap — **bukan** diedit di sini |
| `rencana` / `usulan` / … | baca | Flag `plan_type`, `request_form`, dll. di handler mereka |
| `_shared` | baca/tulis | `eprocFlags`, `eprocTenant`, `eprocAudit` |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. Konsumen memakai `loadFlags` / Knex ke `tenant_config`, bukan proxy HTTP modul ini. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + ringkasan config | `developer`, `admin-sistem` | 0 |
| `config_get` | `config` | `get` | Ambil config tenant sesi | `developer`, `admin-sistem` | 0 |
| `config_update` | `config` | `update` | Upsert config tenant sesi | `developer`, `admin-sistem` | 1 |

### Kontrak respons

**`config_get` / isi inti `data_list`:**

```json
{
  "tenant_config_id": "uuid|null",
  "flags": { "...EprocFlags" },
  "is_default": true,
  "extensions": {}
}
```

- Belum ada baris → `flags` = `defaultFlags()`, `is_default: true`, `tenant_config_id: null`.
- Ada baris tapi JSON gagal parse/validasi enum → sama seperti default (`is_default: true` untuk UI onboarding; runtime `loadFlags` juga fallback default).
- Ada baris valid → `is_default: false`, `extensions` = kunci non-`EprocFlags`.

**`config_update` payload `data`:** field `EprocFlags` di root **atau** di `data.flags`; opsional `data.extensions` (object). Return `{ ok: true, tenant_config_id, flags, is_default: false }` + `message`.

### `loadFlags(knex, tenantId)`

1. SELECT baris by `tenant_id`.
2. Tidak ada baris / JSON bukan object / field `EprocFlags` invalid → `defaultFlags()`.
3. Valid → objek `EprocFlags` (field dikenal saja; ekstensi diabaikan oleh tipe return).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| `config_update` sukses | `audit_log` (`log=1` pada action) | Jejak admin; bukan notifikasi inbox |

Tidak ada `fw-notifikasi` pada Task 1.

## Dependensi Helper `_shared`

- `eprocFlags.ts` — `EprocFlags`, `defaultFlags`, `loadFlags`, parse/validasi
- `eprocTenant.ts` — `resolveTenantId`
- `eprocAudit.ts` — `writeAudit`
- `fwUserFacingErrors.ts` — `errValidate`
- UI: `EprocDomainCard` (form onboarding; tanpa tabel)

## Bukan Tanggung Jawab Modul Ini

- CRUD metode, tahap, pemetaan, profil evaluasi — `master-data`
- Menghitung pemenang / orkestrasi paket / approval matrix
- Hardcode rumus atau daftar metode×tahap di kode
- Assign RBAC mutate ke `admin-master-data`
