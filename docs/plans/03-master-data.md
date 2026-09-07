# 03 — Modul Master Data (`master-data-*`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Status:** Monolit `master-data` **obsolete** (2026-09-08). Kode & SSOT aktif = **6 modul** di bawah; tabel domain memakai prefiks **`md_*`** (rename fisik lewat skrip SQL terpisah).

**Goal:** CRUD master metode, tahap, pemetaan metode–tahap, kriteria tahap, dokumen metode, jenis pengadaan, KBLI, dan katalog `evaluasi_formula` + profil `evaluasi_metode` (kerangka; hitung di `evaluasi`).

**Architecture:** Enam modul CRUD terisolasi (menu top-level **Master Data**). Shell UI bersama (`EprocMasterPage` / `AppTable`). Tabel `md_*` = SSOT konfigurasi mesin metode/tahap. Default profil evaluasi per metode/jenis ditulis di modul profil evaluasi; override per paket di `paket`.

**Tech Stack:** Vue 3 + PrimeVue (`dev-ref-customer` / `AppTable`), Fastify handler, Knex.

## Modul aktif

| `module_id` | Tabel milik (`md_*`) | SPEC |
|-------------|----------------------|------|
| `master-data-metode` | `md_metode`, `md_dokumen_metode` | `docs/modules/master-data-metode/SPEC.md` |
| `master-data-tahap` | `md_tahap`, `md_kriteria_evaluasi` | `docs/modules/master-data-tahap/SPEC.md` |
| `master-data-pemetaan` | `md_metode_tahap` | `docs/modules/master-data-pemetaan/SPEC.md` |
| `master-data-jenis-pengadaan` | `md_jenis_pengadaan` | `docs/modules/master-data-jenis-pengadaan/SPEC.md` |
| `master-data-kbli` | `md_kbli` | `docs/modules/master-data-kbli/SPEC.md` |
| `master-data-profil-evaluasi` | `md_evaluasi_metode`, `md_evaluasi_metode_komponen`, `md_evaluasi_formula`, `md_bidding_tipe_ronde` | `docs/modules/master-data-profil-evaluasi/SPEC.md` |

Desain: `docs/superpowers/specs/2026-09-07-split-master-data-modules-design.md`.

## Global Constraints

`00-overview.md`. `module_id` per baris tabel di atas (bukan `master-data`).

---

## Arsip — monolit `master-data` (Task 1–2, sebelum split)

### Task 1: SPEC + DDL

**Files:**
- Create: `docs/modules/master-data/SPEC.md`
- Create: `docs/modules/master-data/CHANGELOG.md`
- Create: `docs/database/script/030_create_eproc_master_tables.sql`
- Create: `docs/database/script/031_insert_master-data_module.sql`

**Interfaces:**
- Produces tabel: `metode`, `tahap`, `metode_tahap`, `kriteria_evaluasi`, `dokumen_metode`, `jenis_pengadaan`, `kbli`, `evaluasi_formula`, `evaluasi_metode`, `evaluasi_metode_komponen`, `bidding_tipe_ronde`.
- Seed `evaluasi_formula`: `lowest_price`, `weighted_scoring`, `hea_tkdn`, `mpv`, `fppmkl`, `ba_pemeriksa`, `reverse_auction_lowest`.
- Seed `bidding_tipe_ronde`: `informasi`, `dokumen`, `harga`, `final`.
- Seed tahap katalog FSD-4.2 (aanwijzing, bidding, …).

- [ ] **Step 1:** SPEC — flow admin kelola master; tabel ditulis; dibaca oleh hampir semua modul eproc.
- [ ] **Step 2:** SQL tabel + seed formula/tipe ronde/tahap.
- [ ] **Step 3:** SQL `fw_modules` / `fw_actions` / assign `developer` + `admin-master-data` + `admin-sistem`.
- [ ] **Step 4:** Validasi simpan `evaluasi_metode_komponen`: total bobot skor = 100; `harga_otomatis` tidak menerima skor manual (rule di handler plan 12 juga).

### Task 2: Handler + UI

**Files:**
- Create: `apps/mod/master-data/master-data.ts`
- Create: `apps/mod/master-data/master-data.vue`
- Create: `apps/mod/master-data/helpers.ts`

**Interfaces:**
- Action minimal:

| action_id | option | action |
|-----------|--------|--------|
| `data_list` | `data` | `list` |
| `metode_list` / `insert` / `update` / `delete` | `metode` | … |
| `tahap_*` | `tahap` | … |
| `metode_tahap_*` | `metode_tahap` | … |
| `jenis_pengadaan_*` | `jenis_pengadaan` | … |
| `kbli_*` | `kbli` | … |
| `evaluasi_formula_list` | `evaluasi_formula` | `list` |
| `evaluasi_metode_*` | `evaluasi_metode` | … |
| `evaluasi_metode_komponen_*` | `evaluasi_metode_komponen` | … |
| `evaluasi_metode_set_default` | `evaluasi_metode` | `set_default` |

- [ ] **Step 1:** Handler authorize setiap cabang; list paginasi `listResponse`.
- [ ] **Step 2:** UI tab/subview: Metode, Tahap, Pemetaan, Jenis, KBLI, Profil Evaluasi. Pola `dev-ref-customer`.
- [ ] **Step 3:** `npm run server:build` && `npm run typecheck`.
- [ ] **Step 4:** Update CHANGELOG.

### Hubungan modul

- **Dibaca oleh:** `config-engine`, `usulan`, `paket`, `bidding`, `evaluasi`.
- **Bukan tanggung jawab:** orkestrasi tahap paket, skor vendor, hitung pemenang.
