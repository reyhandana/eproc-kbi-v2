# 10 — Modul `eproc-tender`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Sisi interaksi vendor non-harga: portal info paket, undangan vs apply terbuka (filter KBLI), aanwijzing, beauty contest (FSD-5.1, 5.3).

**Architecture:** Query `paket` / `paket_tahap` (baca) + tulis tabel `aanwijzing*`, `beauty_contest`. Stage `aanwijzing` di `eproc-paket` memanggil service lokal atau hanya mengubah status; data meeting hidup di sini.

**Tech Stack:** Vue list+form, Knex.

## Global Constraints

`00-overview.md`. Vendor own-data. Apply terbuka: KBLI paket ∩ KBLI vendor.

---

### Task 1: SPEC + DDL + modul

**Files:**
- Create: `docs/modules/eproc-tender/SPEC.md`
- Create: `docs/modules/eproc-tender/CHANGELOG.md`
- Create: `docs/database/script/045_create_tender_tables.sql`
- Create: `docs/database/script/046_insert_eproc-tender_module.sql`
- Create: `apps/mod/eproc-tender/eproc-tender.ts`
- Create: `apps/mod/eproc-tender/eproc-tender.vue`

**Interfaces:**
- Tabel: `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `beauty_contest`.
- Action: `data_list`, `paket_publik_list` (proxy baca paket published), `undangan_kirim`, `apply_paket`, `aanwijzing_*`, `beauty_contest_*`.
- Undangan terbatas: hanya vendor di `usulan_vendor` / daftar undangan paket.

- [ ] **Step 1:** SPEC flow undangan vs apply + aanwijzing (jadwal, presensi, Q&A, BA).
- [ ] **Step 2:** SQL + RBAC `tim-pengadaan`, `vendor`, `developer`.
- [ ] **Step 3:** Handler; isi `paket_tahap` aanwijzing via update status (jangan panggil `eproc-paket.ts`).
- [ ] **Step 4:** UI internal panitia + tampilan vendor (paket diikuti).
- [ ] **Step 5:** Portal CMS publik memakai `fw-berita` bila cukup; halaman daftar tender vendor di modul ini (bukan site terpisah di MVP).
- [ ] **Step 6:** Build + changelog.

### Hubungan modul

- Baca `paket`, `vendor`, `vendor_detail.vendor_kbli`.
- Beauty contest pluggable — UI boleh ada, skip jika tahap tidak di `metode_tahap`.
