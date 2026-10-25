# Dashboard Procurement — Tender Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengubah `dashboard-procurement` menjadi dashboard portofolio paket (tender) plus kotak Pending Approval, dengan chart ApexCharts.

**Architecture:** Action lama `dash_vendor`, `dash_user`, dan `dash_executive` dihapus dari katalog dan dari UI. `stats_summary` menjadi ringkasan tender. `dash_procurement` mengembalikan objek yang sama selama satu rilis. `list_monitoring` mengembalikan tabel berhalaman. `dash_pending_approval` tetap. Aturan publish, gagal, dan berjalan dihitung di `helpers.ts` yang sudah ada, ditambah fungsi baru yang dites.

**Tech Stack:** Vue 3, ApexCharts, Knex, handler Fastify yang sudah ada di `apps/mod/dashboard-procurement/`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §6.
- Jalankan sesudah `docs/superpowers/plans/2026-10-25-dashboard-eksekutif.md` hanya bila nomor skrip 309 sudah terpakai file itu. Skrip modul ini adalah `310`. Bila 310 sudah ada, pakai nomor kosong berikutnya.
- Jangan impor folder modul lain, termasuk `dashboard-eksekutif`.
- Chart ApexCharts, impor lokal, toolbar mati. Hapus impor `chart.js` dan `primevue/chart` dari `dashboard-procurement.vue`.
- Grup `vendor` tidak lagi punya modul ini.
- Pending Approval tetap memakai `deepLinkForTipeDokumen` di `helpers.ts`.
- Jangan mengeksekusi SQL tanpa konfirmasi.
- Komentar satu baris di atas fungsi dan state baru.

## File map

| File | Peran |
|------|--------|
| `docs/modules/dashboard-procurement/SPEC.md` | Ganti kontrak persona menjadi tender + pending |
| `docs/modules/dashboard-procurement/CHANGELOG.md` | Entri 2026-10-25 |
| `docs/database/script/310_dashboard-procurement_tender.sql` | Action baru, cabut action lama dan grant vendor |
| `apps/mod/dashboard-procurement/helpers.ts` | Aturan tender |
| `apps/mod/dashboard-procurement/helpers.test.ts` | Tes aturan baru |
| `apps/mod/dashboard-procurement/dashboardServiceLive.ts` | Query tender; sisakan pending |
| `apps/mod/dashboard-procurement/dashboardDummy.ts` | Bentuk baru |
| `apps/mod/dashboard-procurement/dashboardService.ts` | Facade `stats_summary` dan `list_monitoring` |
| `apps/mod/dashboard-procurement/dashboard-procurement.ts` | Dispatch |
| `apps/mod/dashboard-procurement/dashboard-procurement.vue` | UI tanpa tab persona |
| `apps/api/package.json` | Glob `'../mod/dashboard-procurement/*.test.ts'` bila belum ada |

---

### Task 1: Dokumen

**Files:**
- Modify: `docs/modules/dashboard-procurement/SPEC.md`
- Modify: `docs/modules/dashboard-procurement/CHANGELOG.md`

- [ ] **Step 1: SPEC**

Ganti tujuan menjadi portofolio paket. Hapus aktor `vendor` dan action `dash_vendor`, `dash_user`, `dash_executive`. Tambah `stats_summary` dan `list_monitoring`. `dash_procurement` disebut sebagai alias `stats_summary`. `dash_pending_approval` tetap. Filter dan definisi publish / gagal / berjalan salin dari desain §6. Bukan tanggung jawab: `dashboard-eksekutif`, `dashboard-permintaan`.

- [ ] **Step 2: CHANGELOG 2026-10-25**

Changed: layar menjadi monitoring tender. Removed: tab Vendor, PIC, dan Eksekutif.

---

### Task 2: Aturan tender

**Files:**
- Modify: `apps/mod/dashboard-procurement/helpers.ts`
- Modify: `apps/mod/dashboard-procurement/helpers.test.ts`

**Interfaces:**
- Produces: `sudahPublish`, `kelompokProsesPaket`, `parseTenderFilter`, `insightTender`, `TENDER_SORT`

- [ ] **Step 1: Tambah tes**

