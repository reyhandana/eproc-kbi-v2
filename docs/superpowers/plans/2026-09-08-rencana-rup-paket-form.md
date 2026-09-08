# Form Paket RUP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modul `rencana` menampilkan daftar paket RUP (filter tahun) dan form lima bagian; submit Draft→Dikirim tanpa approval; Final dikunci.

**Architecture:** Satu paket = satu `rencana_item` dengan kolom form A–E. Header `rencana` otomatis per tenant+tahun+tipe. Picklist usulan hanya `rencana_item_status = dikirim`.

**Tech Stack:** PostgreSQL, Knex, Vue 3, PrimeVue (Select, DatePicker, InputNumber, DataTable via AppTable).

**Spec:** `docs/superpowers/specs/2026-09-08-rencana-rup-paket-form-design.md`

## Global Constraints

- `module_id` = `rencana`; Vue hanya `module('rencana', …)`.
- SQL SSOT di `docs/database/script/`; agent tidak mengeksekusi mutasi DB tanpa konfirmasi.
- Pesan error lewat `RENCANA_MSG` / `errValidate` (bukan nama tabel).
- Cara pengadaan = `metode_id` (satu field).
- Tidak menulis status `final` dari pengadaan di tugas ini.
- Tidak drop action `rencana_item_*`.

---

### Task 1: Helper status paket + tes

**Files:**
- Modify: `apps/mod/rencana/helpers.ts`
- Modify: `apps/mod/rencana/helpers.test.ts`

**Interfaces:**
- Produces: `RencanaItemStatus`, `RENCANA_ITEM_STATUSES`, `USULAN_RENCANA_PICKLIST_STATUS`, `assertItemEditable`, `assertItemCanSubmit`, `assertItemCanDelete`, `assertPaguUnlocked`, `assertKirimComplete`, pesan `STATUS_FINAL` / `STATUS_KIRIM` / `STATUS_HAPUS` / `PAGU_LOCKED` / `KIRIM_INCOMPLETE`

- [ ] Tes gagal lalu implementasi: Final tidak editable; Kirim hanya draft; Hapus hanya draft; pagu terkunci bila `saldo !== pagu`; kirim wajib unit + jenis + metode.

Run: `npx tsx --test apps/mod/rencana/helpers.test.ts`

---

### Task 2: DDL + RBAC

**Files:**
- Create: `docs/database/script/085_alter_rencana_item_rup_fields.sql`
- Create: `docs/database/script/086_insert_rencana_rup_actions.sql`

- [ ] ALTER kolom sesuai spec §3.2; CHECK status; FK `md_jenis_pengadaan` / `md_metode` bila tabel ada; migrasi status dari header `aktif` → `dikirim`.
- [ ] Action `rencana_delete`, `rencana_jenis_picklist`, `rencana_metode_picklist`; assign `developer` (semua) + `unit-pemohon` (ketiganya) + `approver` (kedua picklist).

Jangan eksekusi SQL dari agent.

---

### Task 3: Handler `rencana`

**Files:**
- Modify: `apps/mod/rencana/rencana.ts`

**Interfaces:**
- Consumes: helper Task 1; `MD_TABLE` dari `eprocMdHelpers.ts`
- `rencana_list` param: `rencana_tahun`, `keyword`, `page`, `limit` — return item + `rencana_tahun` + nama jenis/metode
- `rencana_get` / `update` / `submit` / `delete` param: `rencana_item_id`
- `rencana_insert` param: `rencana_tahun` + field item; status `draft`; header find-or-create `aktif`

- [ ] Hapus `startApproval` dari `rencana_submit`.
- [ ] Picklist jenis/metode baca `md_*` tenant.
- [ ] `rencana_item_*` tetap ada (kompatibilitas) tetapi tidak dipakai UI.

Run: `npx tsx --test apps/mod/rencana/helpers.test.ts` + `npm run typecheck` bila perlu.

---

### Task 4: Picklist usulan

**Files:**
- Modify: `apps/mod/_shared/eprocUsulanService.ts` (`usulanRencanaItemPicklist`)
- Modify: `apps/mod/rencana/helpers.ts` (ekspor `USULAN_RENCANA_PICKLIST_STATUS` dipakai service)

- [ ] Filter `ri.rencana_item_status = 'dikirim'` (bukan `r.rencana_status = 'aktif'`).
- [ ] Tes: konstanta picklist = `dikirim`.

---

### Task 5: UI list + form A–E

**Files:**
- Modify: `apps/mod/rencana/rencana.vue`
- Modify: `apps/mod/rencana/rencana.css`

- [ ] List: filter tahun, kolom nama/unit/jenis/metode/pagu/status, Tambah, klik → form.
- [ ] Form halaman penuh fieldset A–E; DatePicker; Simpan / Kirim / Hapus sesuai status; Final read-only.
- [ ] Tanpa field “cara” terpisah; metode di bagian D.

---

### Task 6: SPEC + changelog + Tech Spec

**Files:**
- Modify: `docs/modules/rencana/SPEC.md`, `CHANGELOG.md`
- Modify: `docs/modules/usulan/SPEC.md`, `usulan-edit/SPEC.md` (picklist Dikirim) + CHANGELOG singkat
- Modify: `docs/requirement/04-Technical-Specification.md` §6.1 `rencana_item`
- Modify: `docs/superpowers/specs/2026-09-08-rencana-rup-paket-form-design.md` status → Approved / Implemented

- [ ] Flow tanpa approval; action baru; kolom DB; bukan tanggung jawab: writer Final.
