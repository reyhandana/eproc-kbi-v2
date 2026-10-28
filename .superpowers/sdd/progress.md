# SDD Progress: Dashboard Gelombang 2–5
Spec: docs/superpowers/specs/2026-10-25-dashboard-modules-design.md
Plans: contract-dashboard-enrich → dashboard-permintaan → dashboard-vendor-populasi → dashboard-harga
Started: 2026-10-25
Menu: semua di 005;Dashboard (skrip 312 sudah apply)

## Wave 1 (prior)
FINISHED eksekutif + procurement tender; APPLY 309+311+312 OK

## Wave 2: contract-dashboard enrich
Plan: docs/superpowers/plans/2026-10-25-contract-dashboard-enrich.md
BASE: 0c73f21
Status: FINISHED (code-only)
Tasks 1–6: complete
Verification:
- Helper tests PASS: 13/13 (`cd apps/api && npx tsx --test ../mod/_shared/eprocContractDashboardHelpers.test.ts`)
- Targeted ESLint and IDE lints PASS
- Web Vite transformed 1254 modules, then failed in existing close-bundle hook because `artifact/web` is absent
- Server build reached unrelated pre-existing TypeScript errors outside contract-dashboard; no contract-dashboard error reported
- Isolation PASS: only `module('contract-dashboard', ...)`; no `primevue/chart` / `chart.js`
SQL decision: no action/grant/metadata change; no 313 created for wave 2 and no SQL executed. Existing menu script 312 already defines `005;Dashboard`, sort 3.

## Wave 3: dashboard-permintaan
Plan: docs/superpowers/plans/2026-10-25-dashboard-permintaan.md
BASE: c1ef968
Status: FINISHED (code + SQL SSOT; SQL not applied)
Tasks 1–6: complete
Verification:
- Wave 2 review PASS: scope reused, existing widgets retained, ApexCharts only, helper tests 13/13
- Helper tests PASS: 9/9 (`npx tsx --test ../mod/dashboard-permintaan/helpers.test.ts`)
- Module isolation and targeted lint PASS
- Server module build reached unrelated pre-existing TypeScript errors; no dashboard-permintaan error reported
- No `primevue/chart`, `chart.js`, or cross-module API call in dashboard-permintaan
SQL decision: `docs/database/script/314_insert_dashboard-permintaan_module.sql` created for menu `005;Dashboard`, sort 5; NOT EXECUTED.

## Wave 4: dashboard-vendor population
Plan: docs/superpowers/plans/2026-10-25-dashboard-vendor-populasi.md
BASE: 4f2e3b8
Status: FINISHED (code + SQL SSOT; SQL not applied)
Tasks 1–6: complete
Commits:
- `bd19c2c` rules, helper tests, SPEC, and CHANGELOG
- `35613d1` live/dummy services and ApexCharts population UI
- `859acb0` final RBAC/menu SQL
Verification:
- Helper tests PASS: 9/9 (`npx tsx --test ../mod/dashboard-vendor/helpers.test.ts`)
- Targeted ESLint, IDE lints, diff check, and module isolation PASS
- Web Vite transformed 1244 modules, then failed in the existing close-bundle hook because `artifact/web` is absent
- Server build reached unrelated pre-existing TypeScript errors; no dashboard-vendor error reported
- No `primevue/chart`, `chart.js`, own-data UI, or cross-module API call in dashboard-vendor
SQL decision: `docs/database/script/319_dashboard-vendor_rbac_populasi.sql` (renumbered from 317 — bentrok skrip lain); NOT EXECUTED.

## Wave 5: dashboard-harga
Plan: docs/superpowers/plans/2026-10-25-dashboard-harga.md
BASE: 859acb0
Status: FINISHED (code + SQL SSOT; SQL not applied)
Tasks 1–6: complete
Commits:
- `495557a` helper tests, live/dummy services, ApexCharts UI, SPEC/CHANGELOG, and SQL registration
Verification:
- Helper tests PASS: 7/7 (`npx tsx --test ../mod/dashboard-harga/helpers.test.ts`)
- Targeted ESLint, IDE lints, diff check, and module isolation PASS
- Server module build reached unrelated pre-existing TypeScript errors; no dashboard-harga error reported
- No `primevue/chart`, `chart.js`, Highcharts, or cross-module API call in dashboard-harga
SQL decision: 316 and 317 were occupied, so `docs/database/script/318_insert_dashboard-harga_module.sql` was created; NOT EXECUTED.

## Overall
Status: FINISHED waves 2–5; SQL applied 2026-10-25.
APPLIED: 314 (permintaan), 318 (harga), 319 (vendor populasi) → integra_app/eproc
Section Dashboard sort: 1 eksekutif · 2 pengadaan · 3 kontrak · 4 penyedia · 5 permintaan · 6 harga


## Feature: paket-agenda + vendor-agenda
Plan: docs/superpowers/plans/2026-10-27-paket-agenda-vendor-agenda.md
Spec: docs/superpowers/specs/2026-10-27-paket-agenda-vendor-agenda-design.md
Started: 2026-10-27
Status: IN_PROGRESS

