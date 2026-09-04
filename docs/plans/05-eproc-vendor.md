# 05 — Modul `eproc-vendor`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Registrasi & profil vendor, verifikasi (3 model), blacklist, penilaian kinerja, helpdesk — aktif sejak MVP (PRD 5.1, FSD-9).

**Architecture:** Satu `module_id`. User vendor = `fw_users` + group `vendor` + baris `vendor` + `vendor_user` dalam **satu transaksi**. Own-data: resolve `vendor_id` dari `ctx` + `vendor_user`, jangan percaya `vendor_id` dari client.

**Tech Stack:** Vue CRUD + form wizard registrasi; Knex transaction.

## Global Constraints

`00-overview.md`. Tech Spec §6.2.1, §7.1. Action sensitif `vendor_verify`, `vendor_blacklist` → `log=1`.

---

### Task 1: SPEC + DDL

**Files:**
- Create: `docs/modules/eproc-vendor/SPEC.md`
- Create: `docs/modules/eproc-vendor/CHANGELOG.md`
- Create: `docs/database/script/034_create_vendor_tables.sql`
- Create: `docs/database/script/035_insert_eproc-vendor_module.sql`

**Interfaces:**
- Tabel: `vendor`, `vendor_detail`, `vendor_user`, `vendor_dokumen`, `vendor_verifikasi`, `vendor_blacklist`, `vendor_skor`, `vendor_tiket`, `vendor_riwayat`.
- Status vendor: `draft | pending | active | rejected | blacklisted | deactivated`.

- [ ] **Step 1:** SPEC lengkap (flow registrasi, 3 model verifikasi dari `loadFlags().verification_model`, kinerja, helpdesk, hubungan ke paket/usulan).
- [ ] **Step 2:** SQL + unique `(vendor_id, user_id)` di `vendor_user`.
- [ ] **Step 3:** RBAC sesuai Tech Spec §7.1.

### Task 2: Handler + UI internal

**Files:**
- Create: `apps/mod/eproc-vendor/eproc-vendor.ts`
- Create: `apps/mod/eproc-vendor/eproc-vendor.vue`
- Create: `apps/mod/eproc-vendor/helpers.ts`

**Interfaces:**
- `resolveVendorId(knex, userId): string | null`
- Action: `data_list`, `vendor_list`, `vendor_get`, `vendor_insert`, `vendor_update`, `vendor_verify`, `vendor_blacklist`, `vendor_skor_submit`, `vendor_tiket_create`, `vendor_tiket_resolve`.
- `vendor_update` ditolak jika vendor punya `paket` berstatus berjalan (kunci data administrasi — FSD-9.1).

- [ ] **Step 1:** `vendor_insert` transaksi: insert `fw_users` (group vendor) + `vendor` + `vendor_user`.
- [ ] **Step 2:** Cabang verifikasi sesuai flag; MVP implement `drt_simple` penuh; model lain return pesan "model belum aktif" atau alur setara draft→active.
- [ ] **Step 3:** UI list + detail + tab Dokumen / Verifikasi / Blacklist / Kinerja / Helpdesk.
- [ ] **Step 4:** Build, uji own-data (vendor A tidak lihat vendor B), changelog.

### Hubungan modul

| Modul | Hubungan |
|-------|----------|
| `eproc-usulan` | baca `vendor` untuk undangan |
| `eproc-tender` / `eproc-bidding` | resolve `vendor_user` |
| `eproc-kontrak` | pemenang → `vendor_id` |
| `fw-notifikasi` | status verifikasi, tiket |

**Bukan tanggung jawab:** undangan paket, submit harga, evaluasi.
