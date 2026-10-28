# Dashboard Procurement — Prioritas & Chart Tambahan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambah chart analitik yang belum ada di `dashboard-procurement` dan mengubah `list_monitoring` menjadi Daftar Paket Prioritas (tenggat tahap→paket, status Perlu tindakan).

**Architecture:** Perluas payload `stats_summary.charts` (live + dummy) dengan kunci baru; ganti chart tren bulanan tunggal di UI dengan combo masuk/selesai; perkaya baris `list_monitoring` dengan field tenggat dan sort default prioritas. Helper murni di `helpers.ts` diuji dulu (TDD). Tidak ada action RBAC / module_id baru.

**Tech Stack:** Vue 3, ApexCharts (`vue3-apexcharts`), Knex, Node test runner (`tsx --test`), modul `apps/mod/dashboard-procurement/`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-27-dashboard-procurement-prioritas-charts-design.md`
- Isolasi modul: Vue hanya `module('dashboard-procurement', …)`
- Chart: ApexCharts lokal, `toolbar.show: false`, tinggi ~280 — rule `29_addon_chart-apexcharts-dashboard`
- Live/dummy: bentuk field identik — rule `13-dashboard-data-source`
- Komentar satu baris di atas fungsi/state baru — `01-core` § komentar
- Jangan eksekusi SQL mutasi; tidak ada skrip RBAC baru
- Commit hanya jika user meminta / setelah konfirmasi di langkah commit

## File map

| File | Peran |
|------|--------|
| `apps/mod/dashboard-procurement/helpers.ts` | Tenggat, hari relatif, perlu tindakan, builder seri bulanan, `TENDER_SORT` |
| `apps/mod/dashboard-procurement/helpers.test.ts` | Tes helper baru |
| `apps/mod/dashboard-procurement/dashboardDummy.ts` | Tipe + data chart baru + baris prioritas |
| `apps/mod/dashboard-procurement/dashboardServiceLive.ts` | Agregat chart baru + select tenggat list |
| `apps/mod/dashboard-procurement/components/ProcurementTenderDashboardView.vue` | Chart grid + tabel prioritas |
| `apps/mod/dashboard-procurement/dashboard-procurement.css` | Badge aktif, status tindakan, layout grid bila perlu |
| `docs/modules/dashboard-procurement/SPEC.md` | Kontrak chart + list prioritas |
| `docs/modules/dashboard-procurement/CHANGELOG.md` | Entri 2026-10-27 |

---

### Task 1: Helper tenggat & seri bulanan (TDD)

**Files:**
- Modify: `apps/mod/dashboard-procurement/helpers.ts`
- Modify: `apps/mod/dashboard-procurement/helpers.test.ts`

**Interfaces:**
- Produces:
  - `resolveTenggat({ tahapSelesai, paketSelesai })` → `{ tenggat: string|null; sumber: 'tahap'|'paket'|null }` (`tenggat` = `YYYY-MM-DD`)
  - `hariRelatif(tenggat, today)` → `Hari ini` | `Besok` | `Dalam N hari` | `N hari lewat` | `—`
  - `isPerluTindakan(tenggat, today)` → true iff tenggat non-null dan `tenggat <= today`
  - `emptyBulanSeries()` → `number[12]` nol
  - `bumpBulan(series, isoOrDate, tahun, amount?)` → mutasi bucket bulan
  - `toIsoDay(value)` → `YYYY-MM-DD|null`
  - `TENDER_SORT` menambah `tenggat`, `paket_hps`, `perlu_tindakan`

- [ ] **Step 1: Tulis tes gagal**

Tambah di `helpers.test.ts` (impor fungsi baru dari `./helpers.js`):

```typescript
describe('resolveTenggat', () => {
    it('mengutamakan tahap ongoing', () => {
        const r = resolveTenggat({ tahapSelesai: '2026-10-19', paketSelesai: '2026-12-01' });
        assert.equal(r.tenggat, '2026-10-19');
        assert.equal(r.sumber, 'tahap');
    });
    it('fallback ke tanggal paket', () => {
        const r = resolveTenggat({ tahapSelesai: null, paketSelesai: '2026-12-01T00:00:00.000Z' });
        assert.equal(r.tenggat, '2026-12-01');
        assert.equal(r.sumber, 'paket');
    });
    it('null bila keduanya kosong', () => {
        const r = resolveTenggat({ tahapSelesai: null, paketSelesai: null });
        assert.equal(r.tenggat, null);
        assert.equal(r.sumber, null);
    });
});

