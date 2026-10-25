# Dashboard Eksekutif Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambah modul baca-saja `dashboard-eksekutif` yang menampilkan RUP, PR, paket, selisih HPS–kontrak, unit, penyedia, dan agenda dari data yang sudah ada.

**Architecture:** Handler tipis di `apps/mod/dashboard-eksekutif/`. Aturan hitung murni di `helpers.ts` (punya tes). Query Knex hanya di `dashboardServiceLive.ts`. Dummy memakai bentuk objek yang sama. Vue memuat `data_list`, `stats_summary`, dan dua list berhalaman, lalu menggambar chart dengan ApexCharts.

**Tech Stack:** Vue 3 `<script setup>`, PrimeVue, ApexCharts (`vue3-apexcharts`), Fastify handler, Knex PostgreSQL, `node:test` lewat `tsx`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §3 dan §5.
- `module_id` = `dashboard-eksekutif`. Vue hanya `module('dashboard-eksekutif', …)`.
- Tidak ada tabel baru. Tidak ada mutasi.
- RUP (`plan_item`) dan PR (`request`) tidak dijumlahkan menjadi satu kartu.
- Kalimat selisih, persis: `Selisih HPS dan nilai kontrak belum merupakan penghematan yang sudah terealisasi.`
- Chart: ApexCharts, impor lokal, `toolbar.show: false`. Bukan `primevue/chart` atau `chart.js`. Rule `29_addon_chart-apexcharts-dashboard`.
- Live default. Dummy hanya jika `NODE_ENV !== 'production'` dan `FW_DASHBOARD_DUMMY_ENABLED=true`.
- Grup: `developer`, `executive`, `admin-sistem`, `tim-pengadaan`. `first_load_module` grup `executive` = `dashboard-eksekutif`.
- Menu: `005;Dashboard;ti ti-layout-dashboard/`, `onmenu=1`, `onview=tabpanel`, `sort_order=1`.
- Skrip: `docs/database/script/309_insert_dashboard-eksekutif_module.sql`. Jangan mengeksekusi SQL di plan ini; eksekusi butuh konfirmasi terpisah (rule 23).
- Jangan impor file dari folder modul fitur lain. Boleh impor `apps/mod/_shared` dan composable `apps/web`.
- Komentar satu baris di atas fungsi dan state utama.

## File map

| File | Peran |
|------|--------|
| `docs/modules/dashboard-eksekutif/SPEC.md` | Kontrak modul |
| `docs/modules/dashboard-eksekutif/CHANGELOG.md` | Riwayat |
| `docs/database/script/309_insert_dashboard-eksekutif_module.sql` | RBAC + first_load |
| `apps/mod/dashboard-eksekutif/helpers.ts` | Aturan murni |
| `apps/mod/dashboard-eksekutif/helpers.test.ts` | Tes aturan |
| `apps/mod/dashboard-eksekutif/dashboardSource.ts` | live/dummy |
| `apps/mod/dashboard-eksekutif/dashboardDummy.ts` | Payload demo |
| `apps/mod/dashboard-eksekutif/dashboardServiceLive.ts` | Query |
| `apps/mod/dashboard-eksekutif/dashboardService.ts` | Facade |
| `apps/mod/dashboard-eksekutif/dashboard-eksekutif.ts` | Handler |
| `apps/mod/dashboard-eksekutif/components/EksekutifDashboardView.vue` | UI |
| `apps/mod/dashboard-eksekutif/dashboard-eksekutif.vue` | Orkestrator |
| `apps/mod/dashboard-eksekutif/dashboard-eksekutif.css` | Token |
| `apps/mod/plan/plan.vue` | Buka detail bila payload berisi `plan_item_id` |
| `apps/api/package.json` | Glob tes modul ini |

## Types yang dipakai tugas berikutnya

Definisi ini tinggal di `helpers.ts` dan diimpor live, dummy, serta Vue (jenis saja, lewat nilai yang dikembalikan API — Vue tidak mengimpor file `.ts` modul).

