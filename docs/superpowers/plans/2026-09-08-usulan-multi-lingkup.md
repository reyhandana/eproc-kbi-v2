# Usulan Multi Ruang Lingkup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu usulan punya banyak ruang lingkup; tiap lingkup punya rincian kebutuhan; `usulan_hps` = jumlah subtotal.

**Architecture:** Tabel anak `usulan_lingkup` / `usulan_lingkup_item`. Payload nested `lingkup[]` pada insert/update. HPS dihitung server. Justifikasi tetap di `usulan_detail`.

**Tech Stack:** PostgreSQL, Knex, Vue 3, PrimeVue DataTable.

**Spec:** `docs/superpowers/specs/2026-09-08-usulan-multi-lingkup-design.md`

## Global Constraints

- `module_id` tanpa prefiks `eproc-`; Vue hanya `module()` ke modul sendiri.
- SQL SSOT di `docs/database/script/`; agent tidak mengeksekusi mutasi tanpa konfirmasi.
- Pesan error user-facing via `USULAN_MSG` / `errValidate`.
- Tidak mengubah `paket` / `kontrak`.

---

### Task 1: Helper + tes

**Files:**
- Modify: `apps/mod/_shared/eprocUsulanHelpers.ts`
- Create: `apps/mod/_shared/eprocUsulanHelpers.test.ts`
- Modify: `apps/mod/usulan/helpers.test.ts` (re-export coverage)

- [ ] Tes gagal dulu, lalu `computeItemSubtotal`, `sumLingkupHps`, `assertLingkupForSubmit`, `requireHps` menolak ≤ 0.

### Task 2: DDL

**Files:**
- Create: `docs/database/script/082_create_usulan_lingkup_tables.sql`

- [ ] Tabel + indeks + FK cascade + migrasi teks `usulan_ruang_lingkup`.

### Task 3: Service

**Files:**
- Modify: `apps/mod/_shared/eprocUsulanService.ts`

- [ ] replace-set lingkup, recalc HPS, get `lingkup[]`, submit validasi.

### Task 4: UI

**Files:**
- Modify: `apps/mod/usulan-edit/usulan-edit.vue`, `usulan-edit.css`
- Modify: `apps/mod/usulan-view/usulan-view.vue`, `usulan-view.css`

- [ ] Kartu lingkup + tabel rincian; HPS read-only.

### Task 5: Docs

**Files:**
- Modify: `docs/modules/usulan/SPEC.md`, CHANGELOG; usulan-edit; usulan-view
- Modify: `docs/requirement/04-Technical-Specification.md` §6.1
