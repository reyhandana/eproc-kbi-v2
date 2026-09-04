# 03 — Modul `eproc-master-data`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** CRUD master metode, tahap, pemetaan metode–tahap, kriteria tahap, dokumen metode, jenis pengadaan, KBLI, kualifikasi/bentuk usaha, dan katalog `evaluasi_formula` + profil `evaluasi_metode` (kerangka; hitung di `eproc-evaluasi`).

**Architecture:** Modul CRUD isolasi penuh. Tabel milik modul ini menjadi SSOT konfigurasi mesin metode/tahap. Default profil evaluasi per metode/jenis ditulis di sini; override per paket di `eproc-paket`.

**Tech Stack:** Vue 3 + PrimeVue (`dev-ref-customer`), Fastify handler, Knex.

## Global Constraints

`00-overview.md`. `module_id`: `eproc-master-data`.

---

### Task 1: SPEC + DDL

**Files:**
- Create: `docs/modules/eproc-master-data/SPEC.md`
- Create: `docs/modules/eproc-master-data/CHANGELOG.md`
- Create: `docs/database/script/030_create_eproc_master_tables.sql`
- Create: `docs/database/script/031_insert_eproc-master-data_module.sql`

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
- Create: `apps/mod/eproc-master-data/eproc-master-data.ts`
- Create: `apps/mod/eproc-master-data/eproc-master-data.vue`
- Create: `apps/mod/eproc-master-data/helpers.ts`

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

- **Dibaca oleh:** `eproc-config-engine`, `eproc-usulan`, `eproc-paket`, `eproc-bidding`, `eproc-evaluasi`.
- **Bukan tanggung jawab:** orkestrasi tahap paket, skor vendor, hitung pemenang.