```typescript
export type ExecFilter = {
    tahun: number;
    tgl_from: string | null;
    tgl_to: string | null;
    organisasi_id: string | null;
    metode_id: string | null;
    jenis_pengadaan_id: string | null;
    sumber_anggaran: string | null;
};

export type KelompokStatus = 'berjalan' | 'selesai' | 'awal' | 'lain';

export const CATATAN_SELISIH =
    'Selisih HPS dan nilai kontrak belum merupakan penghematan yang sudah terealisasi.';
```

---

### Task 1: SPEC dan changelog

**Files:**
- Create: `docs/modules/dashboard-eksekutif/SPEC.md`
- Create: `docs/modules/dashboard-eksekutif/CHANGELOG.md`

**Interfaces:**
- Consumes: spec desain §5
- Produces: dokumen yang dibaca tugas SQL dan handler

- [ ] **Step 1: Tulis SPEC**

Isi wajib: tujuan (gambar pimpinan, baca saja), flow (`data_list` → `stats_summary` → list), aktor empat grup di atas, requirement FSD-10 (bagian eksekutif), tabel ditulis = tidak ada, tabel dibaca = `plan`, `plan_item`, `request`, `paket`, `paket_detail`, `paket_tahap`, `paket_item_source`, `md_metode`, `md_jenis_pengadaan`, `md_tahap`, `organisasi`, `contract`, `penetapan`, `vendor`, `vendor_performance_review`, `fw_users`. Action persis tabel §5 desain. Bukan tanggung jawab: tender harian (`dashboard-procurement`), portal vendor, kontrak pelaksanaan (`contract-dashboard`), laporan.

- [ ] **Step 2: Tulis CHANGELOG tanggal 2026-10-25, bagian Added: modul awal dashboard eksekutif.**

---

### Task 2: Registrasi SQL (jangan dijalankan)

**Files:**
- Create: `docs/database/script/309_insert_dashboard-eksekutif_module.sql`

**Interfaces:**
- Produces: `module_id` `dashboard-eksekutif`, action `data_list`, `stats_summary`, `list_aktif`, `list_belum_kontrak`

- [ ] **Step 1: Tulis skrip idempoten**

Salin pola `docs/database/script/290_insert_contract-dashboard_module.sql` (`v_schema_default` = `eproc`, `ON CONFLICT`, grant hanya `WHERE EXISTS` grup). Nilai modul:

- `module` = `DashboardEksekutif`
- `name` = `Dashboard Eksekutif`
- `description` = `Ringkasan RUP, permintaan, paket, kontrak, dan agenda pengadaan.`
- `menu` = `005;Dashboard;ti ti-layout-dashboard/`
- `icon` = `ti ti-chart-bar`
- `onview` = `tabpanel`
- `sort_order` = `1`

Action:

```text
data_list          data   list            Akses dashboard eksekutif dan opsi filter
stats_summary      stats  summary         KPI, chart, dan daftar pendek
list_aktif         list   aktif           Daftar pengadaan aktif
list_belum_kontrak list   belum_kontrak   Daftar penetapan yang kontraknya belum final
```

`log` = 0. Grup: `developer`, `executive`, `admin-sistem`, `tim-pengadaan`.

Di akhir skrip, setelah grant:

```sql
EXECUTE format($sql$
    UPDATE %I.fw_groups
    SET meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'dashboard-eksekutif'),
        updated_at = NOW()
    WHERE group_id = 'executive'
$sql$, v_schema);
```

Header skrip menyebut target `DB_PG_SCHEMA` dan perintah `./script/run-pg-sql.sh docs/database/script/309_insert_dashboard-eksekutif_module.sql`, plus kalimat bahwa agent tidak menjalankannya tanpa konfirmasi.

- [ ] **Step 2: Jangan menjalankan skrip.** Lanjut ke kode. Saat pengguna mengonfirmasi di chat terpisah, baru eksekusi, lalu minta login ulang.

---

### Task 3: Aturan murni

**Files:**
- Create: `apps/mod/dashboard-eksekutif/helpers.test.ts`
- Create: `apps/mod/dashboard-eksekutif/helpers.ts`
- Modify: `apps/api/package.json` (script `test`, tambah glob `'../mod/dashboard-eksekutif/*.test.ts'`)

