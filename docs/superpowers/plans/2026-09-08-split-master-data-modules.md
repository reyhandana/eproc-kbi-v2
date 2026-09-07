# Split Master Data Modules (`md_*`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pecah monolit `master-data` menjadi 6 modul terisolasi di menu top-level **Master Data**, rename tabel domain ke `md_*` (kolom tetap), dan samakan layout list dengan master SI-PUKA termasuk sync `AppTable`.

**Architecture:** Skrip SQL rename + registrasi RBAC; helper validasi bersama di `_shared`; shell UI `EprocMasterPage` (+ child panes) memakai `AppTable` ala sipuka; tiap `apps/mod/master-data-*` punya handler sendiri yang mem-port action dari `master-data.ts`; konsumen Knex di `paket`/`usulan`/`evaluasi`/`bidding`/`laporan` diganti ke `md_*`; folder `master-data` dihapus.

**Tech Stack:** FW-Integra (Fastify + Knex + PostgreSQL), Vue 3 + PrimeVue, `AppTable` (sipuka), skrip `docs/database/script/076+`.

**Spec:** `docs/superpowers/specs/2026-09-07-split-master-data-modules-design.md`

## Global Constraints

- `module_id` kebab-case **tanpa** prefiks `eproc-`; folder = `{module_id}.ts` = `{module_id}.vue`.
- Vue hanya `module(MODULE_ID_sendiri, …)` — picklist lintas tabel = action + Knex di handler sendiri.
- Tabel baru: `md_metode`, `md_dokumen_metode`, `md_tahap`, `md_kriteria_evaluasi`, `md_metode_tahap`, `md_jenis_pengadaan`, `md_kbli`, `md_evaluasi_metode`, `md_evaluasi_metode_komponen`, `md_evaluasi_formula`, `md_bidding_tipe_ronde`.
- Kolom **tetap** nama lama (`metode_id`, `metode_kode`, …).
- Menu: `fw_modules.menu = 'Master Data'` (string literal top-level seperti sipuka).
- RBAC groups: `developer` + `admin-master-data` + `admin-sistem` (semua action tiap modul baru).
- Action: **port nama lama** (`metode_list`, …) ke `module_id` baru; setiap modul wajib punya `data_list`.
- SQL mutasi: tulis file di `docs/database/script/`; **jangan eksekusi** tanpa konfirmasi user (rule `17` / `23`).
- SPEC + CHANGELOG wajib per `module_id` baru; tandai obsolete `docs/modules/master-data/`.
- Layout batch ini: **AppTable sipuka** (bukan DataTable `dev-ref-customer`).
- Komentar satu baris wajib di atas fungsi bernama & state utama (rule `01-core`).
- Commit hanya jika user meminta di sesi eksekusi; langkah “Commit” di bawah = siapkan staging + message, jangan push.

---

## File map (ringkas)

| Path | Peran |
|------|--------|
| `apps/web/.../AppTable.vue` (+ companion bila perlu) | Sync dari `d:\www\sipuka\...` |
| `apps/web/.../composables/useAppTableFillHeight.js` | Baru — dependency AppTable sipuka |
| `docs/database/script/076_rename_master_tables_md_prefix.sql` | Rename 11 tabel idempoten |
| `docs/database/script/077_insert_master-data-split_modules.sql` | 6 modul + actions + RBAC; nonaktifkan `master-data` |
| `apps/mod/_shared/eprocMdHelpers.ts` (+ `.test.ts`) | Port validasi dari `master-data/helpers.ts` |
| `apps/mod/_shared/EprocMasterPage.vue` | Shell list/form AppTable (pola sipuka RefMasterPage, tanpa image/flag) |
| `apps/mod/master-data-{metode,tahap,pemetaan,jenis-pengadaan,kbli,profil-evaluasi}/` | 6 modul |
| `docs/modules/master-data-*/SPEC.md` + `CHANGELOG.md` | Dokumentasi |
| `apps/mod/{paket,usulan,evaluasi,bidding,laporan}/**` | Ganti nama tabel Knex → `md_*` |
| `docs/database/script/075_seed_plan19_happy_path_mvp.sql` | Update rujukan `md_*` (atau skrip follow-up 078 bila 075 sudah pernah dijalankan di DB) |
| Hapus `apps/mod/master-data/` | Setelah 6 modul hidup |

---

