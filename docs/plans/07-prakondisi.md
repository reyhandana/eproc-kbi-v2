# 07 — Modul `prakondisi`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Izin Prinsip dan Persetujuan Anggaran sebagai dua kapabilitas on/off independen (FSD-2.2, FSD-2.3). **Fase 2** — kerangka tabel boleh dibuat di MVP bila usulan perlu FK nullable.

**Architecture:** Dua entitas (`prinsip`, `anggaran`) satu modul. Approval lewat `eprocApproval`.

**Tech Stack:** Vue CRUD, Knex, `_shared/eprocApproval`.

## Global Constraints

`00-overview.md`. Flag: `tenant_config_json.prinsip_enabled`, `anggaran_enabled`.

---

### Task 1: SPEC + DDL + modul (Fase 2)

**Files:**
- Create: `docs/modules/prakondisi/SPEC.md`
- Create: `docs/modules/prakondisi/CHANGELOG.md`
- Create: `docs/database/script/038_create_prakondisi_tables.sql`
- Create: `docs/database/script/039_insert_prakondisi_module.sql`
- Create: `apps/mod/prakondisi/prakondisi.ts`
- Create: `apps/mod/prakondisi/prakondisi.vue`

**Interfaces:**
- Tabel: `prinsip`, `prinsip_dokumen`, `anggaran`, `anggaran_dokumen`.
- Status: `draft → koreksi → menunggu_approval → ditandatangani | rejected`.
- Action: `prinsip_*`, `anggaran_*`, `prinsip_submit`, `anggaran_submit`.
- Flag: `prinsip_enabled` / `anggaran_enabled` di `eprocFlags` + UI config-engine.

- [x] **Step 1:** SPEC dua flow terpisah.
- [x] **Step 2:** SQL + RBAC `unit-pemohon`, `approver`, `developer` (apply `038`+`039` setelah konfirmasi).
- [x] **Step 3:** Handler + `startApproval` tipe `prinsip` / `anggaran`.
- [x] **Step 4:** UI dua tab.
- [x] **Step 5:** Usulan mewajibkan FK bila flag on (+ verify status ditandatangani saat submit).

### Hubungan modul

- Usulan boleh merujuk `prinsip_id` / `anggaran_id` nullable.
- Bukan pengganti usulan.
