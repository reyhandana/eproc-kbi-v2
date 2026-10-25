# Contract Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun cluster modul Contract Management (pasca tanda tangan): rename `kontrak`→`contract`, pecah BAST ke `contract-bast`, lalu progres / termin-tagihan / garansi / evaluasi / dashboard sesuai requirement.

**Architecture:** Beberapa `module_id` UI berbagi tabel domain `contract*` + `bast` diperluas; logika di `apps/mod/_shared/eprocContract*.ts` / `eprocBast*.ts`; handler tipis + RBAC. Modul `kontrak` tetap penutupan pengadaan (PO/SPK/Agreement) tanpa BAST. Pembayaran aktual = sinkron keuangan (`external_transaction_id`).

**Tech Stack:** FW-Integra (Vue 3, PrimeVue, Fastify, Knex, PostgreSQL), `eprocAudit` / `eprocNotify`, UI rule 25/26, dashboard rule 13.

**Spec:** `docs/superpowers/specs/2026-10-23-contract-management-design.md`  
**Requirement:** `docs/requirement/contract_management.md`

## Global Constraints

- `module_id` tanpa prefiks `eproc-`; folder = `{id}.ts` = `{id}.vue`.
- Vue hanya `module(MODULE_ID_sendiri, …)`; deep-link antar modul via `openModule`.
- SQL SSOT `docs/database/script/` nomor **≥ 276**; header `DB_PG_SCHEMA`; idempoten; eksekusi hanya setelah konfirmasi user (target + nama skrip).
- SPEC + CHANGELOG wajib per `module_id` baru/berubah (`22_addon_eproc-module-spec`).
- Assign RBAC: **`developer` penuh** + grup bisnis; akses sensitif filter per kontrak/unit/penugasan di service.
- Keuangan angka `NUMERIC(18,2)`; progres resmi = terverifikasi; progres ≠ BAST ≠ bayar.
- Pesan user-facing: `fwUserFacingErrors` / `formatUserFacingError`.
- Jangan edit snapshot `docs/database/fw26-postgres-*.sql`.
- Grup existing: reuse `tim-pengadaan`, `vendor`, `pemeriksa-bast`, `keu`, `tim-pemeriksa`, `executive`, `legal`; tambah `contract-owner`, `pengawas-teknis`, `penilai-vendor` bila belum ada.

## File map (ringkas)

| Path | Peran |
|------|--------|
| `docs/database/script/276_rename_kontrak_to_contract.sql` | Rename tabel/kolom/FK |
| `docs/database/script/277_contract_execution_ddl.sql` | Kolom pelaksanaan + tabel MVP |
| `docs/database/script/278_insert_contract_cm_groups.sql` | Grup baru CM |
| `docs/database/script/279_insert_contract-bast_module.sql` | Modul + actions `contract-bast` + relink tahap |
| `docs/database/script/280_insert_contract_module.sql` | Modul `contract` |
| `docs/database/script/281_insert_contract-progress_module.sql` | Modul progress |
| `docs/database/script/282_insert_contract-payment_module.sql` | Modul payment |
| `docs/database/script/283_*` … | Warranty, vendor-eval, dashboard, amend DDL (F2/F3) |
| `apps/mod/_shared/eprocContractHelpers.ts` (+ test) | Status, bobot, sort, akses |
| `apps/mod/_shared/eprocContractService.ts` | Header contract |
| `apps/mod/_shared/eprocContractProgressService.ts` | Milestone / laporan / verifikasi |
| `apps/mod/_shared/eprocContractPaymentService.ts` | Termin / tagihan / sync bayar |
| `apps/mod/_shared/eprocBastService.ts` (+ helpers/test) | Handover + BAST |
| `apps/mod/kontrak/**` | Refactor: tabel `contract*`, hapus UI/aksi BAST |
| `apps/mod/contract*/**` | Modul cluster CM |
| `docs/modules/{contract,contract-*,kontrak}/` | SPEC + CHANGELOG |
| `docs/plans/21-contract-management.md` | Index plan domain (opsional, taut ke file ini) |

---

# FASE 0 — Fondasi rename + pecah BAST

### Task 0.1: SPEC fondasi + inventory referensi `kontrak`

**Files:**
- Create: `docs/modules/contract/SPEC.md` (stub tujuan + batas vs `kontrak`)
- Create: `docs/modules/contract/CHANGELOG.md`
- Modify: `docs/modules/kontrak/SPEC.md` (BAST keluar; tabel → `contract`)
- Modify: `docs/modules/kontrak/CHANGELOG.md`