**Interfaces:**
- Produces: `persen`, `kelompokStatusPaket`, `predikatSkor`, `efisiensiKontrak`, `parseExecFilter`, `nilaiPaketDanLabel`, `progressTahap`, `insightEksekutif`, `CATATAN_SELISIH`, `BULAN`, `LIST_AKTIF_SORT`, `LIST_BELUM_SORT`

- [ ] **Step 1: Tulis tes yang gagal**

```typescript
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    CATATAN_SELISIH,
    efisiensiKontrak,
    kelompokStatusPaket,
    nilaiPaketDanLabel,
    parseExecFilter,
    persen,
    predikatSkor,
    progressTahap,
} from './helpers.js';

describe('persen', () => {
    it('null bila penyebut 0', () => {
        assert.equal(persen(1, 0), null);
    });
    it('membulatkan satu desimal', () => {
        assert.equal(persen(1, 3), 33.3);
    });
});

describe('kelompokStatusPaket', () => {
    it('memetakan status paket', () => {
        assert.equal(kelompokStatusPaket('published'), 'berjalan');
        assert.equal(kelompokStatusPaket('berjalan'), 'berjalan');
        assert.equal(kelompokStatusPaket('evaluasi'), 'berjalan');
        assert.equal(kelompokStatusPaket('selesai'), 'selesai');
        assert.equal(kelompokStatusPaket('draft'), 'awal');
        assert.equal(kelompokStatusPaket('dibatalkan'), 'lain');
        assert.equal(kelompokStatusPaket('tender_ulang'), 'lain');
    });
});

describe('predikatSkor', () => {
    it('memakai batas 81, 71, 61', () => {
        assert.equal(predikatSkor(81), 'Sangat Baik');
        assert.equal(predikatSkor(71), 'Baik');
        assert.equal(predikatSkor(61), 'Cukup');
        assert.equal(predikatSkor(60), 'Perlu Perbaikan');
    });
});

describe('efisiensiKontrak', () => {
    it('menyembunyikan persen bila HPS 0', () => {
        assert.deepEqual(efisiensiKontrak(0, 10), { selisih: -10, persen: null });
    });
    it('selisih = HPS - nilai', () => {
        assert.deepEqual(efisiensiKontrak(100, 80), { selisih: 20, persen: 20 });
    });
});

describe('nilaiPaketDanLabel', () => {
    it('memakai HPS bila pagu null', () => {
        assert.deepEqual(nilaiPaketDanLabel(null, 5), { nilai: 5, label: 'HPS' });
    });
    it('memakai pagu bila ada, termasuk 0', () => {
        assert.deepEqual(nilaiPaketDanLabel(0, 5), { nilai: 0, label: 'Pagu' });
    });
});

describe('progressTahap', () => {
    it('null bila tidak ada tahap', () => {
        assert.equal(progressTahap(0, 0), null);
    });
    it('persen tahap closed', () => {
        assert.equal(progressTahap(1, 4), 25);
    });
});

describe('parseExecFilter', () => {
    it('tahun kosong menjadi tahun berjalan', () => {
        const f = parseExecFilter({}, 2026);
        assert.equal(f.tahun, 2026);
        assert.equal(f.organisasi_id, null);
    });
    it('mengabaikan uuid kosong', () => {
        const f = parseExecFilter({ organisasi_id: '  ', tahun: '2024' }, 2026);
        assert.equal(f.tahun, 2024);
        assert.equal(f.organisasi_id, null);
    });
});

describe('catatan', () => {
    it('kalimat selisih tetap', () => {
        assert.match(CATATAN_SELISIH, /belum merupakan penghematan/);
    });
});
```

- [ ] **Step 2: Jalankan tes dan pastikan gagal**

Run: `npx tsx --test ../mod/dashboard-eksekutif/helpers.test.ts` dari `apps/api`.

Expected: FAIL, modul `./helpers.js` tidak ada.

- [ ] **Step 3: Implementasi helpers.ts**

