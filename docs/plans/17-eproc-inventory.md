# 17 — Modul `eproc-inventory` (Fase 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Pengadaan operasional stok internal (permintaan, mutasi, opname) — **bukan** pengganti usulan→paket (FSD-11.1).

**Architecture:** Modul pluggable. Aktif hanya jika `tenant_config_json.inventory_enabled`.

**Tech Stack:** Vue CRUD, Knex.

## Global Constraints

`00-overview.md`. Jangan campur stok ke `paket`.

---

### Task 1: SPEC + DDL + modul (Fase 3)

**Files:**
- Create: `docs/modules/eproc-inventory/SPEC.md`
- Create: `docs/modules/eproc-inventory/CHANGELOG.md`
- Create: `docs/database/script/070_create_inventory_tables.sql`
- Create: `docs/database/script/071_insert_eproc-inventory_module.sql`
- Create: `apps/mod/eproc-inventory/eproc-inventory.ts`
- Create: `apps/mod/eproc-inventory/eproc-inventory.vue`

**Interfaces:**
- Tabel: `inventory`, `inventory_permintaan`, `inventory_mutasi`.
- Action: `inventory_*`, `inventory_permintaan_*`, `inventory_mutasi_*` (masuk/keluar/opname).

- [ ] **Step 1:** SPEC batasan vs tender formal.
- [ ] **Step 2:** SQL + RBAC `unit-pemohon`, group gudang (buat `admin-gudang` di plan 02 jika belum).
- [ ] **Step 3:** Handler stok tidak negatif pada keluar.
- [ ] **Step 4:** UI + dashboard stok sederhana.
- [ ] **Step 5:** Build + changelog.

### Hubungan modul

- Independen dari alur paket. Tidak ada FK wajib ke `paket`.