**Interfaces:**
- Produces: daftar path yang masih merujuk `kontrak` / `kontrak_id` (hasil inventory).

- [ ] **Step 1:** Jalankan inventory:

```bash
rg -l 'kontrak_id|\.from\([\'\"]kontrak|kontrak_versi|bast_submit|bast_approve' apps/mod docs/database/script --glob '!**/node_modules/**'
```

- [ ] **Step 2:** Tulis SPEC `contract` (tujuan hub pelaksanaan) + update SPEC `kontrak` (tanpa BAST; baca/tulis `contract`).
- [ ] **Step 3:** Commit: `docs(contract): SPEC fondasi CM dan batas modul kontrak`

---

### Task 0.2: Skrip rename `kontrak` → `contract`

**Files:**
- Create: `docs/database/script/276_rename_kontrak_to_contract.sql`

**Interfaces:**
- Produces: tabel `contract`, `contract_version`, `contract_legal`; kolom `contract_id` di `po_spk`, `agreement`, `bast`, `kick_off`; status mapped (`berjalan`→`active`, `selesai`→`completed`, `dibatalkan`→`cancelled`).

- [ ] **Step 1:** Tulis skrip DO $$ dengan `v_schema` dari `app.schema` / default `eproc`, pola idempoten:
  - `ALTER TABLE … RENAME TO contract` jika `kontrak` ada dan `contract` belum.
  - Rename PK/kolom `kontrak_*` → `contract_*` (termasuk `kontrak_id` → `contract_id`).
  - Rename `kontrak_versi` → `contract_version`, `kontrak_legal` → `contract_legal`.
  - Rename FK columns di anak: `kontrak_id` → `contract_id`.
  - Update constraint/index names agar tidak menyesatkan.
  - `UPDATE contract SET contract_status = …` mapping status.
- [ ] **Step 2:** Tampilkan target dari `apps/api/.env` (`DB_HOST`, `DB_DATABASE`, `DB_PG_SCHEMA`) + path skrip; **tunggu konfirmasi user**.
- [ ] **Step 3:** Setelah “ya”: `bash ./script/run-pg-sql.sh docs/database/script/276_rename_kontrak_to_contract.sql`
- [ ] **Step 4:** Verifikasi:

```bash
# contoh introspeksi (baca-only)
psql … -c "\dt ${DB_PG_SCHEMA}.contract*"
psql … -c "SELECT column_name FROM information_schema.columns WHERE table_schema='…' AND table_name='bast';"
```

- [ ] **Step 5:** Commit: `chore(db): rename kontrak tables to contract`

---

### Task 0.3: Refactor kode ke tabel `contract*` (tanpa fitur CM baru)

**Files:**
- Modify: semua hasil inventory Task 0.1 di `apps/mod/**` (minimal `kontrak/`, `_shared` bila ada, `procurement-process`, `dashboard-*`, `laporan`, seed-related helpers)
- Modify: seed scripts yang masih INSERT ke `kontrak` hanya jika perlu kompatibilitas runtime baru (skrip historis boleh dibiarkan; skrip yang masih dijalankan ulang harus di-update atau diganti skrip baru)

**Interfaces:**
- Consumes: skema Task 0.2
- Produces: handler/Vue `kontrak` memakai `contract_id`, `contract_nomor`, …; API payload boleh alias sementara `kontrak_id` → normalisasi di service (hindari breaking UI setengah jalan: pilih **satu** — ganti ke `contract_id` end-to-end di modul `kontrak`)

- [ ] **Step 1:** Update query Knex: `.from('contract')`, select/where `contract_id`.
- [ ] **Step 2:** Update Vue `kontrak` field names + action payloads.
- [ ] **Step 3:** `npm run server:build` dan smoke: list/get/insert kontrak.
- [ ] **Step 4:** Commit: `refactor(kontrak): use contract table and column names`

---

### Task 0.4: Grup RBAC CM + perluasan `bast` + DDL pelaksanaan inti

**Files:**
- Create: `docs/database/script/277_contract_execution_ddl.sql`
- Create: `docs/database/script/278_insert_contract_cm_groups.sql`
- Create: `apps/mod/_shared/eprocContractHelpers.ts`
- Create: `apps/mod/_shared/eprocContractHelpers.test.ts`