```typescript
/** Aturan hitung dashboard eksekutif. Tanpa Knex. */

export const CATATAN_SELISIH =
    'Selisih HPS dan nilai kontrak belum merupakan penghematan yang sudah terealisasi.';

/** Label bulan singkat, indeks 1–12. */
export const BULAN = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Kolom urut daftar aktif. Kunci asing diabaikan pemanggil. */
export const LIST_AKTIF_SORT = ['paket_judul', 'paket_hps', 'paket_status', 'paket_tanggal_mulai'] as const;

/** Kolom urut daftar belum berkontrak. */
export const LIST_BELUM_SORT = ['paket_judul', 'nilai', 'penetapan_pada'] as const;

export type ExecFilter = {
    tahun: number;
    tgl_from: string | null;
    tgl_to: string | null;
    organisasi_id: string | null;
    metode_id: string | null;
    jenis_pengadaan_id: string | null;
    sumber_anggaran: string | null;
};

export type KelompokStatus = 'berjalan' | 'selesai' | 'awal' | 'lain';

/** Bagian / total × 100, satu desimal. Null bila total 0. */
export function persen(bagian: number, total: number): number | null {
    if (!total) return null;
    return Math.round((bagian / total) * 1000) / 10;
}

/** Kelompok tampilan status paket. */
export function kelompokStatusPaket(status: string): KelompokStatus {
    if (status === 'published' || status === 'berjalan' || status === 'evaluasi') return 'berjalan';
    if (status === 'selesai') return 'selesai';
    if (status === 'draft') return 'awal';
    return 'lain';
}

/** Predikat dari rata-rata skor final 0–100. */
export function predikatSkor(skor: number): string {
    if (skor >= 81) return 'Sangat Baik';
    if (skor >= 71) return 'Baik';
    if (skor >= 61) return 'Cukup';
    return 'Perlu Perbaikan';
}

/** Selisih HPS dan nilai kontrak. Persen null bila HPS 0. */
export function efisiensiKontrak(hps: number, nilai: number): { selisih: number; persen: number | null } {
    return { selisih: hps - nilai, persen: persen(hps - nilai, hps) };
}

/** Pagu bila kolom terisi, kalau tidak HPS. */
export function nilaiPaketDanLabel(pagu: number | null, hps: number): { nilai: number; label: 'Pagu' | 'HPS' } {
    if (pagu === null || pagu === undefined || Number.isNaN(pagu)) return { nilai: hps, label: 'HPS' };
    return { nilai: pagu, label: 'Pagu' };
}

/** Persen tahap yang sudah closed. Null bila tidak ada tahap. */
export function progressTahap(closed: number, total: number): number | null {
    return persen(closed, total);
}

/** Teks filter opsional menjadi null. */
function bersih(v: unknown): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s;
}

/** Tahun dan filter kartu. `tahunIni` disuntik agar tes stabil. */
export function parseExecFilter(params: Record<string, unknown>, tahunIni: number): ExecFilter {
    const tahunRaw = Number(params.tahun);
    const tahun = Number.isInteger(tahunRaw) && tahunRaw >= 2000 && tahunRaw <= 2100 ? tahunRaw : tahunIni;
    return {
        tahun,
        tgl_from: bersih(params.tgl_from),
        tgl_to: bersih(params.tgl_to),
        organisasi_id: bersih(params.organisasi_id),
        metode_id: bersih(params.metode_id),
        jenis_pengadaan_id: bersih(params.jenis_pengadaan_id),
        sumber_anggaran: bersih(params.sumber_anggaran),
    };
}

/** Tiga kalimat dari angka yang sudah dihitung. */
export function insightEksekutif(input: {
    metodeTeratas: string | null;
    persenMetode: number | null;
    dalamProses: number;
    belumKontrak: number;
    organisasiBelum: string | null;
}): string[] {
    const metode = input.metodeTeratas
        ? `Metode yang paling banyak dipakai adalah ${input.metodeTeratas}${input.persenMetode === null ? '' : ` (${input.persenMetode}%).`}`
        : 'Belum ada paket pada filter ini.';
    const proses = `Ada ${input.dalamProses} paket yang masih dalam proses dan ${input.belumKontrak} penetapan yang kontraknya belum final.`;
    const unit = input.organisasiBelum
        ? `Unit dengan penetapan belum berkontrak terbanyak: ${input.organisasiBelum}.`
        : 'Tidak ada penetapan yang masih menunggu kontrak.';
    return [metode, proses, unit];
}
```