describe('hariRelatif / isPerluTindakan', () => {
    it('hari ini dan lewat', () => {
        assert.equal(hariRelatif('2026-10-27', '2026-10-27'), 'Hari ini');
        assert.equal(hariRelatif('2026-10-20', '2026-10-27'), '7 hari lewat');
        assert.equal(hariRelatif('2026-10-28', '2026-10-27'), 'Besok');
        assert.equal(hariRelatif('2026-10-30', '2026-10-27'), 'Dalam 3 hari');
        assert.equal(hariRelatif(null, '2026-10-27'), '—');
        assert.equal(isPerluTindakan('2026-10-27', '2026-10-27'), true);
        assert.equal(isPerluTindakan('2026-10-28', '2026-10-27'), false);
        assert.equal(isPerluTindakan(null, '2026-10-27'), false);
    });
});

describe('bumpBulan', () => {
    it('menambah indeks bulan tahun cocok', () => {
        const s = emptyBulanSeries();
        bumpBulan(s, '2026-06-15', 2026);
        bumpBulan(s, '2026-06-20', 2026, 2);
        bumpBulan(s, '2025-06-15', 2026);
        assert.equal(s[5], 3);
        assert.equal(s[0], 0);
    });
});

describe('TENDER_SORT', () => {
    it('memuat tenggat dan paket_hps', () => {
        assert.ok(TENDER_SORT.includes('tenggat'));
        assert.ok(TENDER_SORT.includes('paket_hps'));
        assert.ok(TENDER_SORT.includes('perlu_tindakan'));
    });
});
```

- [ ] **Step 2: Jalankan tes — diharapkan gagal**

Run: `cd apps/api && npx tsx --test '../mod/dashboard-procurement/helpers.test.ts'`

Expected: FAIL (export belum ada)

- [ ] **Step 3: Implementasi minimal di `helpers.ts`**

Tambah fungsi berikut (komentar satu baris di atas masing-masing):

1. `toIsoDay` — parse `Date` / string ISO ke `YYYY-MM-DD`
2. `resolveTenggat` — tahap dulu, fallback paket
3. `hariRelatif` — diff hari kalender UTC midnight; label ID di atas
4. `isPerluTindakan` — `tenggat <= today`
5. `emptyBulanSeries` / `bumpBulan` — bucket 0..11 untuk tahun cocok

Perluas `TENDER_SORT` dengan `'paket_hps'`, `'tenggat'`, `'perlu_tindakan'`.

- [ ] **Step 4: Jalankan tes — diharapkan lulus**

Run: `cd apps/api && npx tsx --test '../mod/dashboard-procurement/helpers.test.ts'`

Expected: PASS

- [ ] **Step 5: Commit** (hanya jika user mengonfirmasi)

Message: `feat(dashboard-procurement): helper tenggat dan seri bulanan`

---

### Task 2: Dummy — chart baru & baris prioritas

**Files:**
- Modify: `apps/mod/dashboard-procurement/dashboardDummy.ts`

**Interfaces:**
- Consumes: `resolveTenggat`, `hariRelatif`, `isPerluTindakan` dari helpers
- Produces: charts `masuk_selesai`, `pagu_hps`, `jenis`, `pic`, `hps_metode`; list fields tenggat

- [ ] **Step 1: Tipe baru**

```typescript
export type TenderDualMonthChart = {
    labels: string[];
    masuk: number[];
    selesai: number[];
};