**Interfaces:**
- Produces groups: `contract-owner`, `pengawas-teknis`, `penilai-vendor` (ON CONFLICT DO NOTHING).
- Produces columns on `contract`: `contract_title`, `contract_type`, `owner_unit_id`, `pic_user_id`, `progress_method`, `payment_method`, `initial_value`, `current_value`, …
- Produces columns on `bast`: `bast_jenis` DEFAULT `'closure'`, `bast_lingkup`, `bast_nomor`, `handover_request_id` NULL
- Produces tables F1: `contract_item`, `contract_milestone`, `progress_report`, `progress_verification`, `contract_payment_term`, `payment_term_requirement`, `payment_request`, `payment_transaction`, `handover_request`, `handover_item`, `handover_inspection`, `inspection_finding`, `contract_document`
- Helper: `mapLegacyContractStatus`, `assertMilestoneWeightsSum100`, `canVendorAccessContract(userId, contractId)` (signature di tes)

- [ ] **Step 1:** Tulis tes helper gagal dulu (bobot ≠ 100 → error user-facing; mapping status).
- [ ] **Step 2:** Implement helper minimal.
- [ ] **Step 3:** Jalankan: `npm run test -- eprocContractHelpers` (atau path tes API yang dipakai repo). Expected: PASS.
- [ ] **Step 4:** Tulis SQL 277 + 278; konfirmasi user → apply.
- [ ] **Step 5:** Commit: `feat(contract): execution DDL, CM groups, helpers`

---

### Task 0.5: Modul `contract-bast` + pindah aksi BAST dari `kontrak`

**Files:**
- Create: `apps/mod/_shared/eprocBastHelpers.ts` (+ test)
- Create: `apps/mod/_shared/eprocBastService.ts`
- Create: `apps/mod/contract-bast/contract-bast.ts`
- Create: `apps/mod/contract-bast/contract-bast.vue`
- Create: `apps/mod/contract-bast/contract-bast.css`
- Create: `docs/modules/contract-bast/SPEC.md` + `CHANGELOG.md`
- Create: `docs/database/script/279_insert_contract-bast_module.sql`
- Modify: `apps/mod/kontrak/kontrak.ts` / `.vue` — hapus `bast_submit` / `bast_approve` / `bast_reject` dari UI & dispatch (atau deprecate → forward error “pakai contract-bast”)
- Modify: `docs/database/script` relink — di 279: `UPDATE md_tahap_module SET module_id = 'contract-bast' WHERE … tahap BAST`; revoke/insert `fw_actions` BAST di modul baru; grant `developer` + `pemeriksa-bast` + `tim-pengadaan` + `vendor` (submit own)

**Interfaces:**
- Produces actions (contoh): `data_list`, `bast_list`, `bast_get`, `bast_submit`, `bast_approve`, `bast_reject`, `handover_submit`, `handover_inspect`, `finding_upsert`
- Service: `bastSubmit({ contract_id, bast_jenis, … })`, `bastDecide({ bast_id, decision, note })`

- [ ] **Step 1:** SPEC `contract-bast` + ekstrak logika BAST dari `kontrak.ts` ke `eprocBastService`.
- [ ] **Step 2:** Handler + Vue list/detail minimal (filter `contract_id`, status, jenis).
- [ ] **Step 3:** SQL 279 registrasi + relink tahap; konfirmasi → apply; restart API / login ulang.
- [ ] **Step 4:** Hapus jalur BAST dari UI `kontrak`; update SPEC/CHANGELOG `kontrak`.
- [ ] **Step 5:** Uji: submit/approve BAST lewat `contract-bast`; tahap paket “Buka” mengarah modul baru.
- [ ] **Step 6:** Commit: `feat(contract-bast): split BAST from kontrak module`

---

# FASE 1 — MVP pelaksanaan

### Task 1.1: Service + modul `contract` (list / detail hub)

**Files:**
- Create: `apps/mod/_shared/eprocContractService.ts`
- Create: `apps/mod/contract/contract.ts` / `.vue` / `.css`
- Create: `apps/mod/contract/components/ContractListView.vue`
- Create: `apps/mod/contract/components/ContractDetailView.vue`
- Create: `apps/mod/contract/components/contractStatus.js`
- Create: `apps/mod/contract/helpers.ts` (+ test bila ada pure fn lokal)
- Create: `docs/database/script/280_insert_contract_module.sql`
- Update: `docs/modules/contract/SPEC.md` + `CHANGELOG.md`

