# 18 — Modul `eproc-customer` (Fase 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Master mitra/pelanggan non-vendor, terpisah dari `vendor` (FSD-11.2).

**Architecture:** CRUD pluggable. Flag `customer_enabled`.

**Tech Stack:** Vue CRUD (`dev-ref-customer`), Knex.

## Global Constraints

`00-overview.md`. Jangan reuse tabel `vendor`.

---

### Task 1: SPEC + DDL + modul (Fase 3)

**Files:**
- Create: `docs/modules/eproc-customer/SPEC.md`
- Create: `docs/modules/eproc-customer/CHANGELOG.md`
- Create: `docs/database/script/072_create_customer_tables.sql`
- Create: `docs/database/script/073_insert_eproc-customer_module.sql`
- Create: `apps/mod/eproc-customer/eproc-customer.ts`
- Create: `apps/mod/eproc-customer/eproc-customer.vue`

**Interfaces:**
- Tabel: `customer`.
- Action: `data_list`, `customer_list/get/insert/update/delete`.

- [ ] **Step 1:** SPEC perbedaan vs vendor tender.
- [ ] **Step 2:** SQL + RBAC `admin-sistem`, `developer`.
- [ ] **Step 3:** Handler + UI list/form.
- [ ] **Step 4:** Build + changelog.

### Hubungan modul

- Tidak menulis `vendor`. Integrasi ke FPPMKL/mitra = opsional Fase 3 lanjutan, dokumentasikan di SPEC jika dikerjakan.
