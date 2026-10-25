# Dashboard Harga Implementation Plan

> **For agentic workers:** Implement task-by-task and mark each checkbox only after its verification step passes.

**Goal:** Menambah dashboard baca-saja `dashboard-harga` untuk membandingkan harga penawaran per teks wilayah, mengukur cakupan/kualitas data, dan menampilkan detail item tanpa mengklaimnya sebagai katalog atau harga pasar.

**Architecture:** Modul terisolasi dengan helper murni untuk kunci item, median, cakupan, dan validasi filter. Query Knex hanya di live service; dummy identik bentuknya; facade memilih sumber; handler tipis mengotorisasi empat action. UI memakai matriks ringkas, drill-down item, dan ApexCharts.

**Tech Stack:** TypeScript, Knex PostgreSQL, `node:test` melalui `tsx`, Vue 3 `<script setup>`, PrimeVue, ApexCharts (`vue3-apexcharts`).

## Global Constraints

- SSOT desain: `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §2, §3, §10, dan §11 gelombang 5.
- `module_id` = folder = handler = Vue = `dashboard-harga`.
- Vue hanya boleh memanggil `module('dashboard-harga', …)`.
- Jangan impor handler/helper/komponen dari folder fitur lain. Query tabel domain dilakukan handler/service modul sendiri.
- Tidak ada tabel/master/kolom baru. Wilayah adalah teks `trim(penawaran_rincian.rincian_wilayah)`.
- Identitas item = `lower(trim(rincian_nama))` + `lower(trim(rincian_satuan))`.
- Harga yang dianalisis hanya `rincian_harga > 0`; baris nol/null tetap dihitung sebagai masalah kualitas.
- Acuan kontrak tidak dipecah per wilayah karena `contract_item` tidak menyimpan wilayah.
- Kalimat wajib: `Selisih terhadap harga kontrak belum merupakan penghematan yang sudah terealisasi.`
- Layar harus menyatakan bahwa spesifikasi, jumlah, dan masa berlaku perlu diperiksa.
- Bukan katalog harga resmi dan bukan harga pasar.
- Menu wajib `005;Dashboard;ti ti-layout-dashboard/`, `sort_order=6`, mengalahkan teks desain lama `011;Procurement`.
- Aktor: `developer`, `tim-pengadaan`, `executive` baca.
- Chart wajib ApexCharts dengan impor lokal dan `toolbar.show=false`; jangan memakai `chart.js`, `primevue/chart`, atau Highcharts.
- Live default; dummy hanya dev dan tidak boleh aktif di production.
- SPEC dan CHANGELOG wajib melalui `eproc-module-spec`.
- Komentar satu baris wajib pada fungsi bernama dan state utama.
- SQL SSOT: `docs/database/script/318_insert_dashboard-harga_module.sql` (316 dan 317 sudah terpakai saat implementasi).
- Jangan menjalankan SQL 318. Eksekusi hanya setelah target + nama skrip ditampilkan dan pengguna mengonfirmasi pada chat terpisah.

## File map

| File | Peran |
|------|-------|
| `docs/modules/dashboard-harga/SPEC.md` | Batas analitik, action, tabel, aktor |
| `docs/modules/dashboard-harga/CHANGELOG.md` | Riwayat modul |
| `docs/database/script/318_insert_dashboard-harga_module.sql` | Registrasi modul/action/RBAC |
| `apps/mod/dashboard-harga/helpers.ts` | Kunci item, median, cakupan, filter, sort |
| `apps/mod/dashboard-harga/helpers.test.ts` | Tes aturan murni |
| `apps/mod/dashboard-harga/dashboardHargaSource.ts` | Guard live/dummy |
| `apps/mod/dashboard-harga/dashboardHargaDummy.ts` | Payload demo |
| `apps/mod/dashboard-harga/dashboardHargaServiceLive.ts` | Query penawaran/kontrak |
| `apps/mod/dashboard-harga/dashboardHargaService.ts` | Facade |
| `apps/mod/dashboard-harga/dashboard-harga.ts` | Handler empat action |
| `apps/mod/dashboard-harga/dashboard-harga.vue` | Orkestrator dashboard/drill-down |
| `apps/mod/dashboard-harga/components/HargaDashboardView.vue` | KPI, matriks, kualitas |
| `apps/mod/dashboard-harga/components/HargaItemDetail.vue` | Perbandingan/detail item |
| `apps/mod/dashboard-harga/dashboard-harga.css` | Layout/token |
| `apps/api/package.json` | Glob tes modul |

---

### Task 1: Tulis SPEC dan changelog

**Files:**
- Create: `docs/modules/dashboard-harga/SPEC.md`
- Create: `docs/modules/dashboard-harga/CHANGELOG.md`

- [ ] **Step 1: Tulis tujuan dan batas**

Nyatakan analitik berasal dari harga penawaran, bukan katalog/harga pasar. Dokumentasikan risiko penggabungan item yang kebetulan punya nama+satuan sama.

- [ ] **Step 2: Tulis flow**

`data_list` → `stats_summary` → pilih item → `item_compare` → pilih wilayah → `item_detail`. Semua baca-saja.

- [ ] **Step 3: Tulis aktor/action**

| action_id | option | action | Isi |
|-----------|--------|--------|-----|
| `data_list` | `data` | `list` | Tahun, wilayah, jenis pengadaan |
| `stats_summary` | `stats` | `summary` | KPI, kualitas, matriks |
| `item_compare` | `item` | `compare` | Satu item lintas wilayah |
| `item_detail` | `item` | `detail` | Satu item+wilayah dan acuan |

- [ ] **Step 4: Tulis tabel baca**

`penawaran_rincian`, `bidding_submission`, `paket`, `md_jenis_pengadaan`, `contract`, `contract_item`, `vendor`. Ditulis: tidak ada.

- [ ] **Step 5: Tulis hubungan modul**

Hanya baca tabel domain bersama. Vue tidak memanggil API `paket`, `bidding`, `contract`, atau `vendor`.

- [ ] **Step 6: Tulis CHANGELOG tanggal 2026-10-25**

Added: dashboard, matriks maksimal 12, drill-down, kualitas data, acuan kontrak, live/dummy.

---

### Task 2: Helper murni dan tes

**Files:**
- Create: `apps/mod/dashboard-harga/helpers.test.ts`
- Create: `apps/mod/dashboard-harga/helpers.ts`
- Modify: `apps/api/package.json`

- [ ] **Step 1: Tulis tes gagal**

Uji:

- normalisasi nama/satuan trim+lower;
- kunci membedakan satuan;
- nama/satuan kosong ditandai kualitas, bukan kunci valid;
- median ganjil, genap, satu nilai, kosong;
- cakupan = pasangan terisi / pasangan yang muncul, null bila penyebut nol;
- harga nol/null tidak masuk min/rata-rata/maks;
- filter tahun 2000–2100, wilayah trim, jenis, `semua`;
- batas matriks default 12, semua hanya jika `semua=1`;
- kalimat disclaimer persis dan stabil.

- [ ] **Step 2: Implementasikan helper**

Export:

```text
normalisasiItem
kunciItem
median
persenCakupan
ringkasHarga
parseHargaFilter
parseItemIdentity
CATATAN_SELISIH_KONTRAK
MATRIX_DEFAULT_LIMIT
```

- [ ] **Step 3: Tambah glob tes**

Tambahkan `'../mod/dashboard-harga/*.test.ts'` ke script test.

- [ ] **Step 4: Jalankan tes**

```bash
cd apps/api
npx tsx --test ../mod/dashboard-harga/helpers.test.ts
```

Expected: PASS.

---

### Task 3: Registrasi SQL — jangan dijalankan

**Files:**
- Create: `docs/database/script/318_insert_dashboard-harga_module.sql`

- [ ] **Step 1: Tulis header aman**

Sebut `DB_PG_SCHEMA`, idempotensi, runner, dan larangan eksekusi tanpa konfirmasi. Semua rujukan `fw_*` terkualifikasi schema.

- [ ] **Step 2: Registrasikan modul**

```text
module_id  dashboard-harga
module     DashboardHarga
name       Dashboard Harga
description Perbandingan harga penawaran per wilayah dan kualitas datanya.
menu       005;Dashboard;ti ti-layout-dashboard/
icon       ti ti-currency-dollar
onmenu     1
onview     tabpanel
sort_order 6
```

- [ ] **Step 3: Registrasikan empat action**

Gunakan mapping dari SPEC, `log=0`, dan `ON CONFLICT` idempoten.

- [ ] **Step 4: Grant grup**

Seluruh action kepada `developer`, `tim-pengadaan`, `executive` dengan `WHERE EXISTS`. Tidak ada grant vendor.

- [ ] **Step 5: Jangan eksekusi**

Jangan menjalankan skrip 318 dalam implementasi.

---

### Task 4: Live/dummy/facade/handler

**Files:**
- Create: `apps/mod/dashboard-harga/dashboardHargaSource.ts`
- Create: `apps/mod/dashboard-harga/dashboardHargaDummy.ts`
- Create: `apps/mod/dashboard-harga/dashboardHargaServiceLive.ts`
- Create: `apps/mod/dashboard-harga/dashboardHargaService.ts`
- Create: `apps/mod/dashboard-harga/dashboard-harga.ts`

- [ ] **Step 1: Buat source resolver**

Gunakan pola guard dashboard existing; dummy production menghasilkan validasi ramah.

- [ ] **Step 2: Bangun base query terikat**

Relasi:

```text
penawaran_rincian
→ bidding_submission
→ paket
→ contract (paket_id dan vendor_id submission)
```

Semua tenant-scoped. Jangan interpolasi nilai filter; gunakan binding/Knex.

- [ ] **Step 3: Implementasikan `data_list`**

Opsi tahun kontrak, distinct wilayah non-kosong setelah trim, dan jenis pengadaan. Urutkan deterministik.

- [ ] **Step 4: Implementasikan `stats_summary`**

Payload:

```text
kpi { item, wilayah, baris_harga, cakupan_persen }
matrix[{ item_key, nama, satuan, terendah, wilayah_terendah, rata_rata, tertinggi, wilayah_tertinggi }]
kualitas { harga_kosong, satuan_kosong, wilayah_kosong, rows[<=50] }
data_source, is_dummy, disclaimer
```

Matriks default maksimal 12; `semua=1` boleh seluruh item dengan batas aman terdokumentasi agar respons tidak tak terbatas.

- [ ] **Step 5: Definisikan cakupan**

Pembilang = pasangan item×wilayah dengan harga >0. Penyebut = pasangan item×wilayah yang muncul pada data filter. Jika nol, persen null.

- [ ] **Step 6: Implementasikan `item_compare`**

Satu item nama+satuan per wilayah: jumlah observasi, min/rata-rata/maks, dan selisih rata-rata wilayah terhadap rata-rata seluruh wilayah terpilih.

- [ ] **Step 7: Implementasikan `item_detail`**

Untuk item+wilayah: min, median, maks, daftar penawaran dengan vendor/paket/harga, serta acuan kontrak.

- [ ] **Step 8: Implementasikan acuan kontrak**

Rata-rata `contract_item.contract_item_harga` pada tahun filter dengan normalisasi uraian+satuan sama. Jika kosong, kirim `contract_reference:null` dan pesan “Belum ada harga kontrak untuk item ini”, bukan nol.

- [ ] **Step 9: Implementasikan kualitas**

Hitung harga nol/null, satuan kosong, wilayah kosong dari filter tahun/jenis sebelum syarat harga >0. Daftar masalah maksimal 50: nama item, paket, vendor, jenis masalah.

- [ ] **Step 10: Buat dummy identik**

Isi beberapa wilayah, item dengan satuan berbeda, kualitas data, detail penawaran, dan satu item tanpa acuan kontrak.

- [ ] **Step 11: Buat facade dan handler**

Facade memilih live/dummy untuk empat action. Handler authorize lebih dulu, resolve tenant, validasi item/wilayah, dan menolak action asing dengan `ERR_ACTION_404`.

---

### Task 5: UI ApexCharts dan drill-down

**Files:**
- Create: `apps/mod/dashboard-harga/dashboard-harga.vue`
- Create: `apps/mod/dashboard-harga/components/HargaDashboardView.vue`
- Create: `apps/mod/dashboard-harga/components/HargaItemDetail.vue`
- Create: `apps/mod/dashboard-harga/dashboard-harga.css`

- [ ] **Step 1: Buat orkestrator**

Gunakan `MODULE_ID='dashboard-harga'`, metadata header boot, `useFwDashboardSource`, `AppPageAlert`, `apiPayload`, serta state selection item/wilayah dengan komentar satu baris.

- [ ] **Step 2: Buat filter dan disclaimer**

Tahun, multi/single wilayah sesuai desain UI sederhana, jenis pengadaan, toggle “semua item”. Subjudul memuat batas kunci item. Disclaimer penghematan tampil pada detail/acuan.

- [ ] **Step 3: Buat KPI dan kualitas**

Kartu jumlah item, wilayah, baris harga, cakupan. Bila cakupan null tampil `—`. Kartu kualitas empat angka dan tabel masalah maksimal 50.

- [ ] **Step 4: Buat matriks**

Kolom item+satuan, harga terendah+wilayah, rata-rata, tertinggi+wilayah, aksi bandingkan. Format rupiah memakai utility SSOT.

- [ ] **Step 5: Render ApexCharts**

Setelah item dipilih, gunakan:

- bar harga rata-rata per wilayah;
- range/bar min–maks bila API ApexCharts versi proyek mendukung dengan baik; jika tidak, dua seri bar min/maks;
- garis acuan rata-rata semua wilayah.

Impor lokal `VueApexCharts`, tinggi sekitar 280, tooltip rupiah Indonesia, tema dark/light, toolbar mati.

- [ ] **Step 6: Buat detail item**

Klik wilayah memuat `item_detail`; tampil min/median/maks, vendor min/maks, daftar penawaran, acuan kontrak atau empty message, serta dua kalimat kehati-hatian.

- [ ] **Step 7: Loading/error/empty**

Loading per panel tidak menghapus filter. Error muat memakai `AppPageAlert`/Message dalam panel. Jangan toast ganda.

- [ ] **Step 8: Accessibility**

Tombol ikon punya `aria-label`, tabel bisa dinavigasi, chart memiliki judul teks dan ringkasan angka yang tetap terbaca tanpa visual.

---

### Task 6: Verifikasi akhir

- [ ] Jalankan helper test dan `npm run server:build`.
- [ ] Jalankan lint modul dan periksa linter file baru.
- [ ] Cari `primevue/chart|chart.js`; hasil folder dashboard-harga harus kosong.
- [ ] Verifikasi Vue hanya request ke `dashboard-harga`.
- [ ] Uji nama sama+satuan beda menjadi item berbeda.
- [ ] Uji whitespace/case nama+satuan bergabung sesuai kunci.
- [ ] Uji harga nol/null hanya masuk kualitas, bukan statistik harga.
- [ ] Uji median genap/ganjil dan cakupan penyebut nol.
- [ ] Uji item tanpa acuan menampilkan kalimat, bukan Rp0.
- [ ] Uji disclaimer penghematan dan pemeriksaan spesifikasi selalu terlihat di detail.
- [ ] Verifikasi menu rencana = section `005`, sort `6`.
- [ ] Laporkan SQL 318 dibuat tetapi belum dijalankan; minta konfirmasi terpisah bila akan diterapkan.