**Interfaces:**
- Actions: `data_list`, `contract_list`, `contract_get`, `contract_activate`, `contract_update_meta`, picklist vendor/unit
- `contract_list` → `listResponse` + `summary` (status_counts, total nilai) mengikuti filter kecuali status
- `contract_get` → header + KPI ringkas (progres terverifikasi, tertagih/disetujui/dibayar stub 0 dulu) + dokumen + aktivitas

- [ ] **Step 1:** Implement service list/get/activate dengan filter tenant + RBAC own-data vendor.
- [ ] **Step 2:** UI list (rule 25: filter, tabel lazy, status tag) + detail hero + tab Ringkasan + placeholder tab lain + deep-link.
- [ ] **Step 3:** SQL 280 + grants; konfirmasi → apply.
- [ ] **Step 4:** Commit: `feat(contract): list and detail hub module`

---

### Task 1.2: `contract-progress` — milestone + laporan + verifikasi

**Files:**
- Create: `apps/mod/_shared/eprocContractProgressService.ts`
- Create: `apps/mod/_shared/eprocContractProgressHelpers.ts` (+ test)
- Create: `apps/mod/contract-progress/**` (ts/vue/css/components)
- Create: `docs/modules/contract-progress/SPEC.md` + `CHANGELOG.md`
- Create: `docs/database/script/281_insert_contract-progress_module.sql`

**Interfaces:**
- Actions: `milestone_list`, `milestone_upsert`, `milestone_reorder_weights`, `progress_submit`, `progress_verify`, `progress_list`
- Aturan: bobot aktif = 100%; kumulatif ≤ 100%; edit approved → versi baru; verifikasi menulis `progress_verification` + update status milestone/laporan
- Status: sesuai requirement §6.4

- [ ] **Step 1:** Tes: `assertMilestoneWeightsSum100([{weight:40},{weight:60}])` ok; `90+20` throw.
- [ ] **Step 2:** Service + handler + UI (setup milestone, form laporan vendor, panel verifikasi pengawas).
- [ ] **Step 3:** Notifikasi: submit → pengawas; revisi → vendor (`eprocNotify`).
- [ ] **Step 4:** SQL 281; apply setelah konfirmasi.
- [ ] **Step 5:** Commit: `feat(contract-progress): milestones reports and verification`

---

### Task 1.3: `contract-payment` — termin + tagihan + sync bayar

**Files:**
- Create: `apps/mod/_shared/eprocContractPaymentService.ts`
- Create: `apps/mod/_shared/eprocContractPaymentHelpers.ts` (+ test)
- Create: `apps/mod/contract-payment/**`
- Create: `docs/modules/contract-payment/SPEC.md` + `CHANGELOG.md`
- Create: `docs/database/script/282_insert_contract-payment_module.sql`

**Interfaces:**
- Actions: `term_list`, `term_upsert`, `requirement_upsert`, `invoice_submit`, `invoice_decide`, `payment_sync`, `payment_list`
- `payment_sync({ payment_request_id, external_transaction_id, paid_amount, paid_at, status })` — upsert by UNIQUE `(tenant_id, external_transaction_id)`; tolak duplikat beda request
- Status termin/tagihan/pembayaran: requirement §7.4
- F1: requirement boleh tipe `manual` / `milestone` (soft); dependency ketat ke BAST di F2

- [ ] **Step 1:** Tes: total termin vs `current_value`; sync duplikat `external_transaction_id` → error.
- [ ] **Step 2:** Service + UI daftar termin, syarat, form tagihan, panel sync (role `keu`).
- [ ] **Step 3:** SQL 282; apply setelah konfirmasi.
- [ ] **Step 4:** Commit: `feat(contract-payment): terms invoices and payment sync`

---

### Task 1.4: Lengkapi `contract-bast` — handover + inspeksi + punch list

**Files:**
- Modify: `eprocBastService.ts`, `contract-bast/**`
- Update: SPEC/CHANGELOG `contract-bast`
- SQL alter tambahan hanya jika kolom F1 belum cukup (hindari skrip baru bila 277 sudah lengkap)

**Interfaces:**
- Alur: `handover_submit` → schedule/inspect → findings → accept → `bast_submit`/`bast_approve`
- Banyak BAST per contract; nomor unik; approved mengunci dokumen

- [ ] **Step 1:** Implement handover + inspection + findings di service + UI tabs.
- [ ] **Step 2:** Pastikan BAST `closure` (legacy) masih bisa dilist/filter; default UI execution.
- [ ] **Step 3:** Commit: `feat(contract-bast): handover inspection and punch list`

---

### Task 1.5: Dokumen + audit trail + notifikasi inti + wire tab hub

