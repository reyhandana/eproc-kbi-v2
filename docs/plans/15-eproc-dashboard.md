# 15 — Modul `eproc-dashboard`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Dashboard Procurement, Vendor, User/PIC, Executive, plus kotak Pending Approval lintas dokumen (FSD-10).

**Architecture:** Satu `module_id` dashboard. Query agregat Knex di handler sendiri (baca tabel modul lain). UI mengikuti `dev-ref-dashboard-customer` + `fw-dashboard-data-source` (live, bukan dummy).

**Tech Stack:** Vue dashboard, Knex.

## Global Constraints

`00-overview.md`. Jangan `module('eproc-paket')` dari Vue. Pending approval baca `approval_tugas`.

---

### Task 1: SPEC + registrasi + modul

**Files:**
- Create: `docs/modules/eproc-dashboard/SPEC.md`
- Create: `docs/modules/eproc-dashboard/CHANGELOG.md`
- Create: `docs/database/script/055_insert_eproc-dashboard_module.sql` (tanpa tabel milik; hanya RBAC)
- Create: `apps/mod/eproc-dashboard/eproc-dashboard.ts`
- Create: `apps/mod/eproc-dashboard/eproc-dashboard.vue`

**Interfaces:**
- Action: `data_list`, `dash_procurement`, `dash_vendor`, `dash_user`, `dash_executive`, `dash_pending_approval`.
- KPI wajib MVP: jumlah paket per status, overdue tahap, nilai berjalan, pending approval count; vendor: status verifikasi, partisipasi.

- [ ] **Step 1:** SPEC widget per persona + sumber tabel.
- [ ] **Step 2:** RBAC: semua group bisnis relevan; `vendor` hanya `dash_vendor` own-data; `executive` dapat `dash_executive`.
- [ ] **Step 3:** Handler agregat scoped `tenant_id`.
- [ ] **Step 4:** UI kartu + chart mengikuti ref dashboard; `useFwDashboardSource` live.
- [ ] **Step 5:** Pending Approval list → deep-link path modul sumber (bukan panggil API modul lain dari Vue; buka route/menu FW).
- [ ] **Step 6:** Build + changelog.

### Hubungan modul

- Baca hampir semua tabel transaksi (read-only).
- Bukan tempat mutate paket/kontrak.
