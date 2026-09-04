# 04 — Modul `eproc-config-engine`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Menyimpan `TenantConfig` per tenant (jenis rencana, bentuk usulan, model verifikasi vendor, pola penutupan kontrak, flag tahap) tanpa mengubah kode.

**Architecture:** Satu baris (atau JSONB) `tenant_config` per `tenant_id`. `eprocFlags.loadFlags` (plan 01) membaca tabel ini.

**Tech Stack:** Vue CRUD, Knex.

## Global Constraints

`00-overview.md`. Hanya `admin-sistem` + `developer` yang mutate.

---

### Task 1: SPEC + DDL + modul

**Files:**
- Create: `docs/modules/eproc-config-engine/SPEC.md`
- Create: `docs/modules/eproc-config-engine/CHANGELOG.md`
- Create: `docs/database/script/032_create_tenant_config.sql`
- Create: `docs/database/script/033_insert_eproc-config-engine_module.sql`
- Create: `apps/mod/eproc-config-engine/eproc-config-engine.ts`
- Create: `apps/mod/eproc-config-engine/eproc-config-engine.vue`

**Interfaces:**
- Tabel `tenant_config`: `tenant_config_id`, `tenant_id` UNIQUE, `tenant_config_json` JSONB (bentuk `EprocFlags` + ekstensi), audit columns.
- Action: `data_list`, `config_get`, `config_update`.
- Produces: `loadFlags(knex, tenantId)` di `_shared/eprocFlags.ts` baca baris ini; fallback `defaultFlags()`.

- [ ] **Step 1:** SPEC — flow onboarding tenant = isi form konfigurasi.
- [ ] **Step 2:** SQL + RBAC (`admin-sistem`, `developer`).
- [ ] **Step 3:** Handler get/update; tolak JSON yang gagal validasi enum `EprocFlags`.
- [ ] **Step 4:** UI form grouped (Rencana, Usulan, Vendor, Kontrak, Evaluasi).
- [ ] **Step 5:** Hubungkan `eprocFlags.ts` ke tabel ini.
- [ ] **Step 6:** Build + changelog.

### Hubungan modul

- **Dibaca oleh:** semua handler eproc via `loadFlags`.
- **Bukan:** mengedit master metode (itu `eproc-master-data`).
