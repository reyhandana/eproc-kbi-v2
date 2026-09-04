# 09 — Modul `eproc-paket` (Stage Engine)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Membentuk paket dari usulan approved dan mengorkestrasi tahap lewat Stage Registry internal (dokumen 05). Ini jantung sistem.

**Architecture:** Satu `module_id`. Folder `stages/` **bukan** `fw_modules`. Dispatcher `option=stage` + `stage_code`. Modul lain tulis tabel anak (`aanwijzing`, `bidding_ronde`, …) sendiri; `paket_tahap` adalah SSOT status.

**Tech Stack:** TypeScript StageModule, Vue workspace per-tahap, Knex.

## Global Constraints

`00-overview.md`. `docs/requirement/05-Stage-Module-Architecture.md`. Action granular `stage_{code}_{open|submit|close}` + `log=1` pada close. Jangan event bus lintas modul.

---

### Task 1: SPEC + DDL paket

**Files:**
- Create: `docs/modules/eproc-paket/SPEC.md`
- Create: `docs/modules/eproc-paket/CHANGELOG.md`
- Create: `docs/database/script/042_create_paket_tables.sql`
- Create: `docs/database/script/043_insert_eproc-paket_module.sql`
- Create: `docs/database/script/044_insert_eproc-paket_stage_actions.sql`

**Interfaces:**
- Tabel: `paket`, `paket_detail`, `paket_tahap`, `paket_dokumen`.
- Status paket: `draft → published → berjalan → evaluasi → selesai | dibatalkan | tender_ulang`.
- Status tahap: `pending → ongoing → closed | skipped`.
- Saat `paket.insert`: salin data usulan; set `evaluasi_metode_id` (default metode → jenis → wajib pilih); materialisasi `paket_tahap` dari `metode_tahap`.

- [ ] **Step 1:** SPEC — flow bentuk paket, buka/tutup tahap, dokumen TOR/HPS (HPS `paket_dokumen_rahasia=true`).
- [ ] **Step 2:** SQL + RBAC `tim-pengadaan`, `developer`; close BAST group `pemeriksa-bast`.

### Task 2: Stage registry + dispatcher

**Files:**
- Create: `apps/mod/eproc-paket/stages/types.ts` — salin kontrak `StageContext` / `StageModule` dari dok. 05 §2.
- Create: `apps/mod/eproc-paket/stages/registry.ts`
- Create: `apps/mod/eproc-paket/stages/bootstrap.ts`
- Create: `apps/mod/eproc-paket/eproc-paket.ts`
- Create: `apps/mod/eproc-paket/eproc-paket.vue`
- Create: `apps/mod/eproc-paket/helpers.ts`

**Interfaces:**
- Action: `data_list`, `paket_list/get/insert/publish`, `paket_ubah_evaluasi_metode` (tolak jika sudah evaluasi), `stage_open/submit/close/summary`.
- `activateNextStage` setelah close; hormati `metode_tahap_wajib` / optional skip.
- MVP stage stubs yang `onOpen/onClose` no-op + `getSummary`: `aanwijzing`, `bidding`, `evaluasi` (kode `evaluasi-teknis` atau sesuai seed tahap), `negosiasi`, `penetapan-pemenang`, `po-spk`, `agreement`, `bast`. Implementasi isi di plan 10–14; stub harus terdaftar agar registry tidak kosong.

- [ ] **Step 1:** Implement registry + authorize `stage_{code}_{action}` (bukan hanya `stage_open` generik).
- [ ] **Step 2:** `paket.insert` dari `usulan_id` berstatus `disetujui` saja.
- [ ] **Step 3:** UI: list paket + ruang kerja (timeline tahap + panel komponen sesuai `uiComponent`).
- [ ] **Step 4:** Notifikasi tutup tahap via `eprocNotify`.
- [ ] **Step 5:** Build + changelog.

### Hubungan modul

| Modul | Mekanisme |
|-------|-----------|
| `eproc-usulan` | baca `usulan` |
| `eproc-tender` | tulis `aanwijzing*` |
| `eproc-bidding` | tulis `bidding_*` / `lelang*` |
| `eproc-evaluasi` | tulis `evaluasi_*` |
| `eproc-penetapan` | tulis `penetapan`, `pic` |
| `eproc-kontrak` | tulis `kontrak`, `bast` |

**Bukan:** UI submit harga vendor (itu `eproc-bidding`).