### Task 1: Sync AppTable dari sipuka

**Files:**
- Create: `apps/web/resources/js/composables/useAppTableFillHeight.js` (salin utuh dari `d:\www\sipuka\apps\web\resources\js\composables\useAppTableFillHeight.js`)
- Modify: `apps/web/resources/js/components/ui/AppTable.vue` — ganti isi dengan versi sipuka
- Modify (bila hash beda): `AppTableColumnSlot.vue`, `AppTableToolbar.vue`, `AppTableFooterbar.vue`, `AppTableSearchBar.vue` — bandingkan dengan sipuka; sync jika diperlukan agar AppTable jalan
- Verify: `apps/web/resources/js/app.js` sudah meregistrasi `AppTable` (jangan ubah signature lain)

**Interfaces:**
- Consumes: `useFwTableStyle` (sudah ada di eproc)
- Produces: `AppTable` global yang memakai `useAppTableFillHeight` / `isEmbeddedTableContext`

- [ ] **Step 1: Salin composable fill-height**

Salin file sipuka ke path eproc di atas tanpa mengubah export publik (`useAppTableFillHeight`, `isEmbeddedTableContext`).

- [ ] **Step 2: Timpa AppTable.vue dengan versi sipuka**

Copy isi `d:\www\sipuka\apps\web\resources\js\components\ui\AppTable.vue` → `d:\www\eprocurement\apps\web\resources\js\components\ui\AppTable.vue`.

- [ ] **Step 3: Diff companion components**

Jalankan (PowerShell):

```powershell
Compare-Object (Get-FileHash "d:\www\sipuka\apps\web\resources\js\components\ui\AppTableColumnSlot.vue").Hash `
  (Get-FileHash "d:\www\eprocurement\apps\web\resources\js\components\ui\AppTableColumnSlot.vue").Hash