- [ ] **Step 4: Jalankan tes**

Run: `npx tsx --test ../mod/dashboard-eksekutif/helpers.test.ts` dari `apps/api`.

Expected: PASS.

- [ ] **Step 5: Tambah glob** `'../mod/dashboard-eksekutif/*.test.ts'` ke script `test` di `apps/api/package.json`.

- [ ] **Step 6: Commit**

```bash
git add docs/modules/dashboard-eksekutif apps/mod/dashboard-eksekutif/helpers.ts apps/mod/dashboard-eksekutif/helpers.test.ts apps/api/package.json docs/database/script/309_insert_dashboard-eksekutif_module.sql
git commit -m "$(cat <<'EOF'
feat(dashboard-eksekutif): aturan hitung dan registrasi modul

EOF
)"
```

---

### Task 4: Sumber data, dummy, dan facade

**Files:**
- Create: `apps/mod/dashboard-eksekutif/dashboardSource.ts`
- Create: `apps/mod/dashboard-eksekutif/dashboardDummy.ts`
- Create: `apps/mod/dashboard-eksekutif/dashboardService.ts`

**Interfaces:**
- Consumes: `resolveDashboardDataSource` pola `apps/mod/dashboard-procurement/dashboardSource.ts`
- Produces: `getEksekutifSummary(knex, tenantId, params)`, `getEksekutifOptions(...)`, `getListAktif(...)`, `getListBelumKontrak(...)`

- [ ] **Step 1: Salin resolver** dari `dashboard-procurement/dashboardSource.ts` ke `dashboardSource.ts` modul ini (fungsi `isDashboardDummyAllowedOnServer` dan `resolveDashboardDataSource`, pesan yang sama).

- [ ] **Step 2: Dummy** mengembalikan objek dengan kunci yang sama dengan live di Task 5: `rup`, `pr`, `paket`, `kontrak`, `top_jenis`, `status_paket`, `metode`, `aktif`, `kontrak_baru`, `tren` (12 bulan), `unit`, `belum_unit`, `belum_metode`, `top_vendor_nilai`, `top_kinerja`, `kinerja_sembunyi`, `agenda`, `insight`, `catatan_selisih`, `data_source: 'dummy'`, `is_dummy: true`. Angka contoh tidak nol supaya chart terlihat. `kinerja_sembunyi: false` bila `top_kinerja` terisi. `catatan_selisih` = `CATATAN_SELISIH`.

- [ ] **Step 3: Facade**

```typescript
import type { Knex } from 'knex';
import { getEksekutifDummy, getListAktifDummy, getListBelumDummy, getOptionsDummy } from './dashboardDummy.js';
import { getEksekutifLive, getListAktifLive, getListBelumLive, getOptionsLive } from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Pilih live atau dummy untuk ringkasan. */
export async function getEksekutifSummary(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    if (resolveDashboardDataSource(params) === 'dummy') return getEksekutifDummy(params);
    return getEksekutifLive(knex, tenantId, params);
}
```

Ulangi pola yang sama untuk `getEksekutifOptions`, `getListAktif`, `getListBelumKontrak`. Live belum ada di langkah ini: buat dulu stub `dashboardServiceLive.ts` yang melempar `Error('ERR_RUNTIME_500')` hanya bila fungsi ini terpanggil, lalu Task 5 menggantinya. Jangan meninggalkan stub setelah Task 5.

---

### Task 5: Query live

**Files:**
- Create: `apps/mod/dashboard-eksekutif/dashboardServiceLive.ts`

**Interfaces:**
- Consumes: `parseExecFilter`, `persen`, `kelompokStatusPaket`, `predikatSkor`, `efisiensiKontrak`, `nilaiPaketDanLabel`, `progressTahap`, `insightEksekutif`, `CATATAN_SELISIH`, `BULAN`
- Produces: empat fungsi export di Task 4

Aturan filter tahun:

