# Master Jenis Kontrak Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Katalog `md_jenis_kontrak` + modul CRUD `master-jenis-kontrak`, dan picklist di `usulan-edit` / `rencana` yang menyimpan `jenis_kontrak_kode`.

**Architecture:** Tabel master per tenant dengan flag `SMALLINT` 0/1. Modul memakai `EprocMasterPage`. Transaksi tetap `VARCHAR(64)`; Vue tidak memanggil `module('master-jenis-kontrak')` — picklist lewat action lokal + Knex baca tabel master.

**Tech Stack:** PostgreSQL skrip `docs/database/script/`, handler TypeScript `apps/mod/`, Vue 3 + PrimeVue, `EprocMasterPage`, helpers `eprocMdHelpers` / `eprocUsulanService`.

**Spec:** `docs/superpowers/specs/2026-09-10-master-jenis-kontrak-design.md`

## Global Constraints

- `module_id` = `master-jenis-kontrak` (tanpa prefiks `eproc-`)
- Flag: `is_boq`, `is_milestone`, `is_kpi`, `is_po_turunan` → `SMALLINT` 0/1 (bukan BOOLEAN)
- Tanpa kolom `metode_harga` / `metode_pembayaran`
- Seed 5 jenis: lumsum, harga_satuan, turnkey, payung, berbasis_kinerja
- Simpan kode di `usulan_jenis_kontrak` / `rencana_item_jenis_kontrak`
- SQL: tulis file saja; eksekusi manual user
- SPEC + CHANGELOG wajib di `docs/modules/master-jenis-kontrak/`
- RBAC: `developer` + `admin-master-data` + `admin-sistem`

## File map

| Path | Peran |
|------|--------|
| `docs/database/script/109_create_md_jenis_kontrak_tables.sql` | DDL + seed |
| `docs/database/script/110_insert_master-jenis-kontrak_module.sql` | Registrasi modul + RBAC master |
| `docs/database/script/111_insert_jenis_kontrak_picklist_actions.sql` | Action picklist usulan-edit + rencana |
| `apps/mod/_shared/eprocMdHelpers.ts` | `MD_TABLE.jenisKontrak` |
| `apps/mod/master-jenis-kontrak/master-jenis-kontrak.ts` | Handler CRUD |
| `apps/mod/master-jenis-kontrak/master-jenis-kontrak.vue` | UI EprocMasterPage |
| `docs/modules/master-jenis-kontrak/SPEC.md` + `CHANGELOG.md` | Spec modul |
| `apps/mod/_shared/eprocUsulanService.ts` | `usulanJenisKontrakPicklist` |
| `apps/mod/usulan-edit/usulan-edit.ts` + `.vue` | Wire picklist + isLumpsum |
| `apps/mod/rencana/rencana.ts` + `.vue` | Wire picklist |
| `docs/modules/usulan/CHANGELOG.md`, `docs/modules/rencana/CHANGELOG.md` | Catat picklist |

---

### Task 1: DDL + seed + MD_TABLE + SPEC

**Files:**
- Create: `docs/database/script/109_create_md_jenis_kontrak_tables.sql`
- Create: `docs/modules/master-jenis-kontrak/SPEC.md`
- Create: `docs/modules/master-jenis-kontrak/CHANGELOG.md`
- Modify: `apps/mod/_shared/eprocMdHelpers.ts` — tambah `jenisKontrak: 'md_jenis_kontrak'`

- [ ] **Step 1:** Buat DDL idempoten (pola 103) + seed 5 baris (pola 079 tenant resolve) dengan flag 0/1 sesuai desain
- [ ] **Step 2:** Tambah `MD_TABLE.jenisKontrak`
- [ ] **Step 3:** Tulis SPEC + CHANGELOG (Added 2026-09-10)

**Seed flags:** lumsum 0,1,0,0 · harga_satuan 1,0,0,0 · turnkey 0,1,0,0 · payung 1,0,0,1 · berbasis_kinerja 0,1,1,0

---

### Task 2: Modul master (handler + Vue + RBAC SQL)

**Files:**
- Create: `apps/mod/master-jenis-kontrak/master-jenis-kontrak.ts`
- Create: `apps/mod/master-jenis-kontrak/master-jenis-kontrak.vue`
- Create: `docs/database/script/110_insert_master-jenis-kontrak_module.sql`

**Actions:** `data_list`, `data_insert`, `data_update`, `data_delete` (option `data` — cocok `EprocMasterPage`)

- [ ] **Step 1:** Handler: list paginasi, insert/update dengan `parseFlag01`, unique kode/nama, delete cek rujukan string di `usulan_detail` + `rencana_item`
- [ ] **Step 2:** Vue: columns + fields (kode, nama, 4× toggle); ToggleSwitch boolean di UI → handler coerce 0/1
- [ ] **Step 3:** SQL registrasi modul sort ~132, icon `ti ti-file-certificate`

**Helper coerce:**
```ts
function parseFlag01(raw: unknown, label: string): number {
  if (raw === true || raw === 1 || raw === '1') return 1;
  if (raw === false || raw === 0 || raw === '0' || raw == null || raw === '') return 0;
  throw errValidate(`${label} harus 0 atau 1.`);
}
```

---

### Task 3: Picklist usulan-edit + rencana

**Files:**
- Create: `docs/database/script/111_insert_jenis_kontrak_picklist_actions.sql`
- Modify: `eprocUsulanService.ts`, `usulan-edit.ts`, `usulan-edit.vue`
- Modify: `rencana.ts`, `rencana.vue`
- Update changelogs usulan/rencana

- [ ] **Step 1:** `usulanJenisKontrakPicklist` → select kode, nama, flags; wire `usulan_jenis_kontrak_picklist`
- [ ] **Step 2:** Vue usulan: load picklist; value=kode; `isLumpsum` = kode `lumsum` atau legacy `/^lumpsum$/i`
- [ ] **Step 3:** `rencana_jenis_kontrak_picklist` di `rencana.ts` + ganti hardcode options di Vue
- [ ] **Step 4:** SQL RBAC picklist (developer + group bisnis yang sudah punya akses form terkait)
- [ ] **Step 5:** `npm run server:build` (setelah handler TS)

---

### Task 4: Verifikasi

- [ ] `npm run verify:module-isolation`
- [ ] Self-check: tidak ada `module('master-jenis-kontrak')` dari Vue usulan/rencana
- [ ] Ingatkan user jalankan SQL 109→110→111 manual

## Spec coverage

| Spec § | Task |
|--------|------|
| Tabel + flag 0/1 | 1 |
| Seed 5 jenis | 1 |
| Modul CRUD + RBAC | 2 |
| Picklist usulan/rencana, simpan kode | 3 |
| Legacy Lumsum | 3 |
| Out of scope FK/migrasi massal | — (tidak dikerjakan) |
