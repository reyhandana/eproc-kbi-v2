# 06 — Modul `eproc-rencana`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Abstraksi rencana anggaran (`none` / `rup` / `rkat` / `rkap`) + item pagu/saldo. MVP: `plan_type=none` (modul terdaftar tapi UI disembunyikan) + satu tipe aktif (disarankan `rup`).

**Architecture:** Flag `loadFlags().plan_type`. Jika `none`, handler mutate menolak. Usulan mengikat `rencana_item_id` (plan 08).

**Tech Stack:** Vue CRUD, Knex.

## Global Constraints

`00-overview.md`. FSD-2.1. Impor E-RKAP file = Fase 2 (sisakan action `rencana_import` stub).

---

### Task 1: SPEC + DDL + modul

**Files:**
- Create: `docs/modules/eproc-rencana/SPEC.md`
- Create: `docs/modules/eproc-rencana/CHANGELOG.md`
- Create: `docs/database/script/036_create_rencana_tables.sql`
- Create: `docs/database/script/037_insert_eproc-rencana_module.sql`
- Create: `apps/mod/eproc-rencana/eproc-rencana.ts`
- Create: `apps/mod/eproc-rencana/eproc-rencana.vue`

**Interfaces:**
- Tabel: `rencana`, `rencana_item`.
- Action: `data_list`, `rencana_list/insert/update`, `rencana_item_*`, `rencana_submit` (approval RUP bila tipe rup), `rencana_import` (Fase 2 stub).
- Mode ikatan (dibaca usulan): `strict` | `loose` | `multiple` — simpan di `tenant_config_json.plan_binding`.

- [ ] **Step 1:** SPEC flow per `rencana_tipe`.
- [ ] **Step 2:** SQL + RBAC `unit-pemohon` (buat), `approver` (approve), `developer`.
- [ ] **Step 3:** Handler cek `plan_type`; hitung `rencana_item_saldo` saat item terpakai usulan/paket (update di plan 08/09).
- [ ] **Step 4:** UI list tahun/unit + detail item pagu.
- [ ] **Step 5:** Build + changelog.

### Hubungan modul

- **Ditulis saldo oleh:** `eproc-usulan` / `eproc-paket` (query langsung).
- **Bukan:** izin prinsip (plan 07).