| Entitas | Tahun |
|---------|--------|
| `plan_item` | `plan.plan_tahun` |
| `request` | `EXTRACT(YEAR FROM request.created_at)` |
| `paket` | `COALESCE(paket.tahun_anggaran, EXTRACT(YEAR FROM paket_detail.paket_tanggal_mulai))` |
| `contract` | `EXTRACT(YEAR FROM COALESCE(contract.contract_mulai, contract.created_at))` |

`tgl_from` / `tgl_to` memotong `created_at` entitas itu (kontrak: `contract_mulai`). `organisasi_id` pada RUP lewat `plan` bila kolom unit tidak ada di `plan_item` — pakai `paket.organisasi_id` dan `request.organisasi_id` saja; kartu RUP tidak menyempit oleh organisasi. `metode_id` dan `jenis_pengadaan_id` hanya pada `request` dan `paket`. `sumber_anggaran` hanya `paket.sumber_anggaran`.

Definisi bisnis (jangan diubah):

- RUP disetujui = `plan_item_status IN ('disetujui','final')`. Ditolak = `ditolak`. Sudah pengadaan = `plan_item_id` yang muncul di `request.plan_item_id` ATAU `paket.plan_item_id` ATAU `paket_item_source.plan_item_id` pada tenant yang sama.
- Dalam proses = `paket_status IN ('published','berjalan','evaluasi')`.
- Berkontrak = ada `contract` pada `paket_id` dengan status bukan `cancelled` dan bukan `draft`.
- Belum berkontrak = `penetapan_status = 'ditetapkan'` dan tidak ada `contract` berstatus `pending_approval`, `active`, `suspended`, `completed`, `expired`, `closed`, `terminated`.
- Nilai kontrak = `COALESCE(contract.current_value, contract.contract_nilai, 0)`.
- Pasangan HPS–kontrak = paket yang punya minimal satu kontrak selain `cancelled` dan `draft`. HPS = `paket_hps`. Satu paket satu kali, nilai kontrak = jumlah kontrak pasangannya.
- Pekerjaan aktif = `contract_status = 'active'`. Selesai = `completed`, `closed`, `expired`.
- Kinerja = `vendor_performance_review.review_status = 'finalized'` dan `total_score` tidak null. Rata-rata per `vendor_id`. Top 10. Jika kosong, `kinerja_sembunyi: true` dan `top_kinerja: []`.
- Agenda hari ini / 7 hari / mendatang memakai `paket_tahap.paket_tahap_mulai` yang tidak null. Selesai bulan ini = `paket_tahap_status = 'closed'` dan `paket_tahap_selesai` di bulan `filter.tahun` yang sedang berjalan relatif terhadap hari ini hanya bila tahun filter = tahun hari ini; bila tahun filter lain, seluruh bulan tahun itu. Daftar minggu ini maks. 20, join `md_tahap.tahap_nama`, `organisasi.organisasi_nama`, `fw_users.nama` lewat `paket.paket_pic_user_id`.
- Batas 7 hari = tahap `ongoing` dengan `paket_tahap_selesai` antara hari ini dan hari ini + 7 hari.
- Rata progress = rata `progressTahap` paket dalam proses.
- `kontrak_baru` = 5 kontrak `created_at DESC`.
- `top_jenis` = 5 `md_jenis_pengadaan` menurut jumlah nilai kontrak. Kontribusi = nilai jenis / jumlah nilai kontrak filter.
- `tren` = 12 baris, bulan 1–12, jumlah `plan_item` baru (`plan_item.created_at`), `request` baru, `contract` baru, dan jumlah nilai kontrak.
- Semua query `tenant_id`. Tabel yang tidak ada: kembalikan angka 0 dan larik kosong, jangan lempar.

- [ ] **Step 1: Tulis `getOptionsLive`**

Query distinct: tahun dari `plan.plan_tahun`, `paket.tahun_anggaran`, dan tahun `contract_mulai`. Organisasi `organisasi_id`, `organisasi_nama` order nama. Metode `md_metode`. Jenis `md_jenis_pengadaan`. Sumber `paket.sumber_anggaran` yang tidak null dan tidak string kosong.

