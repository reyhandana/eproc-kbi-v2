# 15 — Modul `dashboard-procurement`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Dashboard Procurement, Vendor, User/PIC, Executive, plus kotak Pending Approval lintas dokumen (FSD-10).

**Architecture:** Satu `module_id` **`dashboard-procurement`** (bukan `dashboard` — bentrok dengan welcome FW). Query agregat Knex di handler sendiri (baca tabel modul lain). UI mengikuti `dev-ref-dashboard-customer` + `fw-dashboard-data-source` (default **live**).

**Tech Stack:** Vue dashboard, Knex.

## Global Constraints

`00-overview.md`. Jangan `module('paket')` dari Vue. Pending approval baca `approval_tugas`. Deep-link `/m/{module_sumber}`.

---

### Task 1: SPEC + registrasi + modul

**Files:**
- Create: `docs/modules/dashboard-procurement/SPEC.md`
- Create: `docs/modules/dashboard-procurement/CHANGELOG.md`
- Create: `docs/database/script/056_insert_dashboard-procurement_module.sql` (tanpa tabel milik; hanya RBAC)
- Create: `apps/mod/dashboard-procurement/` (handler, Vue, live/dummy services)

**Interfaces:**
- Action: `data_list`, `dash_procurement`, `dash_vendor`, `dash_user`, `dash_executive`, `dash_pending_approval`.
- KPI wajib MVP: jumlah paket per status, overdue tahap, nilai berjalan, pending approval count; vendor: status verifikasi, partisipasi.

- [x] **Step 1:** SPEC widget per persona + sumber tabel.
- [x] **Step 2:** RBAC: group bisnis relevan; `vendor` hanya `dash_vendor` own-data; `executive` dapat `dash_executive`.
- [x] **Step 3:** Handler agregat scoped `tenant_id`.
- [x] **Step 4:** UI kartu + chart mengikuti ref dashboard; `useFwDashboardSource` live.
- [x] **Step 5:** Pending Approval list → deep-link `/m/{module}`.
- [x] **Step 6:** Build + changelog + apply `056`.

### Hubungan modul

- Baca hampir semua tabel transaksi (read-only).
- Bukan tempat mutate paket/kontrak.
- Modul FW `dashboard` (welcome) **tidak** diganti.
