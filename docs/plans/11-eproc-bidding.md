# 11 — Modul `eproc-bidding`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Mesin ronde e-Bidding dinamis (FSD-5.2). Reverse Auction (FSD-5.7) **Fase 3** — tabel boleh dibuat, handler lelang stub.

**Architecture:** Tim pengadaan konfigurasi `bidding_ronde` per `paket_tahap` bidding. Vendor submit sealed. Validasi ceiling & wajib-perbaikan-harga **di handler**, bukan hanya UI.

**Tech Stack:** Vue, Knex. Lelang realtime Fase 3 (polling/`fw` hub bila ada).

## Global Constraints

`00-overview.md`. Tech Spec §7.2. Own-data vendor. Jangan hardcode jumlah/label ronde.

---

### Task 1: SPEC + DDL

**Files:**
- Create: `docs/modules/eproc-bidding/SPEC.md`
- Create: `docs/modules/eproc-bidding/CHANGELOG.md`
- Create: `docs/database/script/047_create_bidding_tables.sql`
- Create: `docs/database/script/048_insert_eproc-bidding_module.sql`

**Interfaces:**
- Tabel: `bidding_ronde`, `bidding_ronde_peserta`, `bidding_submission`, `bidding_submission_dokumen`, `lelang`, `lelang_bid` (`bidding_tipe_ronde` sudah di plan 03).
- Action MVP: `bidding_ronde_konfigurasi/buka/tutup`, `bidding_ronde_peserta_filter`, `bidding_submission_submit`, `bidding_submission_buka` (panitia setelah tutup).
- Fase 3: `lelang_*` sesuai §7.2.

- [ ] **Step 1:** SPEC tiga contoh konfigurasi (1 ronde harga; dua amplop; RFI–RFP–RFQ–BAFO) sebagai ilustrasi, bukan enum.
- [ ] **Step 2:** SQL + RBAC.

### Task 2: Handler + UI

**Files:**
- Create: `apps/mod/eproc-bidding/eproc-bidding.ts`
- Create: `apps/mod/eproc-bidding/eproc-bidding.vue`
- Modify: `apps/mod/eproc-paket/stages/bidding/*` — `onOpen`/`validateCanClose` cek semua ronde `closed`.

**Interfaces:**
- Validasi submit:
  1. User ∈ peserta ronde `included`.
  2. Jendela waktu ronde `ongoing`.
  3. Jika `ceiling_otomatis`: harga ≤ min harga ronde sebelumnya.
  4. Jika `wajib_perbaikan_harga`: harga < harga sendiri ronde sebelumnya.
  5. Harga disimpan sealed (`bidding_submission_disegel=true`) sampai ronde ditutup.
- Ronde berikutnya hanya setelah sebelumnya `closed`; boleh tambah ronde baru selama ronde berikutnya belum `open`.

- [ ] **Step 1:** Handler konfigurasi + submit + unseal on close.
- [ ] **Step 2:** UI panitia (kelola ronde) + UI vendor (form submit).
- [ ] **Step 3:** Stub `lelang_*` → `ERR_VALIDATE_422` "Lelang belum aktif (Fase 3)" kecuali user mengerjakan Fase 3.
- [ ] **Step 4:** Build + changelog.

### Hubungan modul

- Baca `paket_tahap`, `vendor_user`.
- Hasil ronde dibaca `eproc-evaluasi` (`bidding_submission_harga`, `bidding_submission_tkdn`).