```

Ulangi untuk `AppTableToolbar.vue`, `AppTableFooterbar.vue`, `AppTableSearchBar.vue`. Jika berbeda dan AppTable sipuka bergantung padanya, sync dari sipuka.

- [ ] **Step 4: Smoke import**

Pastikan `app.js` masih:

```javascript
import AppTable from './components/ui/AppTable.vue';
app.component('AppTable', AppTable);
```

Tidak boleh error resolve `@/composables/useAppTableFillHeight`.

- [ ] **Step 5: Commit** (hanya jika user meminta)

```bash
git add apps/web/resources/js/composables/useAppTableFillHeight.js apps/web/resources/js/components/ui/AppTable.vue
git commit -m "chore(web): sync AppTable + fill-height dari sipuka untuk master data"
```

---

### Task 2: Skrip SQL rename tabel → `md_*`

**Files:**
- Create: `docs/database/script/076_rename_master_tables_md_prefix.sql`

**Interfaces:**
- Consumes: tabel hasil `030_create_eproc_master_tables.sql` (nama lama)
- Produces: 11 tabel `md_*` (kolom tidak berubah)

- [ ] **Step 1: Tulis skrip idempoten**

Header wajib sebut `DB_PG_SCHEMA` / `v_schema_default = 'eproc'`. Pola per tabel:

```sql
-- IF to_regclass(schema.lama) IS NOT NULL AND to_regclass(schema.md_baru) IS NULL THEN
--   ALTER TABLE schema.lama RENAME TO md_baru;
-- END IF;
```

Daftar pasangan:

| Dari | Ke |
|------|-----|
| `dokumen_metode` | `md_dokumen_metode` |
| `kriteria_evaluasi` | `md_kriteria_evaluasi` |
| `metode_tahap` | `md_metode_tahap` |
| `evaluasi_metode_komponen` | `md_evaluasi_metode_komponen` |
| `metode` | `md_metode` |
| `jenis_pengadaan` | `md_jenis_pengadaan` |
| `kbli` | `md_kbli` |
| `evaluasi_metode` | `md_evaluasi_metode` |
| `tahap` | `md_tahap` |
| `evaluasi_formula` | `md_evaluasi_formula` |
| `bidding_tipe_ronde` | `md_bidding_tipe_ronde` |

Jangan rename kolom. Jangan `DROP`. Akhiri dengan `RAISE NOTICE` ringkas.

- [ ] **Step 2: Dokumentasikan di header skrip**

Prasyarat `030`; eksekusi manual via `./script/run-pg-sql.sh docs/database/script/076_rename_master_tables_md_prefix.sql`.

- [ ] **Step 3: Jangan eksekusi** — tampilkan path ke user; tunggu konfirmasi terpisah.

- [ ] **Step 4: Commit** (jika user minta) — hanya file `.sql`.

---

### Task 3: Skrip SQL registrasi 6 modul + nonaktifkan `master-data`

**Files:**
- Create: `docs/database/script/077_insert_master-data-split_modules.sql`

**Interfaces:**
- Consumes: `fw_groups` (`developer`, `admin-master-data`, `admin-sistem`) dari `029`
- Produces: 6 baris `fw_modules` + actions + `fw_group_has_*`; `master-data` `active=0, onmenu=0`

- [ ] **Step 1: INSERT `fw_modules`**

| module_id | module | name | icon | sort |
|-----------|--------|------|------|------|
| `master-data-metode` | `MasterDataMetode` | Metode | `ti ti-sitemap` | 120 |
| `master-data-tahap` | `MasterDataTahap` | Tahap | `ti ti-list` | 121 |
| `master-data-pemetaan` | `MasterDataPemetaan` | Pemetaan | `ti ti-link` | 122 |
| `master-data-jenis-pengadaan` | `MasterDataJenisPengadaan` | Jenis Pengadaan | `ti ti-tags` | 123 |
| `master-data-kbli` | `MasterDataKbli` | KBLI | `ti ti-th-large` | 124 |
| `master-data-profil-evaluasi` | `MasterDataProfilEvaluasi` | Profil Evaluasi | `ti ti-percentage` | 125 |

Semua: `menu = 'Master Data'`, `active=1`, `onmenu=1`, `onview='tabpanel'`.  
`ON CONFLICT (module_id) DO UPDATE` untuk name/menu/icon/sort.

- [ ] **Step 2: INSERT `fw_actions` per modul**

Wajib tiap modul: `data_list` (`data`/`list`, log=0).

Tambahan (port dari `031`, ganti `module_id`):

- **metode:** `metode_list|insert|update|delete`, `dokumen_metode_*`, plus `picklist_evaluasi_metode` (untuk form default profil)
- **tahap:** `tahap_*`, `kriteria_evaluasi_*`
- **pemetaan:** `metode_tahap_*` + `picklist_metode`, `picklist_tahap`
- **jenis-pengadaan:** `jenis_pengadaan_*`, plus `picklist_evaluasi_metode` bila form punya default profil
- **kbli:** `kbli_*`
- **profil-evaluasi:** `evaluasi_metode_*`, `evaluasi_metode_komponen_*`, `evaluasi_formula_list`, `evaluasi_metode_set_default`, `bidding_tipe_ronde_list`, plus `picklist_metode`, `picklist_jenis_pengadaan` untuk set_default UI

`ON CONFLICT (module_id, action_id) DO UPDATE`.

- [ ] **Step 3: `fw_group_has_modules` + `fw_group_has_actions`**

Untuk `developer`, `admin-master-data`, `admin-sistem` — semua action tiap modul baru, dengan `WHERE EXISTS (… fw_groups …)`.

- [ ] **Step 4: Nonaktifkan monolit**

```sql
UPDATE %I.fw_modules
SET active = 0, onmenu = 0, updated_at = NOW()
WHERE module_id = 'master-data';
```

- [ ] **Step 5: Jangan eksekusi** tanpa konfirmasi user (bersama atau setelah 076).

---

### Task 4: Helper bersama `_shared/eprocMdHelpers`

**Files:**
- Create: `apps/mod/_shared/eprocMdHelpers.ts`
- Create: `apps/mod/_shared/eprocMdHelpers.test.ts`
- Reference: port dari `apps/mod/master-data/helpers.ts` + `helpers.test.ts`

**Interfaces:**
- Consumes: `errValidate` dari `fwUserFacingErrors.js`
- Produces: `MASTER_DATA_MSG`, `MD_TABLE`, `unwrapList`, `assertTotalBobotSkor`, `assertHargaOtomatisBukanSkorManual`, `assertDefaultProfilJikaDiisi`, `profilBolehDitawarkanSebagaiDefault`, `TAHAP_KATEGORI`, `EVALUASI_METODE_STATUS`, `KOMPONEN_TIPE`, `KOMPONEN_SUMBER`, dan helper lain dari `helpers.ts`

- [ ] **Step 1: Tulis test** — pindahkan assertion dari `master-data/helpers.test.ts` ke `eprocMdHelpers.test.ts` dengan import path baru.

- [ ] **Step 2: Jalankan test**

```bash
npm run test -- eprocMdHelpers
```

Expected: FAIL sampai implementasi ada.

- [ ] **Step 3: Implement `eprocMdHelpers.ts`** — salin logika dari `helpers.ts` tanpa mengubah perilaku.

- [ ] **Step 4: Tambah konstanta tabel**

```typescript
/** Nama tabel master setelah rename md_*. */
export const MD_TABLE = {
  metode: 'md_metode',
  dokumenMetode: 'md_dokumen_metode',
  tahap: 'md_tahap',
  kriteriaEvaluasi: 'md_kriteria_evaluasi',
  metodeTahap: 'md_metode_tahap',
  jenisPengadaan: 'md_jenis_pengadaan',
  kbli: 'md_kbli',
  evaluasiMetode: 'md_evaluasi_metode',
  evaluasiMetodeKomponen: 'md_evaluasi_metode_komponen',
  evaluasiFormula: 'md_evaluasi_formula',
  biddingTipeRonde: 'md_bidding_tipe_ronde',
} as const;
```

Test: `expect(MD_TABLE.metode).toBe('md_metode')`.

- [ ] **Step 5: Jalankan test — PASS.**

---

### Task 5: Shell UI `EprocMasterPage`

**Files:**
- Create: `apps/mod/_shared/EprocMasterPage.vue`
- Optional: `apps/mod/_shared/EprocMasterChildPane.vue` jika child CRUD membuat file terlalu besar

**Interfaces:**
- Consumes: props di bawah; `AppTable`, `AppTableSearchBar`, `AppModalDialog`, `useApi`, `useRbac`, `useToast`, `useSwal`, `unwrapList` dari `eprocMdHelpers`
- Produces: UI list + dialog CRUD; emit `changed` setelah mutasi

- [ ] **Step 1: Scaffold props & state**

```js
defineProps({
  moduleId: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  icon: { type: String, default: 'ti ti-database' },
  option: { type: String, required: true },
  pk: { type: String, required: true },
  columns: { type: Array, required: true },
  fields: { type: Array, required: true },
  searchPlaceholder: { type: String, default: 'Cari…' },
  addLabel: { type: String, default: 'Tambah' },
  recordLabel: { type: String, default: 'data' },
  child: { type: Object, default: null },
});
```

Load list: `module(moduleId, option, 'list', { page, limit, keyword })` → `unwrapList(res.result)` + `res.total`.

- [ ] **Step 2: Template layout (pola sipuka)**

1. `AppPageAlert` jika `pageError`
2. `Card` — header: ikon + judul + subtitle + tombol Tambah (`can(\`${option}_insert\`)`)
3. `AppTableSearchBar` + `AppTable` (`:items`, `:loading`, `:dataKey="pk"`, `rowNumbers`, fill viewport)
4. Highlight keyword via `AppHighlightText` untuk kolom `highlight: true`
5. Kolom aksi: Ubah / Hapus (+ tombol child jika `child`)
6. Paginator (`AppPaginatorBar` atau setara)
7. `AppModalDialog` form (`size="form"`, `maximizable`) — types: string, number, textarea, toggle, select (load via action di **modul yang sama**)

