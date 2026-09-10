# Design: Modul `master-jenis-kontrak`

| Field | Nilai |
|-------|-------|
| Status | Implemented — plan: `docs/superpowers/plans/2026-09-10-master-jenis-kontrak.md` |
| Tanggal | 2026-09-10 |
| `module_id` | `master-jenis-kontrak` |
| Tabel | `md_jenis_kontrak` |
| Acuan UI | `EprocMasterPage` (pola `master-level` / `master-jenis-pengadaan`) |
| Requirement | PRD §5 master data; mendukung logika usulan/rencana (BOQ / milestone / KPI / PO turunan) |

## 1. Tujuan

Menyediakan **katalog jenis kontrak** per tenant dengan flag sistem (`is_boq`, `is_milestone`, `is_kpi`, `is_po_turunan`) agar UI transaksi tidak hardcode daftar jenis, dan perilaku form (mis. aturan Lumsum) dapat mengacu kode + flag master.

## 2. Keputusan yang sudah disepakati

| Topik | Keputusan |
|-------|-----------|
| Flag “Tidak wajib” / “Opsional” | Disimpan sebagai **`0`** (sama dengan “Tidak”); hanya `Ya` = **`1`** |
| `metode_harga` / `metode_pembayaran` | **Dihapus** dari skema |
| Tipe flag | `SMALLINT NOT NULL DEFAULT 0` dengan CHECK `(0, 1)` — bukan `BOOLEAN` |
| Nama kolom flag | `is_boq`, `is_milestone`, `is_kpi`, `is_po_turunan` |
| Lingkup v1 | Master CRUD + seed + **picklist di `usulan-edit` & `rencana`** |
| Penyimpanan di transaksi | Tetap `VARCHAR(64)`; isi **`jenis_kontrak_kode`** (bukan UUID FK) |
| Isolasi modul | Vue `usulan-edit` / `rencana` **tidak** memanggil `module('master-jenis-kontrak')`; picklist lewat action di handler masing-masing (Knex baca `md_jenis_kontrak`) |
| Ejaan | Seed nama **Lumsum**; kode `lumsum`; baca toleran nilai lama `Lumpsum` / `lumpsum` |
| Gabungan | Tidak di-seed; data lama bebas teks boleh tampil sebagai opsi orphan |

## 3. Skema `md_jenis_kontrak`

| Kolom | Tipe | Keterangan |
|-------|------|------------|
| `jenis_kontrak_id` | UUID PK DEFAULT `gen_random_uuid()` | |
| `tenant_id` | UUID NOT NULL | Isolasi tenant |
| `jenis_kontrak_kode` | VARCHAR(64) NOT NULL | Unik per tenant; snake_case |
| `jenis_kontrak` | VARCHAR(128) NOT NULL | Nama tampilan |
| `is_boq` | SMALLINT NOT NULL DEFAULT 0 | 1 = wajib/ada BOQ (item) |
| `is_milestone` | SMALLINT NOT NULL DEFAULT 0 | |
| `is_kpi` | SMALLINT NOT NULL DEFAULT 0 | |
| `is_po_turunan` | SMALLINT NOT NULL DEFAULT 0 | |
| `created_by` / `updated_by` | VARCHAR(50) NULL | FK ke `fw_users.user_id` |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

Constraint:

- PK `jenis_kontrak_id`
- UNIQUE `(tenant_id, jenis_kontrak_kode)`
- UNIQUE `(tenant_id, jenis_kontrak)` (opsional, disarankan agar nama tidak dobel)
- CHECK tiap `is_*` IN (0, 1)
- FK audit → `fw_users(user_id)` (pola master lain)

## 4. Seed referensi

| `jenis_kontrak_kode` | `jenis_kontrak` | is_boq | is_milestone | is_kpi | is_po_turunan |
|-----------------------|-----------------|--------|--------------|--------|---------------|
| `lumsum` | Lumsum | 0 | 1 | 0 | 0 |
| `harga_satuan` | Harga Satuan | 1 | 0 | 0 | 0 |
| `turnkey` | Turnkey | 0 | 1 | 0 | 0 |
| `payung` | Payung | 1 | 0 | 0 | 1 |
| `berbasis_kinerja` | Berbasis Kinerja | 0 | 1 | 1 | 0 |

Seed idempoten per tenant (pola master lain: seed ke tenant yang sudah ada / helper seed tenant).

## 5. Modul & RBAC

| Item | Nilai |
|------|-------|
| Folder | `apps/mod/master-jenis-kontrak/` |
| `fw_modules.module` | `MasterJenisKontrak` |
| Nama menu | Jenis Kontrak |
| `menu` | `Master Data` |
| Ikon | `ti ti-file-check` |
| `sort_order` | ~132 (setelah jenis dokumen 131) |
| Group | `developer`, `admin-master-data`, `admin-sistem` |

### option/action

| action_id | option | action | log |
|-----------|--------|--------|-----|
| `data_list` | `data` | `list` | 0 |
| `data_insert` | `data` | `insert` | 1 |
| `data_update` | `data` | `update` | 1 |
| `data_delete` | `data` | `delete` | 1 |

UI: `EprocMasterPage` dengan kolom kode, nama, empat flag 0/1 (Toggle/Select). Hapus ditolak bila masih dirujuk teks kode di `usulan_detail.usulan_jenis_kontrak` atau `rencana_item.rencana_item_jenis_kontrak` (cek string kode; opsional juga label lama).

## 6. Integrasi transaksi (tanpa FK)

### `usulan-edit`

- Action baru mis. `usulan_jenis_kontrak_picklist` → daftar `{ value: kode, label: nama, is_boq, is_milestone, is_kpi, is_po_turunan }`
- Form: Select dari picklist; simpan **kode** ke `usulan_detail.usulan_jenis_kontrak`
- `isLumpsum`: kode `lumsum` **atau** teks legacy case-insensitive `lumpsum`
- Nilai tersimpan di luar katalog: tetap ditampilkan sebagai opsi orphan (pola existing)

### `rencana`

- Action picklist setara di `rencana.ts`
- Form item: Select; simpan kode ke `rencana_item.rencana_item_jenis_kontrak`

### Bukan tanggung jawab v1

- Migrasi massal UPDATE teks lama → kode
- Kolom UUID FK
- Menyambungkan flag ke mesin paket/tahap (hanya expose di picklist untuk dipakai UI nanti)

## 7. Skrip SQL (usulan nomor)

| File | Isi |
|------|-----|
| `docs/database/script/109_create_md_jenis_kontrak_tables.sql` | DDL + seed |
| `docs/database/script/110_insert_master-jenis-kontrak_module.sql` | `fw_modules` / `fw_actions` / `fw_group_has_*` |

Eksekusi **manual user** (rule SQL proyek); agent hanya menulis file.

## 8. Dokumentasi modul (saat implementasi)

- `docs/modules/master-jenis-kontrak/SPEC.md`
- `docs/modules/master-jenis-kontrak/CHANGELOG.md`
- Update SPEC/CHANGELOG `usulan` / `rencana` (atau modul terkait) bila action picklist ditambah

## 9. Out of scope

- Modul terpisah untuk PO turunan / milestone / KPI runtime
- Menghapus hardcode di modul lain selain `usulan-edit` dan `rencana`
- Snapshot `fw26-postgres-*.sql`