- [ ] **Step 2: Tulis `getEksekutifLive`**

Satu fungsi yang memanggil query di atas dan menyusun objek. `paket.nilai` dan `paket.nilai_label` dari `nilaiPaketDanLabel` atas jumlah pagu (null hanya bila setiap `paket_pagu` null) dan jumlah HPS. `kontrak.persen` dari `efisiensiKontrak`. `insight` dari `insightEksekutif`. `catatan_selisih` = `CATATAN_SELISIH`. `data_source: 'live'`, `is_dummy: false`.

- [ ] **Step 3: Tulis `getListAktifLive`**

Hanya paket dalam proses, filter yang sama. Kolom: `paket_id`, `paket_kode`, `paket_judul`, `metode_nama`, `paket_hps`, `tahap_nama` (tahap `ongoing` urutan terkecil), `paket_tanggal_mulai`, `pic_nama`, `progress` (closed/total tahap), `paket_status`. Pagination `page` default 1, `limit` default 10, maks 100. Sort hanya `LIST_AKTIF_SORT`, default `paket_tanggal_mulai` desc. Return `listResponse` dari `apps/mod/_shared/fwModuleHelpers.ts`.

- [ ] **Step 4: Tulis `getListBelumLive`**

Baris penetapan belum berkontrak. Kolom: `paket_id`, `paket_judul`, `organisasi_nama`, `metode_nama`, `vendor_nama` (`penetapan.vendor_id_pemenang`), `nilai` (`paket_hps`), `penetapan_pada` (`penetapan.created_at`). Tidak ada kolom tanggal target kontrak. Pagination dan `LIST_BELUM_SORT` sama seperti daftar aktif.

- [ ] **Step 5: Pastikan facade Task 4 memanggil fungsi ini, bukan stub.**

---

### Task 6: Handler

**Files:**
- Create: `apps/mod/dashboard-eksekutif/dashboard-eksekutif.ts`

**Interfaces:**
- Consumes: `getEksekutifSummary`, `getEksekutifOptions`, `getListAktif`, `getListBelumKontrak`, `resolveTenantId` dari `../_shared/eprocTenant.js`, `errValidate` dari `../_shared/fwUserFacingErrors.js`

- [ ] **Step 1: Handler**

```typescript
import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    getEksekutifOptions,
    getEksekutifSummary,
    getListAktif,
    getListBelumKontrak,
} from './dashboardService.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Data sesi tidak ditemukan. Silakan login ulang.');
    }
}

const dashboardEksekutifModule = {
    /** Otorisasi lalu dispatch action baca. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const p = params ?? {};
        try {
            if (key === 'data.list') return getEksekutifOptions(knex, tenantOf(ctx), p);
            if (key === 'stats.summary') return getEksekutifSummary(knex, tenantOf(ctx), p);
            if (key === 'list.aktif') return getListAktif(knex, tenantOf(ctx), p);
            if (key === 'list.belum_kontrak') return getListBelumKontrak(knex, tenantOf(ctx), p);
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') throw errValidate(error.message);
            throw caught;
        }
    },
};

export default dashboardEksekutifModule;
```

- [ ] **Step 2: Commit**

```bash
git add apps/mod/dashboard-eksekutif
git commit -m "$(cat <<'EOF'
feat(dashboard-eksekutif): handler ringkasan dan daftar baca

EOF
)"
```

---

### Task 7: UI ApexCharts

**Files:**
- Create: `apps/mod/dashboard-eksekutif/dashboard-eksekutif.css`
- Create: `apps/mod/dashboard-eksekutif/components/EksekutifDashboardView.vue`
- Create: `apps/mod/dashboard-eksekutif/dashboard-eksekutif.vue`
- Modify: `apps/mod/plan/plan.vue`

**Interfaces:**
- Consumes: composable `useProcurementProcess`, `useProcReqView`, `useContractView` dari `@/composables/`. Payload plan lewat `modulesStore.openModule`.
- Produces: layar yang memuat tiga action dan membuka modul sumber saat baris diklik

- [ ] **Step 1: `plan.vue` membaca payload**

