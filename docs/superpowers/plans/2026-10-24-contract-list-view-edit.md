# Contract CM — list/view/edit + hapus `kontrak` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Standarkan pola modul list / `*-view` / `*-edit` / dialog (rule 28), refactor cluster Contract Management ke acuan `request*`, ganti modul `kontrak` dengan `contract-closure`, dan sediakan preview dokumen inline di detail.

**Architecture:** Rule 28 mengunci pemetaan layar. Service tetap di `_shared`; modul UI tipis. Gelombang 0 = `contract-closure` + hapus `kontrak`; G1 = `contract` list + `contract-view` + `contract-edit` + preview; G2–G3 = sibling sesuai matriks desain.

**Tech Stack:** Vue 3, PrimeVue, FW dispatcher, Knex/Postgres; composable `useContractView` / `useContractEdit` / `useContractClosure`; opsional `AppDocumentPreview`.

**Spec:** `docs/superpowers/specs/2026-10-24-contract-list-view-edit-design.md`  
**Rule:** `.cursor/rules/fw/28_addon_modul-list-view-edit.mdc`

## Global Constraints

- Isolasi modul: Vue hanya `module(MODULE_ID_sendiri, …)`; navigasi `openModule`.
- Acuan UI: `apps/mod/request/`, `request-view/`, `request-edit/` (+ list tokens rule 25).
- Form kompleks = rule 26; dialog input = AppFormDialog (27).
- SQL SSOT `docs/database/script/` nomor **≥ 291**; apply hanya setelah konfirmasi user.
- SPEC + CHANGELOG per `module_id` baru/berubah; grant `developer` penuh.
- Jangan edit snapshot `fw26-postgres-*.sql`.
- Preview: PDF/gambar inline; lainnya unduh.

## File map (ringkas)

| Path | Peran |
|------|--------|
| `.cursor/rules/fw/28_addon_modul-list-view-edit.mdc` | Sudah ada (Task 0 verifikasi) |
| `AGENTS.md` | Rujuk rule 28 |
| `docs/database/script/291_insert_contract-closure_module.sql` | Modul penutupan |
| `docs/database/script/292_retire_kontrak_module.sql` | Cabut RBAC/menu `kontrak`; relink tahap |
| `apps/mod/contract-closure/**` | Pengganti `kontrak` |
| `apps/mod/kontrak/**` | Dihapus setelah migrasi |
| `docs/database/script/293_insert_contract-view_module.sql` | |
| `docs/database/script/294_insert_contract-edit_module.sql` | |
| `apps/mod/contract-view/**`, `contract-edit/**` | |
| `apps/web/.../useContractView.js`, `useContractEdit.js` | |
| `apps/web/.../AppDocumentPreview.vue` (atau setara) | Preview PDF/gambar |
| `295+` | bast-view, vendor-eval-edit, grants |

---

### Task 0: Verifikasi rule 28 + AGENTS

**Files:**
- Verify: `.cursor/rules/fw/28_addon_modul-list-view-edit.mdc`
- Modify: `AGENTS.md` (bullet UI: sebut rule 28 + request/edit)
- Optional: salin ke `.claude/rules/fw/28_addon_modul-list-view-edit.md` agar paralel dengan 27

- [ ] **Step 1:** Pastikan rule 28 ada dan `alwaysApply`/description benar.
- [ ] **Step 2:** Tambah di AGENTS.md setelah bullet rule 26:

```markdown
- **Pola list / view / edit transaksi:** rule **`.cursor/rules/fw/28_addon_modul-list-view-edit.mdc`** — daftar `{id}`, detail `{id}-view`, form kompleks `{id}-edit`, form sederhana = dialog; preview dokumen PDF/gambar di view; acuan `request` / `request-view` / `request-edit`.
```

- [ ] **Step 3:** Commit: `docs(rules): add rule 28 list-view-edit and AGENTS pointer`

---

### Task 1: Modul `contract-closure` (ganti penutupan)

**Files:**
- Create: `apps/mod/contract-closure/**` (port fitur dari `kontrak` kecuali BAST — BAST sudah di `contract-bast`)
- Create: `docs/modules/contract-closure/SPEC.md` + `CHANGELOG.md`
- Create: `docs/database/script/291_insert_contract-closure_module.sql`
- Modify: stage hooks / `md_tahap_module` references yang mengarah `kontrak` untuk po_spk/agreement/kick_off → `contract-closure`
- Modify: deep-link dashboard/paket yang `openModule('kontrak')`

**Interfaces:**
- Actions: port `kontrak_*` relevan dengan nama baru atau tetap action_id domain (`po_spk_upsert`, …) di module_id `contract-closure`
- Tabel tetap `contract`, `po_spk`, `agreement`, `kick_off`, `contract_version`, …

- [ ] **Step 1:** SPEC batas: penutupan saja; pelaksanaan = `contract*`; BAST = `contract-bast`.
- [ ] **Step 2:** Port handler/UI list+detail ringkas dari `kontrak` (layout selaras `request` list).
- [ ] **Step 3:** SQL 291 + grants; **jangan apply** sampai konfirmasi.
- [ ] **Step 4:** Update referensi kode `module('kontrak'` / `module_id: 'kontrak'` untuk penutupan.
- [ ] **Step 5:** Commit: `feat(contract-closure): replace kontrak closure module`

---

### Task 2: Relink tahap + retire modul `kontrak`