Port perilaku form + child dari `CatalogPane.vue`.

- [ ] **Step 3: Verifikasi mount** tanpa error resolve komponen.

---

### Task 6: Modul `master-data-metode`

**Files:**
- Create: `docs/modules/master-data-metode/SPEC.md`, `CHANGELOG.md`
- Create: `apps/mod/master-data-metode/master-data-metode.ts`
- Create: `apps/mod/master-data-metode/master-data-metode.vue`
- Create: `apps/mod/master-data-metode/master-data-metode.css` (opsional)

**Interfaces:**
- Consumes: `MD_TABLE`, helpers; Knex `md_metode`, `md_dokumen_metode`, join/picklist `md_evaluasi_metode`
- Produces: `data_list`, `metode_*`, `dokumen_metode_*`, `picklist_evaluasi_metode`

- [ ] **Step 1: SPEC + CHANGELOG** (template eproc-module-spec).

- [ ] **Step 2: Port handler** dari `master-data.ts` (`metode*`, `dokumenMetode*`, `dataList` ringkas). Ganti `knex('metode')` → `knex(MD_TABLE.metode)`. Export `module_id: 'master-data-metode'`.

- [ ] **Step 3: Vue** memakai `EprocMasterPage`; columns/fields/dokumenChild dari monolit. Select profil memakai `picklist_evaluasi_metode` di modul ini (bukan `module('master-data-profil-evaluasi')`).