Tambah prop dan watch. Jangan mengubah alur daftar yang sudah ada.

```typescript
const props = defineProps({ payload: { type: Object, default: null } });

watch(
    () => props.payload?.plan_item_id,
    (id) => {
        if (id) void goDetail({ plan_item_id: id });
    },
    { immediate: true },
);
```

- [ ] **Step 2: Orkestrator `dashboard-eksekutif.vue`**

Tiru `contract-dashboard.vue`: `MODULE_ID = 'dashboard-eksekutif'`, `useFwDashboardSource`, `useRbac`, judul dari `auth.modules`, `AppPageAlert`, tanpa shell header/body/footer. Root `div.module-dashboard-eksekutif`. Muat `data.list` untuk opsi, `stats.summary` untuk kartu, dan dua list saat filter atau halaman berubah. Semua lewat `apiPayload({ ...filter })`.

- [ ] **Step 3: View**

Filter: tahun, rentang tanggal, organisasi, metode, jenis, sumber anggaran, tombol Muat ulang. Kartu RUP (jumlah, nilai, disetujui, ditolak, sudah pengadaan) terpisah dari kartu PR (jumlah, nilai). Kartu paket dan baris bawah kontrak menampilkan `catatan_selisih` sebagai teks di bawah angka selisih.

Chart, impor lokal:

```typescript
import VueApexCharts from 'vue3-apexcharts';
```

- Kolom HPS vs nilai kontrak (`bar`)
- Donut status paket dan donut metode
- Bar top 5 jenis dan bar unit
- Garis tren 12 bulan (`line`), empat seri: RUP, PR, kontrak baru; nilai kontrak boleh sumbu kedua atau kartu angka terpisah bila dua sumbu membuat label uang sulit dibaca — pakai garis jumlah (3 seri) plus satu bar nilai kontrak
- Panel kinerja disembunyikan bila `kinerja_sembunyi`
- Agenda: empat angka + tabel minggu ini, tanpa kalender

`chart.toolbar.show` = false, `fontFamily: 'inherit'`, `background: 'transparent'`, `theme.mode` = `p-dark` pada `document.documentElement` ? `dark` : `light`, tinggi 280.

Klik kartu "dalam proses" mengisi `list_aktif`. Klik "belum berkontrak" mengisi `list_belum_kontrak`. Klik baris paket: `paket_status === 'draft'` → `useProcReqView(MODULE_ID).openProcReqView(row)`, selain itu `useProcurementProcess(MODULE_ID).openProcurementProcess(row)`. Klik baris yang membawa `plan_item_id` membuka modul `plan` dengan payload `{ plan_item_id, from_module_id: MODULE_ID }`. Klik kontrak → `useContractView`.

Tabel memakai `DataTable` lazy. Footer halaman memakai `page` / `limit` / `total` dari root respons (`res.total`), baris dari `Array.isArray(res.result) ? res.result : []`.

- [ ] **Step 4: CSS**

Token di `.module-dashboard-eksekutif` dengan fallback `var(--fw-*)` / `var(--p-*)`. Halaman `overflow-y: auto`. Anak langsung `flex: 0 0 auto`. Kartu radius `.7rem`.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/dashboard-eksekutif apps/mod/plan/plan.vue
git commit -m "$(cat <<'EOF'
feat(dashboard-eksekutif): layar ringkasan dengan ApexCharts

EOF
)"
```

---

### Task 8: Cek akhir

- [ ] **Step 1: Tes**

Run dari `apps/api`: `npx tsx --test ../mod/dashboard-eksekutif/helpers.test.ts`

Expected: PASS.

- [ ] **Step 2: Jangan klaim layar hidup sebelum SQL 309 dikonfirmasi dan dijalankan.** Setelah jalan: login `executive`, buka modul, pastikan kartu RUP dan PR terpisah, chart tampil, dan klik baris draft membuka detail paket.

Modul tender (`dashboard-procurement`) tidak termasuk file ini. Rencana itu: `docs/superpowers/plans/2026-10-25-dashboard-procurement-tender.md`. Gelombang 1 selesai bila kedua rencana sudah dijalankan.
