# 16 — Modul `eproc-laporan`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Rekap operasional (usulan, pengadaan, vendor, metode×jenis, kinerja, helpdesk) + ekspor Excel/PDF sederhana.

**Architecture:** Read-only. Query di handler modul ini. Filter periode/unit/metode.

**Tech Stack:** Vue list + export (pola existing FW bila ada; jangan library baru tanpa izin).

## Global Constraints

`00-overview.md`. Group `executive`, `tim-pengadaan`, `developer`.

---

### Task 1: SPEC + modul

**Files:**
- Create: `docs/modules/eproc-laporan/SPEC.md`
- Create: `docs/modules/eproc-laporan/CHANGELOG.md`
- Create: `docs/database/script/056_insert_eproc-laporan_module.sql`
- Create: `apps/mod/eproc-laporan/eproc-laporan.ts`
- Create: `apps/mod/eproc-laporan/eproc-laporan.vue`

**Interfaces:**
- Action: `data_list`, `lap_usulan`, `lap_pengadaan`, `lap_vendor`, `lap_metode_jenis`, `lap_kontrak`, `lap_kinerja`, `lap_helpdesk`, `lap_export`.
- Tidak ada tabel milik (kecuali nanti cache — jangan di MVP).

- [ ] **Step 1:** SPEC daftar rekap = PRD 5.7 / FSD-10.10.
- [ ] **Step 2:** RBAC + handler filter `tenant_id` + rentang tanggal.
- [ ] **Step 3:** UI pilih jenis laporan + `DataTable`; export CSV dulu (Excel/PDF Fase 2 bila belum ada util FW).
- [ ] **Step 4:** Build + changelog.

### Hubungan modul

- Read-only ke seluruh domain.
- Kandidat (rekap batal, lumpsum) jangan di MVP.