```typescript
import { insightTender, kelompokProsesPaket, parseTenderFilter, sudahPublish } from './helpers.js';

describe('sudahPublish', () => {
    it('true bila tanggal publish terisi', () => {
        assert.equal(sudahPublish('2026-01-01'), true);
        assert.equal(sudahPublish(null), false);
        assert.equal(sudahPublish(''), false);
    });
});

describe('kelompokProsesPaket', () => {
    it('gagal menggabungkan dibatalkan dan tender ulang', () => {
        assert.equal(kelompokProsesPaket('dibatalkan'), 'gagal');
        assert.equal(kelompokProsesPaket('tender_ulang'), 'gagal');
        assert.equal(kelompokProsesPaket('berjalan'), 'berjalan');
        assert.equal(kelompokProsesPaket('published'), 'berjalan');
        assert.equal(kelompokProsesPaket('evaluasi'), 'berjalan');
    });
});

describe('parseTenderFilter', () => {
    it('pic saya mengisi pic dari user login', () => {
        const f = parseTenderFilter({ pic_saya: true }, 'u-1', 2026);
        assert.equal(f.pic_user_id, 'u-1');
        assert.equal(f.tahun, 2026);
    });
    it('pic saya mati tidak memaksa user', () => {
        const f = parseTenderFilter({ pic_user_id: 'u-9' }, 'u-1', 2026);
        assert.equal(f.pic_user_id, 'u-9');
    });
});

describe('insightTender', () => {
    it('tiga kalimat', () => {
        const teks = insightTender({
            metodeTeratas: 'Tender',
            persenMetode: 40,
            tahapTeratas: 'Evaluasi',
            gagal: 2,
            belumPublish: 3,
        });
        assert.equal(teks.length, 3);
        assert.match(teks[2], /2/);
        assert.match(teks[2], /3/);
    });
});
```

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run dari `apps/api`: `npx tsx --test ../mod/dashboard-procurement/helpers.test.ts`

- [ ] **Step 3: Implementasi**

```typescript
export const TENDER_SORT = [
    'paket_tanggal_mulai',
    'paket_judul',
    'organisasi_nama',
    'metode_nama',
    'paket_pagu',
    'tahap_nama',
    'paket_status',
] as const;

export type TenderFilter = {
    tahun: number;
    tgl_from: string | null;
    tgl_to: string | null;
    organisasi_id: string | null;
    metode_id: string | null;
    jenis_pengadaan_id: string | null;
    tahap_id: string | null;
    status: string | null;
    publish: 'sudah' | 'belum' | null;
    pic_user_id: string | null;
    q: string | null;
};

/** Publish = tanggal publish paket terisi. */
export function sudahPublish(tanggal: unknown): boolean {
    return String(tanggal ?? '').trim() !== '';
}

/** Kelompok kartu proses. Status lain dikembalikan apa adanya. */
export function kelompokProsesPaket(status: string): 'gagal' | 'berjalan' | string {
    if (status === 'dibatalkan' || status === 'tender_ulang') return 'gagal';
    if (status === 'published' || status === 'berjalan' || status === 'evaluasi') return 'berjalan';
    return status;
}

function bersih(v: unknown): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s;
}

/** Filter daftar tender. `pic_saya` menimpa pic yang dikirim klien. */
export function parseTenderFilter(params: Record<string, unknown>, userId: string, tahunIni: number): TenderFilter {
    const tahunRaw = Number(params.tahun);
    const publishRaw = bersih(params.publish);
    const publish = publishRaw === 'sudah' || publishRaw === 'belum' ? publishRaw : null;
    const picSaya = params.pic_saya === true || params.pic_saya === '1' || params.pic_saya === 1;
    return {
        tahun: Number.isInteger(tahunRaw) && tahunRaw >= 2000 && tahunRaw <= 2100 ? tahunRaw : tahunIni,
        tgl_from: bersih(params.tgl_from),
        tgl_to: bersih(params.tgl_to),
        organisasi_id: bersih(params.organisasi_id),
        metode_id: bersih(params.metode_id),
        jenis_pengadaan_id: bersih(params.jenis_pengadaan_id),
        tahap_id: bersih(params.tahap_id),
        status: bersih(params.status),
        publish,
        pic_user_id: picSaya ? userId : bersih(params.pic_user_id),
        q: bersih(params.q),
    };
}

/** Narasi bawah halaman. */
export function insightTender(input: {
    metodeTeratas: string | null;
    persenMetode: number | null;
    tahapTeratas: string | null;
    gagal: number;
    belumPublish: number;
}): string[] {
    const metode = input.metodeTeratas
        ? `Metode yang paling banyak adalah ${input.metodeTeratas}${input.persenMetode === null ? '' : ` (${input.persenMetode}%).`}`
        : 'Belum ada paket pada filter ini.';
    const tahap = input.tahapTeratas
        ? `Tahap yang sedang paling ramai adalah ${input.tahapTeratas}.`
        : 'Tidak ada tahap yang sedang berjalan.';
    const lanjut = `Perlu perhatian: ${input.gagal} paket gagal atau diulang, dan ${input.belumPublish} paket belum dipublikasikan.`;
    return [metode, tahap, lanjut];
}
```

