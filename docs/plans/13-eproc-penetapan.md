# 13 — Modul `eproc-penetapan`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Rekomendasi & penetapan pemenang berdasarkan snapshot `evaluasi_hasil`, plus Assign PIC (FSD-6).

**Architecture:** Baca ranking; tulis `penetapan` + `pic`. Approval penetapan opsional (flag tenant / Fase 2).

**Tech Stack:** Vue, Knex, `eprocApproval`.

## Global Constraints

`00-overview.md`. Penetapan tidak otomatis dari harga lelang. `log=1` pada action tetapkan.

---

### Task 1: SPEC + DDL + modul

**Files:**
- Create: `docs/modules/eproc-penetapan/SPEC.md`
- Create: `docs/modules/eproc-penetapan/CHANGELOG.md`
- Create: `docs/database/script/051_create_penetapan_tables.sql`
- Create: `docs/database/script/052_insert_eproc-penetapan_module.sql`
- Create: `apps/mod/eproc-penetapan/eproc-penetapan.ts`
- Create: `apps/mod/eproc-penetapan/eproc-penetapan.vue`

**Interfaces:**
- Tabel: `penetapan`, `pic`.
- Action: `data_list`, `penetapan_rekomendasi`, `penetapan_tetapkan`, `pic_assign`.
- `penetapan_tetapkan` wajib ada `evaluasi_hasil` untuk paket; simpan `penetapan_dasar_ranking`.

- [ ] **Step 1:** SPEC flow rekomendasi → (approval) → ditetapkan → assign PIC.
- [ ] **Step 2:** SQL + RBAC `tim-pengadaan`, `approver`, `developer`.
- [ ] **Step 3:** Handler + notifikasi pemenang (internal); vendor lihat pengumuman via tender/dashboard.
- [ ] **Step 4:** UI bandingkan ranking + form PIC.
- [ ] **Step 5:** Build + changelog.

### Hubungan modul

- Baca `evaluasi_hasil`, `paket`.
- `eproc-kontrak` baca `penetapan` berstatus ditetapkan.