Task 1: complete (commits 0593fc6..4b44be6, review clean)
Minor carry: ongoing+single-start test; realisasi fallback test; validate message asserts
Task 2: complete (commits 4b44be6..c579b93, review clean)
Minor carry: audit VARCHAR(50) parity optional
Task 3: complete (commits c579b93..e6ad5b7, review clean after 016 fix)
Task 4: complete (commits e6ad5b7..0670d77, review clean)
Minor carry: tahap SQL lower bound; warna length; comment gaps
Task 5: complete (commits 0670d77..ec20c3f, review clean after fixes)
Task 6: complete (commits ec20c3f..d93b082, review clean)
Minor: product confirm vendor sees all tahap types
Task 7: complete (commits d93b082..974b96e, review clean)
Status: CODE COMPLETE — await SQL apply confirm
Final review: merge-ready after SQL (Important: tahap SQL lower bound perf; vendor all-tahap by design)
Finish option 1: already on development (ahead 11 of origin); no merge needed.


## Feature: dashboard-procurement prioritas + charts
Plan: docs/superpowers/plans/2026-10-27-dashboard-procurement-prioritas-charts.md
Spec: docs/superpowers/specs/2026-10-27-dashboard-procurement-prioritas-charts-design.md
Started: 2026-10-27
BASE: dd96d7edda18518863570f3f24ea9e7bc561b502
Status: IN_PROGRESS
Task 1: complete (commits dd96d7e..38e1e04, review clean)
Minor carry: toIsoDay ISO-with-time UTC edge; no dedicated toIsoDay tests
Task 2: complete (commits 38e1e04..3101b22, review clean)
Minor carry: report said 7 hari lewat vs helper 8; live TS until Task 3
Task 3: complete (commits 3101b22..56c3f24, review clean after Important fixes)
Minor carry: tenggatSortExpr ::date vs UTC edge
Task 4: complete (commits 56c3f24..cc4195a, review clean)
Important carry: manual browser smoke pending user
Minor carry: baseChartOptions comment still says lima
Task 5: complete (commits cc4195a..5c68a60, review clean)
Status: CODE COMPLETE — await final review + user browser smoke
Final fix: 6761a63 (SPEC hps_metode, UTC tenggat, comment)
Status: CODE COMPLETE — merge-ready with nits; user browser smoke recommended
Feature commits: 38e1e04..6761a63

## Feature: dashboard home pengadaan
Plan: docs/superpowers/plans/2026-10-27-dashboard-home-pengadaan.md
Spec: docs/superpowers/specs/2026-10-27-dashboard-home-pengadaan-design.md
Started: 2026-10-27
BASE: ccf9ef0b1e32c75fad2301417cb70c93279340db
Status: IN_PROGRESS
Constraint: no commit unless user asks; no SQL exec without confirm
Task 1: complete (working tree helpers.ts + helpers.test.ts, review clean)
Minor carry: STATUS_SELESAI not exported (not needed); STATUS_LABEL/TIPE_TO_MODULE comment; untested toIsoDay/ember/labelTipe/moduleIdFromDeepLink
Task 2: complete (dashboardDummy.ts + dummy test, review clean)
Minor carry: leftover getDashboardSummaryDummy imports — Task 3 must replace facade
Task 3: complete (handler + facade + live stub + contract test, review clean)
Minor carry: stub sections []; unit_nama ''; Vue still old
Task 4: complete (dashboardServiceLive.ts PIC+WME, review clean)
Minor carry: danger card only past tenggat; live query untested vs DB
Task 5: complete (Vue home + CSS + deletes, review clean)
Minor carry: greeting uses auth.nama; leftover unused CSS; no browser smoke
Task 6: complete (378 SQL written, not executed, review clean)
Minor carry: 377 prerequisite; fw_user_has_* overrides not cleared
Task 7: complete (SPEC + CHANGELOG, review by controller — matches brief)
Status: CODE COMPLETE — await SQL 378 confirm + final review
Final review: Important fixed (unit_nama struktur, HPS caption, selesai year fallback)
SQL 378: APPLIED 2026-10-27 integra_app/eproc

## Feature: home persona (`home-*`)
Plan: docs/superpowers/plans/2026-10-28-home-persona.md
Spec: docs/superpowers/specs/2026-10-28-home-persona-design.md
Started: 2026-10-28
BASE: working tree (no per-task commits — plan forbids commit unless user asks)
SQL numbering: 422–424 taken → start 425
Status: IN_PROGRESS
Task 1: complete (home-unit-pemohon, SQL 425, review Important changelog 424→425 fixed)
Minor carry: daftar kerja button-only; dummy stale-draft module_id request-edit vs live request; UTC year in live stats
Task 2: complete (home-approver, SQL 426, Important: no swallow pending; aktivitas WME tenant)
Minor carry: beban double-count; truncated entity_id titles; Lihat semua always request-approval; deep-link to request/plan not approval modules
Task 3: complete (home-approver-pengadaan, SQL 429 after 427/428 collision, review Approved)
Minor carry: akses cepat procurement-paket-view tanpa PK
Task 4: complete (home-legal, SQL 430, review Approved; picklist action_id aligned to picklist_user_instansi across home-*)
Minor carry: selesai_tahun via updated_at; aktivitas scopedContract fallback
Task 5: complete (home-executive, SQL 431, scopedPaket uses p.tenant_id, review r2 Approved)
Minor carry: aktivitas paket still joins organisasi; UTC year
Task 6: complete (home-developer, SQL 432, review Approved)
Minor carry: beban complete inverted; UTC activity labels
Task 7: complete (home-admin, SQL 433, review Approved)
Minor carry: beban complete inverted
Task 8: complete (SQL 434 first-load + catalog + SPEC, review Approved)
Status: CODE COMPLETE — await SQL 425, 426, 429–434 confirm
Minor carry (wave): beban complete inverted; UTC year; akses cepat empty PK; folder-catalog 23 pre-existing gaps