**Files:**
- Create: `docs/database/script/292_retire_kontrak_module.sql` — UPDATE `md_tahap_module`; DELETE/disable `fw_group_has_*` + `fw_actions` + `fw_modules` untuk `kontrak` (idempoten, aman bila sudah tidak ada)
- Delete or archive: `apps/mod/kontrak/**`
- Update: `docs/modules/kontrak/SPEC.md` → status Retired + pointer ke `contract-closure` (atau pindah folder docs)
- Update: `docs/plans/14-kontrak.md` / `00-overview.md` / `21-contract-management.md`

- [ ] **Step 1:** Tulis 292; daftar kode tahap yang sebelumnya `kontrak`.
- [ ] **Step 2:** Setelah user apply 291+292: hapus kode `apps/mod/kontrak`.
- [ ] **Step 3:** `rg "kontrak"` di `apps/mod` / composable — bersihkan sisa openModule (kecuali teks bisnis / `jenis_kontrak` / nama tabel historis di komentar seed).
- [ ] **Step 4:** Commit: `chore(kontrak): retire module in favor of contract-closure`

---

### Task 3: `AppDocumentPreview` (reusable)

**Files:**
- Create: `apps/web/resources/js/components/ui/AppDocumentPreview.vue` (+ CSS bila perlu)
- Register di `app.js` jika pola komponen global

**Interfaces:**
- Props: `url`, `fileName`, `mimeOrExt` (opsional)
- Behavior: pdf → iframe; image → img; else unduh CTA

- [ ] **Step 1:** Implement + tes visual manual checklist di report.
- [ ] **Step 2:** Commit: `feat(web): AppDocumentPreview for PDF and images`

---

### Task 4: `contract-view` + list-only `contract`

**Files:**
- Create: `apps/mod/contract-view/**` — port/enrich dari `ContractDetailView` ke layout `request-view` (hero, tab, dokumen+preview, riwayat)
- Create: `apps/web/resources/js/composables/useContractView.js`
- Create: `docs/database/script/293_insert_contract-view_module.sql`
- Modify: `apps/mod/contract/` — hapus detail inline; list pakai `useContractView` / `useContractEdit`
- Update SPEC/CHANGELOG `contract`, buat SPEC `contract-view`

- [ ] **Step 1:** Scaffold view + actions get/document/riwayat (proxy tipis ke service yang sama).
- [ ] **Step 2:** Tab Dokumen: list + `AppDocumentPreview`.
- [ ] **Step 3:** Contract list: klik → view; hilangkan `v-if` detail lokal.
- [ ] **Step 4:** SQL 293; commit: `feat(contract-view): detail hub with document preview`

---

### Task 5: `contract-edit`

**Files:**
- Create: `apps/mod/contract-edit/**` — form meta/setup (rule 26), `form-rules.ts` + tes
- Create: `useContractEdit.js`
- Create: `docs/database/script/294_insert_contract-edit_module.sql`
- Event `fw:contract-saved` → list refresh / buka view

- [ ] **Step 1:** Form sections + ringkasan kelengkapan seperti `request-edit`.
- [ ] **Step 2:** Wire activate/update_meta dari service existing.
- [ ] **Step 3:** SQL 294; commit: `feat(contract-edit): meta setup form tab`

---

### Task 6: Gelombang 2 — progress, payment, bast-view

**Files:**
- Refactor `contract-progress` / `contract-payment` UI ke list + `AppFormDialog` (bila masih monolit)
- Create: `contract-bast-view` + SQL 295; list bast buka view; dialog untuk submit/inspect/finding
- Deep-link dari `contract-view` tabs

- [ ] **Step 1:** Progress/payment: pecah dialog dari page blob; samakan header/filter dengan `request` list.
- [ ] **Step 2:** `contract-bast-view` detail + preview lampiran BAST bila ada URL.
- [ ] **Step 3:** Commits terpisah per modul:  
  `refactor(contract-progress): list and dialogs`  
  `refactor(contract-payment): list and dialogs`  
  `feat(contract-bast-view): bast detail view`

---

### Task 7: Gelombang 3 — warranty dialogs + vendor-eval-edit

**Files:**
- `contract-warranty`: pastikan klaim/retensi = dialog
- Create: `contract-vendor-eval-edit` + SQL 296; list eval membuka edit untuk skor

- [ ] **Step 1:** Warranty UX dialog-only untuk mutasi.
- [ ] **Step 2:** Eval-edit form berbobot (rule 26 subset).
- [ ] **Step 3:** Commit: `feat(contract-vendor-eval-edit): weighted score form`

---

### Task 8: Dokumentasi plans + verifikasi UI

**Files:**
- Update: `docs/plans/21-contract-management.md`, `00-overview.md`, SPEC cluster
- Manual checklist: closure via `contract-closure`; pelaksanaan list→view→edit; preview PDF; tidak ada menu `kontrak`

- [x] **Step 1:** Docs sync.
- [x] **Step 2:** Jalankan tes helper CM yang ada.
- [x] **Step 3:** Commit: `docs(contract): list-view-edit refactor notes`

---

## Urutan apply SQL (setelah konfirmasi tiap batch)

```text
291 contract-closure → 292 retire kontrak
→ 293 contract-view → 294 contract-edit
→ 295 contract-bast-view → 296 contract-vendor-eval-edit
```

## Self-review

| Desain | Task |
|--------|------|
| Rule 28 + AGENTS | 0 |
| Hapus kontrak / contract-closure | 1–2 |
| Preview dokumen | 3–4 |
| contract list/view/edit | 4–5 |
| Gelombang 2–3 | 6–7 |
| Acuan request* layout | 4–7 (setiap UI task) |