**Files:**
- Modify: `eprocContractService.ts` (dokumen list/upload meta), detail `contract` tab Dokumen & Riwayat
- Modify: progress/payment/bast services memanggil `writeAudit` / pola existing pada mutasi sensitif
- Notifikasi peristiwa §17 subset F1 (tenggat milestone, submit progres, revisi, submit BAST, invoice)

- [ ] **Step 1:** Tab Dokumen di `contract` (upload/list `contract_document`).
- [ ] **Step 2:** Tab Riwayat agregat dari `audit_log` filter entity contract/*.
- [ ] **Step 3:** Deep-link dari tab Progres/Termin/BAST ke modul sibling dengan `contract_id`.
- [ ] **Step 4:** Commit: `feat(contract): documents audit and hub deep-links`

---

### Task 1.6: Verifikasi ujung-ke-ujung Fase 1

- [ ] **Step 1:** Buat/aktivasi contract dari data penetapan existing.
- [ ] **Step 2:** Setup 2 milestone (60/40), submit + approve progres.
- [ ] **Step 3:** Handover parsial → BAST approve.
- [ ] **Step 4:** Termin + invoice approve + `payment_sync` sekali; coba sync duplikat → ditolak.
- [ ] **Step 5:** Cek vendor own-data tidak melihat contract lain.
- [ ] **Step 6:** Catat hasil di CHANGELOG modul terkait; commit jika ada fix: `test(contract): phase1 e2e fixes`

---

# FASE 2 — Pengendalian

### Task 2.1: Addendum / perubahan kontrak

**Files:**
- Create DDL: `docs/database/script/283_contract_amendment.sql` (`contract_amendment`, baseline fields bila perlu)
- Create: `eprocContractAmendmentService.ts` (+ helpers/test)
- Extend UI: tab Addendum di `contract` **atau** action di modul `contract` (hindari modul baru bila YAGNI)
- Update SPEC `contract`

**Interfaces:**
- `amendment_submit` / `amendment_approve` — ubah `current_value`, tanggal, milestone/termin terdampak tanpa hapus histori progres/BAST/invoice
- Baseline: `initial_value` + versi/`contract_version` tetap terbaca

- [ ] **Step 1:** Tes dampak nilai: approve addendum +Δ → `current_value` naik; histori payment tidak terhapus.
- [ ] **Step 2:** DDL + service + UI; SQL apply setelah konfirmasi.
- [ ] **Step 3:** Commit: `feat(contract): amendments with baseline preservation`

---

### Task 2.2: Ketergantungan termin → progres / BAST

**Files:**
- Modify: `eprocContractPaymentHelpers.ts` / service
- Update SPEC `contract-payment`

**Interfaces:**
- `payment_term_requirement.requirement_type`: `milestone` | `progress` | `bast` | `document` | `manual`
- `invoice_decide(approve)` gagal jika requirement belum terpenuhi (kecuali override berotorisasi + audit)

- [ ] **Step 1:** Tes: termin butuh BAST approved → approve invoice tanpa BAST throw; dengan BAST ok.
- [ ] **Step 2:** Implement cek + UI indikator syarat.
- [ ] **Step 3:** Commit: `feat(contract-payment): enforce term requirements`

---

### Task 2.3: Modul `contract-warranty`

**Files:**
- DDL: `docs/database/script/284_contract_warranty.sql`
- Modul: `apps/mod/contract-warranty/**`
- `_shared/eprocContractWarrantyService.ts` (+ test)
- SQL insert module `285_insert_contract-warranty_module.sql`
- SPEC/CHANGELOG

**Interfaces:**
- Actions: `warranty_list`, `warranty_upsert`, `claim_submit`, `claim_resolve`, `retention_release`
- Garansi **tidak** wajib mulai dari BAST final — pakai `starts_at` eksplisit

- [ ] **Step 1:** DDL + service + UI klaim/SLA sederhana.
- [ ] **Step 2:** Notifikasi mendekati `ends_at`.
- [ ] **Step 3:** Apply SQL setelah konfirmasi; commit: `feat(contract-warranty): warranty claims and retention`

---

### Task 2.4: Stub integrasi keuangan + hook gudang/aset

**Files:**
- Modify: `eprocContractPaymentService.ts` — dokumentasikan kontrak sync; endpoint/action `payment_sync` sudah ada (F1)
- Optional: action `bast_handoff_inventory` stub (no-op / log) di `contract-bast`
- Update SPEC batas tanggung jawab

- [ ] **Step 1:** Tulis di SPEC format payload sync yang diharapkan sistem keuangan.
- [ ] **Step 2:** Stub inventory: jika flag tenant off, return `{ ok: true, skipped: true }`.
- [ ] **Step 3:** Commit: `docs(contract): finance sync contract and inventory stub`

---

# FASE 3 — Kinerja & analitik

### Task 3.1: Modul `contract-vendor-eval`

**Files:**
- DDL: `286_vendor_performance.sql` (criterion config + review + scores)
- `eprocContractVendorEvalService.ts` (+ test bobot 100%)
- `apps/mod/contract-vendor-eval/**`
- `287_insert_contract-vendor-eval_module.sql`
- SPEC/CHANGELOG; grant `penilai-vendor` + `developer`

**Interfaces:**
- Actions: `criterion_list`, `review_upsert`, `review_submit`, `review_approve`, `review_finalize`, `vendor_score_summary`
- Skor final dikunci; revisi butuh alasan + histori
- **Tidak** auto-blokir vendor

- [ ] **Step 1:** Tes agregasi skor × bobot.
- [ ] **Step 2:** UI form indikator + approval.
- [ ] **Step 3:** Apply SQL; commit: `feat(contract-vendor-eval): weighted vendor performance reviews`

---

### Task 3.2: Modul `contract-dashboard`

**Files:**
- `eprocContractDashboardService.ts`
- `apps/mod/contract-dashboard/**` (pola `dev-ref-dashboard-customer` + `useFwDashboardSource`)
- `288_insert_contract-dashboard_module.sql`
- SPEC/CHANGELOG

**Interfaces:**
- Actions: `data_list` (atau `stats_summary`), KPI §14 requirement
- Read-only; deep-link ke `contract` / sibling

- [ ] **Step 1:** Service agregasi (aktif, terlambat, outstanding, BAST pending, klaim garansi terbuka, skor vendor).
- [ ] **Step 2:** UI KPI + chart ringan.
- [ ] **Step 3:** Apply SQL; commit: `feat(contract-dashboard): portfolio KPIs`

---

### Task 3.3: Rekap lintas kontrak + update overview plans

**Files:**
- Extend eval summary / laporan bila perlu action di `contract-vendor-eval` atau baca-only di `laporan` (action baru di `laporan` — jangan `module('contract-…')` dari Vue laporan; Knex di handler `laporan`)
- Create: `docs/plans/21-contract-management.md` (index singkat → plan ini)
- Modify: `docs/plans/00-overview.md` — baris modul cluster CM

- [ ] **Step 1:** Filter rekap vendor by periode + jenis pekerjaan.
- [ ] **Step 2:** Update overview + plan 21.
- [ ] **Step 3:** Commit: `docs(plans): add contract management to overview`

---

### Task 3.4: Verifikasi ujung-ke-ujung Fase 2–3

- [ ] **Step 1:** Addendum nilai + cek termin requirement ke BAST.
- [ ] **Step 2:** Warranty claim cycle + notifikasi.
- [ ] **Step 3:** Evaluasi vendor finalize + tampil di dashboard.
- [ ] **Step 4:** Fix + commit: `test(contract): phase2-3 e2e fixes`

---

## Urutan eksekusi disarankan

```text
0.1 → 0.2 (SQL) → 0.3 → 0.4 (SQL) → 0.5 (SQL)
  → 1.1 → 1.2 → 1.3 → 1.4 → 1.5 → 1.6
  → 2.1 → 2.2 → 2.3 → 2.4
  → 3.1 → 3.2 → 3.3 → 3.4
```

Jangan apply SQL tanpa konfirmasi. Setelah RBAC berubah: restart API + login ulang.

## Self-review plan

| Requirement area | Task |
|------------------|------|
| Rename + header contract | 0.2–0.3, 1.1 |
| Pecah BAST / tahap | 0.5, 1.4 |
| Progres | 1.2 |
| Termin & tagihan & sync bayar | 1.3, 2.2, 2.4 |
| Garansi | 2.3 |
| Addendum | 2.1 |
| Evaluasi vendor | 3.1, 3.3 |
| Dashboard | 3.2 |
| Dokumen & audit & notifikasi | 1.5, 2.3 |
| Isolasi modul / SPEC | setiap task modul |

Tidak ada TBD arsitektur; nomor skrip 276+ dapat digeser jika bentrok saat eksekusi (cek `ls docs/database/script/ \| tail`).