export type TenderPaguHpsChart = {
    labels: string[];
    pagu: number[];
    hps: number[];
};
```

Perluas `TenderSummary.charts` dengan kunci di atas plus biarkan `bulanan` untuk kompatibilitas. Perluas `TenderListRow` dengan `tenggat`, `tenggat_sumber`, `hari_relatif`, `perlu_tindakan`.

- [ ] **Step 2: Isi summary dummy**

Di `getTenderSummaryDummy`, isi contoh 12 bulan untuk `masuk_selesai` / `pagu_hps`; donut jenis (4 label mockup); PIC top 6; `hps_metode` 5 metode. Label bulan: Jan–Des.

- [ ] **Step 3: Isi list dummy**

`TODAY = '2026-10-27'`. Baris 1: tahap `2026-10-19` (lewat). Baris 2: paket `2026-10-28` (besok). Hitung field via helper. Urutkan perlu_tindakan desc, tenggat asc.

- [ ] **Step 4: Commit** (jika dikonfirmasi)

Message: `feat(dashboard-procurement): dummy chart prioritas dan tenggat`

---

### Task 3: Live service — agregat chart & list tenggat

**Files:**
- Modify: `apps/mod/dashboard-procurement/dashboardServiceLive.ts`

**Interfaces:**
- Consumes: helpers Task 1; bentuk chart Task 2
- Produces: live summary/list selaras dummy

- [ ] **Step 1: `tahapSelesaiSql`**

Seperti `tahapNamaSql`, subquery `paket_tahap_selesai` untuk status `ongoing` urutan terkecil.

- [ ] **Step 2: Agregat summary**

Perluas select: `created_at`, `jenis_pengadaan_id`+nama, `paket_pic_user_id`+nama, `paket_tanggal_selesai`.

Loop rows:

- `bumpBulan(masuk, created_at, tahun)`
- jika status `selesai`: `bumpBulan(selesai, paket_tanggal_selesai, tahun)`
- `bumpBulan(paguBulan/hpsBulan, created_at, tahun, nilai)`
- map jenis, hps per metode
- PIC: hanya status bukan `selesai`/`dibatalkan`/`tender_ulang`; top 10

Charts output:

- `masuk_selesai: { labels: BULAN, masuk, selesai }`
- `pagu_hps: { labels: BULAN, pagu, hps }`
- `jenis`, `pic`, `hps_metode` sebagai `TenderChart`

Cabang tanpa tabel paket: arrays kosong / 12 nol, bentuk lengkap.

- [ ] **Step 3: List + sort prioritas**

Select `tahap_selesai` via SQL. Map baris dengan `resolveTenggat` / `hariRelatif` / `isPerluTindakan` (`today = toIsoDay(new Date())`).

Default sort (bila `sort_field` kosong atau tidak whitelist):

1. `perlu_tindakan` desc (tenggat non-null dan `<= CURRENT_DATE` dulu)
2. `tenggat` asc NULLS LAST

Implementasi: `orderByRaw` pada ekspresi `COALESCE(tahap_ongoing_selesai, pd.paket_tanggal_selesai)`. Whitelist `tenggat`, `paket_hps`, `perlu_tindakan` di `sortColumn`.

- [ ] **Step 4: Verifikasi tes helper masih hijau**

Run: `cd apps/api && npx tsx --test '../mod/dashboard-procurement/helpers.test.ts'`

Expected: PASS

- [ ] **Step 5: Commit** (jika dikonfirmasi)

Message: `feat(dashboard-procurement): agregat chart live dan tenggat list`

---

### Task 4: UI — chart grid & tabel prioritas

**Files:**
- Modify: `apps/mod/dashboard-procurement/components/ProcurementTenderDashboardView.vue`
- Modify: `apps/mod/dashboard-procurement/dashboard-procurement.css`
- Modify: `apps/mod/dashboard-procurement/dashboard-procurement.vue` (default `sortField` bila perlu)

**Interfaces:**
- Consumes: charts baru + field tenggat list

- [ ] **Step 1: Computed ApexCharts**

Ganti tren bulanan tunggal dengan combo bar+line `masuk_selesai`. Tambah computed `paguHps`, `jenis` (donut), `pic` (bar horizontal), `hpsMetode` (bar horizontal). Formatter tooltip: jumlah paket / `formatRupiah`.

- [ ] **Step 2: Template chart**

Kartu baru di `.ddp-chart-grid` dengan judul mockup. Chart lama metode/tahap/status/publish tetap. Hapus kartu “Tren bulanan” lama.

- [ ] **Step 3: Tabel prioritas**

Judul “Daftar Paket Prioritas”; subjudul mockup; badge `N paket aktif`. Kolom: paket (kode+judul), unit/PIC, metode, HPS, tahap, status (`Perlu tindakan` / `Dalam jadwal`), tenggat (`hari_relatif / DM3Y`), Detail. Navigasi `openTender` tidak berubah. Default sort orkestrator: kosongkan agar server default, atau set `tenggat`.

- [ ] **Step 4: CSS badge**

Kelas `.ddp-badge-aktif` (pil primer lembut). Pastikan grid responsif untuk kartu tambahan.

- [ ] **Step 5: Verifikasi manual**

Dummy/live: chart baru tampil; baris lewat di atas; Detail membuka paket; Pending Approval tetap.

- [ ] **Step 6: Commit** (jika dikonfirmasi)

Message: `feat(dashboard-procurement): UI chart tambahan dan daftar prioritas`

---

### Task 5: SPEC + CHANGELOG

**Files:**
- Modify: `docs/modules/dashboard-procurement/SPEC.md`
- Modify: `docs/modules/dashboard-procurement/CHANGELOG.md`

- [ ] **Step 1: SPEC**

Dokumentasikan kunci chart baru, definisi masuk/selesai/tenggat/perlu tindakan, UI daftar prioritas, `bulanan` legacy opsional.

- [ ] **Step 2: CHANGELOG tanggal 2026-10-27**

Added: lima chart. Changed: monitoring → daftar prioritas.

- [ ] **Step 3: Commit** (jika dikonfirmasi)

Message: `docs(dashboard-procurement): SPEC chart prioritas 2026-10-27`

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|------------------|------|
| `masuk_selesai` | 2, 3, 4 |
| `pagu_hps` | 2, 3, 4 |
| `jenis` | 2, 3, 4 |
| `pic` top 10 | 2, 3, 4 |
| `hps_metode` | 2, 3, 4 |
| Chart lama tetap | 4 |
| List prioritas + tenggat C | 1–4 |
| Helper + tes | 1 |
| Dummy = live shape | 2, 3 |
| SPEC + CHANGELOG | 5 |
| No new RBAC | Global |

Tidak ada placeholder TBD. Nama field konsisten antar task.