- [ ] **Step 4: `npm run server:build`**

---

### Task 7: Modul `master-data-tahap`

**Files:**
- Create: `docs/modules/master-data-tahap/SPEC.md`, `CHANGELOG.md`
- Create: `apps/mod/master-data-tahap/master-data-tahap.ts`
- Create: `apps/mod/master-data-tahap/master-data-tahap.vue`

**Interfaces:**
- Consumes: `MD_TABLE.tahap`, `MD_TABLE.kriteriaEvaluasi`; `TAHAP_KATEGORI`
- Produces: `data_list`, `tahap_*`, `kriteria_evaluasi_*`

- [ ] **Step 1: SPEC + CHANGELOG**

- [ ] **Step 2: Port `tahap*` + `kriteriaEvaluasi*`**; tabel `md_*`; tahap = global row.

- [ ] **Step 3: Vue** — `EprocMasterPage` option `tahap`, child kriteria.

- [ ] **Step 4: `npm run server:build`**

---

### Task 8: Modul `master-data-pemetaan`

**Files:**
- Create: `docs/modules/master-data-pemetaan/SPEC.md`, `CHANGELOG.md`
- Create: `apps/mod/master-data-pemetaan/master-data-pemetaan.ts`
- Create: `apps/mod/master-data-pemetaan/master-data-pemetaan.vue`
- Create: `apps/mod/master-data-pemetaan/components/PemetaanView.vue` (port `PemetaanPane.vue`)

**Interfaces:**
- Consumes: `md_metode_tahap`; picklist Knex → `md_metode`, `md_tahap`
- Produces: `data_list`, `metode_tahap_*`, `picklist_metode`, `picklist_tahap`

- [ ] **Step 1: SPEC + CHANGELOG**

- [ ] **Step 2: Port `metodeTahap*`** + picklist; Vue **tidak** memanggil modul metode/tahap.

- [ ] **Step 3: UI** — `PemetaanView` dengan AppTable; `MODULE_ID = 'master-data-pemetaan'`.

- [ ] **Step 4: `npm run server:build`**

---

### Task 9: Modul `master-data-jenis-pengadaan` + `master-data-kbli`

**Files:**
- Create: SPEC/CHANGELOG + `{id}.ts` + `{id}.vue` untuk kedua `module_id`

**Interfaces:**
- jenis: `md_jenis_pengadaan` (+ picklist profil lokal bila perlu)
- kbli: `md_kbli` (induk = list di modul sendiri)

- [ ] **Step 1: SPEC + CHANGELOG kedua modul**

- [ ] **Step 2: Port `jenisPengadaan*` dan `kbli*`** — `md_*`; validasi `SELF_PARENT` KBLI.

- [ ] **Step 3: Dua Vue** memakai `EprocMasterPage`.

- [ ] **Step 4: `npm run server:build`**

---

### Task 10: Modul `master-data-profil-evaluasi`

**Files:**
- Create: `docs/modules/master-data-profil-evaluasi/SPEC.md`, `CHANGELOG.md`
- Create: `apps/mod/master-data-profil-evaluasi/master-data-profil-evaluasi.ts`
- Create: `apps/mod/master-data-profil-evaluasi/master-data-profil-evaluasi.vue`
- Create: `apps/mod/master-data-profil-evaluasi/components/ProfilEvaluasiView.vue`

**Interfaces:**
- Consumes: `md_evaluasi_metode`, `md_evaluasi_metode_komponen`, `md_evaluasi_formula`, `md_bidding_tipe_ronde`; set_default menulis `md_metode` / `md_jenis_pengadaan`
- Produces: actions profil + komponen + formula list + set_default + bidding list + picklist metode/jenis

- [ ] **Step 1: SPEC + CHANGELOG** — dokumentasikan set_default meng-update tabel tetangga via Knex.

- [ ] **Step 2: Port handler evaluasi_* / bidding_tipe_ronde_list** + validasi bobot.