- [ ] **Step 4: Tes PASS** dengan perintah Step 2.

- [ ] **Step 5: Tambah glob tes** `'../mod/dashboard-procurement/*.test.ts'` di `apps/api/package.json` bila belum ada.

---

### Task 3: SQL 310 (jangan dijalankan)

**Files:**
- Create: `docs/database/script/310_dashboard-procurement_tender.sql`

- [ ] **Step 1: Skrip**

Header sama seperti skrip 290 (`v_schema_default` `eproc`, jangan dijalankan otomatis).

1. Insert action bila belum ada, `ON CONFLICT DO UPDATE`:

```text
stats_summary     stats  summary     Ringkasan portofolio paket
list_monitoring   list   monitoring  Daftar kegiatan pengadaan
```

`dash_procurement` dan `dash_pending_approval` dan `data_list` tidak dihapus.

2. Hapus action yang tidak dipakai lagi, grant ikut terhapus karena FK atau hapus grant lebih dulu:

```sql
DELETE FROM schema.fw_group_has_actions
WHERE module_id = 'dashboard-procurement'
  AND action_id IN ('dash_vendor', 'dash_user', 'dash_executive');

DELETE FROM schema.fw_actions
WHERE module_id = 'dashboard-procurement'
  AND action_id IN ('dash_vendor', 'dash_user', 'dash_executive');
```

Ganti `schema` dengan `%I` dari `v_schema`.

3. Cabut modul dari grup `vendor`:

```sql
DELETE FROM schema.fw_group_has_actions
WHERE group_id = 'vendor' AND module_id = 'dashboard-procurement';
DELETE FROM schema.fw_group_has_modules
WHERE group_id = 'vendor' AND module_id = 'dashboard-procurement';
```

4. Grant action baru ke `developer`, `tim-pengadaan`, `tim-pemeriksa`, `admin-sistem`, `admin-master-data`, `executive` dengan pola `WHERE EXISTS` grup, sama seperti skrip 290.

5. Pastikan menu tetap di section Procurement yang sekarang (`011;Procurement;…` bila skrip 208 sudah jalan). Jangan memindahkan modul ke section lain. `sort_order` tetap 1.

- [ ] **Step 2: Jangan menjalankan skrip.**

---

### Task 4: Live, dummy, facade, handler

**Files:**
- Modify: `dashboardDummy.ts`, `dashboardService.ts`, `dashboardServiceLive.ts`, `dashboard-procurement.ts`

**Interfaces:**
- Consumes: `parseTenderFilter`, `insightTender`, `sudahPublish`, `kelompokProsesPaket`, `TENDER_SORT`, `loadPendingApproval` yang sudah ada
- Produces: `loadTenderSummary`, `loadTenderList`. `loadProcurement` menjadi alias `loadTenderSummary`.

- [ ] **Step 1: Hapus** pemanggilan `loadVendor`, `loadUser`, `loadExecutive` dari handler. Fungsi itu boleh dihapus dari service bila tidak ada pemanggil. Jangan menghapus `loadPendingApproval`.

- [ ] **Step 2: `loadTenderSummary`**

Filter `parseTenderFilter`. Tahun paket = `COALESCE(paket.tahun_anggaran, EXTRACT(YEAR FROM paket_detail.paket_tanggal_mulai))`. Periode memotong `paket_detail.paket_tanggal_mulai`.

Kartu metode: satu baris per `md_metode` plus kartu `{ metode_id: '', nama: 'Semua', jumlah }`. Hitung jumlah **tanpa** menerapkan `metode_id` yang sedang dipilih (facet).

Kartu proses, juga tanpa filter `status` saat menghitung kartu itu:

- sudah publish = `paket_detail.paket_tanggal_publish IS NOT NULL`
- belum publish = tanggal itu null
- gagal = status `dibatalkan` atau `tender_ulang`
- sedang berjalan = `published`, `berjalan`, `evaluasi`

