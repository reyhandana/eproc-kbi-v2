# 07 — Modul `eproc-prakondisi`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Izin Prinsip dan Persetujuan Anggaran sebagai dua kapabilitas on/off independen (FSD-2.2, FSD-2.3). **Fase 2** — kerangka tabel boleh dibuat di MVP bila usulan perlu FK nullable.

**Architecture:** Dua entitas (`prinsip`, `anggaran`) satu modul. Approval lewat `eprocApproval`.

**Tech Stack:** Vue CRUD, Knex, `_shared/eprocApproval`.

## Global Constraints

`00-overview.md`. Flag: `tenant_config_json.prinsip_enabled`, `anggaran_enabled`.

---

### Task 1: SPEC + DDL + modul (Fase 2)

**Files:**
- Create: `docs/modules/eproc-prakondisi/SPEC.md`
- Create: `docs/modules/eproc-prakondisi/CHANGELOG.md`
- Create: `docs/database/script/038_create_prakondisi_tables.sql`
- Create: `docs/database/script/039_insert_eproc-prakondisi_module.sql`
- Create: `apps/mod/eproc-prakondisi/eproc-prakondisi.ts`
- Create: `apps/mod/eproc-prakondisi/eproc-prakondisi.vue`

**Interfaces:**
- Tabel: `prinsip`, `prinsip_dokumen`, `anggaran`, `anggaran_dokumen`.
- Status: `draft → koreksi → ditandatangani | rejected`.
- Action: `prinsip_*`, `anggaran_*`, `prinsip_submit`, `anggaran_submit`.

- [ ] **Step 1:** SPEC dua flow terpisah.
- [ ] **Step 2:** SQL + RBAC `unit-pemohon`, `approver`, `developer`.
- [ ] **Step 3:** Handler + `startApproval` tipe `prinsip` / `anggaran`.
- [ ] **Step 4:** UI dua tab.
- [ ] **Step 5:** Usulan (plan 08) hanya mewajibkan FK bila flag on.

### Hubungan modul

- Usulan boleh merujuk `prinsip_id` / `anggaran_id` nullable.
- Bukan pengganti usulan.