- [ ] **Step 3: UI** — port `ProfilEvaluasiPane`; picklist lokal untuk set_default.

- [ ] **Step 4: `npm run server:build`**

---

### Task 11: Update konsumen Knex + seed ke `md_*`

**Files:**
- Modify: `apps/mod/paket/paket.ts`
- Modify: `apps/mod/usulan/usulan.ts`
- Modify: `apps/mod/evaluasi/evaluasi.ts`, `apps/mod/evaluasi/formulas/weightedScoring.ts`, `heaTkdn.ts`
- Modify: `apps/mod/bidding/bidding.ts`
- Modify: `apps/mod/laporan/laporan.ts`
- Modify: `docs/database/script/075_seed_plan19_happy_path_mvp.sql` **atau** create `078_fix_seed_plan19_md_table_names.sql`

**Interfaces:**
- Consumes: tabel `md_*` setelah Task 2 applied
- Produces: transaksi kompatibel rename

- [ ] **Step 1: Grep sisa nama lama**

```bash
rg -n "knex\\(['\"]metode['\"]|hasTable\\(['\"]metode['\"]|knex\\(['\"]tahap['\"]|['\"]evaluasi_metode['\"]|['\"]bidding_tipe_ronde['\"]|['\"]metode_tahap['\"]|['\"]jenis_pengadaan['\"]|['\"]evaluasi_formula['\"]|['\"]evaluasi_metode_komponen['\"]" apps/mod --glob "!**/master-data/**"
```

Setelah selesai: tidak ada hit nama tabel lama (kecuali label UI).

- [ ] **Step 2: Edit konsumen** — ganti nama tabel saja; kolom tetap.

- [ ] **Step 3: Update seed** ke `md_*`.

- [ ] **Step 4: `npm run server:build` && `npm run test`** (subset terkait).

---

### Task 12: Hapus monolit + dokumentasi obsolete

**Files:**
- Delete: `apps/mod/master-data/**`
- Modify: `docs/modules/master-data/SPEC.md` — status Obsolete + link 6 SPEC
- Modify: `docs/modules/master-data/CHANGELOG.md` — Removed
- Modify: `docs/plans/00-overview.md`, `docs/plans/03-master-data.md`
- Modify: `docs/superpowers/specs/2026-09-07-split-master-data-modules-design.md` — Status Approved/Implemented saat selesai

- [ ] **Step 1: Hapus folder monolit** setelah Task 6–10 build OK.

- [ ] **Step 2: Update docs** di atas.

- [ ] **Step 3: Verifikasi isolasi**

```bash
npm run verify:module-isolation
npm run lint:modules
```

Expected: PASS.

---

### Task 13: Verifikasi end-to-end

- [ ] **Step 1: Minta user apply** `076` lalu `077` (sebut schema dari `DB_PG_SCHEMA`; jangan eksekusi tanpa konfirmasi).

- [ ] **Step 2: Restart API**; login ulang.

- [ ] **Step 3: Smoke UI**

1. Sidebar **Master Data** = 6 item; monolit tidak muncul.
2. CRUD Metode + dokumen; Tahap + kriteria; Pemetaan; Jenis; KBLI; Profil (bobot 100, set default).
3. Usulan/Paket — picklist metode masih terisi.

- [ ] **Step 4: Catat hasil** di CHANGELOG bila ada fix follow-up.

---

## Self-review plan vs spec

| Spec requirement | Task |
|------------------|------|
| 6 modul + menu Master Data | 3, 6–10 |
| Nonaktifkan `master-data` + hapus kode | 3, 12 |
| Rename `md_*`, kolom tetap | 2, 11 |
| AppTable sipuka | 1, 5 |
| Shell bersama + child di induk | 5, 6, 7, 10 |
| Isolasi Vue / picklist lokal | 3, 6–10 |
| SPEC/CHANGELOG per modul | 6–10, 12 |
| Konsumen transaksi | 11 |
| SQL tidak auto-run | 2, 3, 13 |

---

## Execution handoff

Plan disimpan di `docs/superpowers/plans/2026-09-08-split-master-data-modules.md`.

**Dua opsi eksekusi:**

1. **Subagent-Driven (disarankan)** — satu subagent per task, review antar-task
2. **Inline Execution** — kerjakan di sesi ini dengan executing-plans + checkpoint

Mana yang Anda pilih?