Highlight: metode dengan jumlah terbesar dan persennya, tahap `ongoing` dengan jumlah terbesar (`md_tahap.tahap_nama`), jumlah gagal, jumlah belum publish, jumlah `paket_pagu`, jumlah `paket_hps`.

Chart: donut metode, bar jumlah paket per tahap ongoing, donut status, donut publish, garis jumlah paket per bulan `paket_tanggal_mulai` untuk `filter.tahun` (12 titik). `insight` dari `insightTender`.

`data_source` dan `is_dummy` ikut facade yang sudah ada.

- [ ] **Step 3: `loadTenderList`**

Filter yang sama, termasuk `q` pada `paket_judul`, `paket_kode`, `organisasi_nama`, `metode_nama`, `tahap_nama`, nama PIC (`fw_users`). Sort hanya `TENDER_SORT`. Default `paket_tanggal_mulai` desc. Halaman `page`/`limit` (maks 100). Kolom: judul, kode, organisasi, metode, tanggal mulai, tanggal selesai, pagu, HPS, nama tahap ongoing, status, `sudah_publish` boolean. Return `listResponse`.

- [ ] **Step 4: Dummy** bentuknya sama, `is_dummy: true`.

- [ ] **Step 5: Handler**

```typescript
switch (key) {
    case 'data.list':
        return loadTenderOptions(knex, tenantOf(ctx), p);
    case 'stats.summary':
    case 'dash.procurement':
        return loadTenderSummary(knex, tenantOf(ctx), ctx.userId, p);
    case 'list.monitoring':
        return loadTenderList(knex, tenantOf(ctx), ctx.userId, p);
    case 'dash.pending_approval':
        return dashPendingApproval(knex, ctx, p);
    default:
        throw new Error(`ERR_ACTION_404: ${actionId}`);
}
```

`data.list` mengembalikan opsi tahun, organisasi, metode, jenis, tahap, status, dan pic (user yang punya `paket_pic_user_id`). Bukan daftar persona lama.

- [ ] **Step 6: Commit**

```bash
git add apps/mod/dashboard-procurement docs/modules/dashboard-procurement docs/database/script/310_dashboard-procurement_tender.sql apps/api/package.json
git commit -m "$(cat <<'EOF'
feat(dashboard-procurement): ringkasan tender menggantikan tab persona

EOF
)"
```

---

### Task 5: UI

**Files:**
- Modify: `apps/mod/dashboard-procurement/dashboard-procurement.vue`
- Modify: `apps/mod/dashboard-procurement/dashboard-procurement.css` bila kelas tab persona tidak terpakai

- [ ] **Step 1: Hapus** impor `chart.js`, `primevue/chart`, `Tabs` persona, dan ref `vendorDash`, `userDash`, `executive`, `activePersona`.

- [ ] **Step 2: Impor** `import VueApexCharts from 'vue3-apexcharts'`.

- [ ] **Step 3: Layout**

Filter sesuai desain §6, termasuk toggle PIC saya. Kartu metode (klik mengisi `metode_id`, kartu Semua mengosongkannya). Kartu sudah/belum publish, gagal, sedang berjalan (klik mengisi filter yang sesuai). Highlight dan tiga kalimat insight. Lima chart ApexCharts (`donut`, `bar` horizontal, `donut`, `donut`, `line`), tinggi 280, toolbar mati, mode `p-dark`.

Di bawahnya `DataTable` lazy `list.monitoring`. Klik baris: status `draft` → `useProcReqView('dashboard-procurement')`, selain itu `useProcurementProcess('dashboard-procurement')`. Tidak ada tombol ubah.

Kotak Pending Approval tetap di bawah tabel, action `dash.pending_approval`, tautan dari field yang sudah dikirim handler sekarang.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/dashboard-procurement/dashboard-procurement.vue apps/mod/dashboard-procurement/dashboard-procurement.css
git commit -m "$(cat <<'EOF'
feat(dashboard-procurement): layar tender dengan ApexCharts

EOF
)"
```

- [ ] **Step 5: Tes**

Run dari `apps/api`: `npx tsx --test ../mod/dashboard-procurement/helpers.test.ts`

Expected: PASS, termasuk tes deep-link yang sudah ada.

Setelah SQL 310 dikonfirmasi dan dijalankan: login ulang, grup `vendor` tidak melihat menu ini, tab persona hilang, kartu metode dan tabel tampil, baris pending masih membuka modul sumber.
