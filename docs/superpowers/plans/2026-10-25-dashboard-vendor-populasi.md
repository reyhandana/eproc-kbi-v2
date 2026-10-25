# Dashboard Vendor Population Rewrite Implementation Plan

> **For agentic workers:** Implement task-by-task and mark each checkbox only after its verification step passes.

**Goal:** Menuntaskan perubahan `dashboard-vendor` dari dashboard own-data menjadi statistik populasi penyedia untuk staf pengadaan, mencabut akses grup `vendor`, dan mempertahankan `vendor-dashboard` sebagai beranda penyedia.

**Architecture:** Pertahankan module_id dan action baca. Rapikan helper/test, live/dummy/facade/handler populasi yang sudah mulai tersedia, selaraskan SPEC yang masih memuat narasi own-data, lalu finalkan UI ApexCharts dan registrasi RBAC. Jangan menyentuh folder `vendor-dashboard`.

**Tech Stack:** TypeScript, Knex PostgreSQL, `node:test` melalui `tsx`, Vue 3 `<script setup>`, PrimeVue DataTable, ApexCharts (`vue3-apexcharts`).

## Global Constraints

- SSOT desain: `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §2, §3, §9, dan §11 gelombang 4.
- `dashboard-vendor` = agregat populasi penyedia, bukan data akun yang login.
- `vendor-dashboard` tetap beranda own-data grup `vendor`; jangan ubah kode, SPEC, menu, grant, atau first-load modul itu.
- Grup `vendor` harus kehilangan `fw_group_has_modules` dan seluruh `fw_group_has_actions` untuk `dashboard-vendor`.
- Aktor akhir: `developer`, `tim-pengadaan`, `admin-master-data`, `executive`, `admin-sistem`.
- Nama menu `Manajemen Penyedia`, `onview=tabpanel`.
- Menu wajib `005;Dashboard;ti ti-layout-dashboard/`, `sort_order=4`.
- Vue hanya memanggil `module('dashboard-vendor', …)`.
- Jangan impor file dari folder modul fitur lain. Deep-link melalui shell/composable.
- Tidak ada tabel baru dan tidak ada mutasi data bisnis.
- Predikat hanya review `finalized` dengan `total_score` terisi; rata-rata per vendor; batas 81/71/61 sesuai desain.
- Jika top kinerja kosong, seluruh panel kinerja disembunyikan.
- Chart wajib ApexCharts dengan impor lokal dan `toolbar.show=false`; jangan memakai `chart.js`, `primevue/chart`, atau Highcharts.
- Live default; dummy hanya dev dengan bentuk payload identik.
- SPEC dan CHANGELOG wajib mengikuti `eproc-module-spec`; narasi own-data lama harus dihapus, bukan dibiarkan berdampingan.
- Komentar satu baris wajib pada fungsi bernama dan state utama.
- SQL finalisasi: `docs/database/script/315_dashboard-vendor_rbac_populasi.sql`.
- Skrip 315 idempoten menegakkan state akhir walaupun skrip lama pernah diterapkan.
- Jangan menjalankan SQL 315. Eksekusi memerlukan target + nama skrip dan konfirmasi terpisah.

## File map

| File | Peran |
|------|-------|
| `docs/modules/dashboard-vendor/SPEC.md` | SPEC populasi pengganti narasi own-data |
| `docs/modules/dashboard-vendor/CHANGELOG.md` | Riwayat perubahan peran |
| `docs/database/script/315_dashboard-vendor_rbac_populasi.sql` | Metadata, onview, sort, action, grant/revoke |
| `apps/mod/dashboard-vendor/helpers.ts` | Filter, klasifikasi, predikat, insight |
| `apps/mod/dashboard-vendor/helpers.test.ts` | Tes aturan populasi |
| `apps/mod/dashboard-vendor/dashboardVendorSource.ts` | Guard live/dummy |
| `apps/mod/dashboard-vendor/dashboardVendorDummy.ts` | Payload demo populasi |
| `apps/mod/dashboard-vendor/dashboardVendorServiceLive.ts` | Query populasi |
| `apps/mod/dashboard-vendor/dashboardVendorService.ts` | Facade |
| `apps/mod/dashboard-vendor/dashboard-vendor.ts` | Handler tiga action |
| `apps/mod/dashboard-vendor/dashboard-vendor.vue` | Orkestrator + ApexCharts |
| `apps/mod/dashboard-vendor/components/VendorDashboardView.vue` | Legacy own-data; hapus pemakaian atau ganti isi populasi |
| `apps/mod/dashboard-vendor/dashboard-vendor.css` | Layout dashboard populasi |
| `apps/api/package.json` | Glob tes sudah ada; verifikasi |

---

### Task 1: Ganti SPEC dan changelog ke populasi

**Files:**
- Modify: `docs/modules/dashboard-vendor/SPEC.md`
- Modify: `docs/modules/dashboard-vendor/CHANGELOG.md`

- [ ] **Step 1: Hapus kontradiksi own-data**

Hilangkan flow resolve vendor login, kelengkapan profil, tender milik akun, grup `vendor`, dan first-load `dashboard-vendor`.

- [ ] **Step 2: Tulis flow populasi**

`data_list` memuat opsi; `stats_summary` memuat KPI/chart/list pendek; `list_vendor` memuat tabel berhalaman; klik penyedia membuka modul staf `vendor`; klik kinerja membuka `contract-vendor-eval`.

- [ ] **Step 3: Tulis aktor final**

Dokumentasikan lima grup staf/pimpinan. Tegaskan grup `vendor` tidak memiliki modul maupun action.

- [ ] **Step 4: Perbarui tabel baca**

Minimal: `vendor`, `vendor_detail`, `vendor_blacklist`, `vendor_riwayat`, `vendor_performance_review`, `contract`, `md_kbli`. Tidak ada tabel ditulis.

- [ ] **Step 5: Perbarui action**

`data_list`, `stats_summary`, `list_vendor`. Catat live/dummy dan batas tanggung jawab terhadap `vendor-dashboard`.

- [ ] **Step 6: Tambah CHANGELOG tanggal 2026-10-25**

Changed: peran modul, audience, payload, UI. Removed: akses grup vendor dan widget own-data. Added: statistik populasi.

---

### Task 2: Audit helper dan tambah tes

**Files:**
- Modify: `apps/mod/dashboard-vendor/helpers.test.ts`
- Modify: `apps/mod/dashboard-vendor/helpers.ts`

- [ ] **Step 1: Pertahankan tes yang benar**

Pastikan tes mencakup `predikatSkor`, `bucketKlasifikasi`, `persenKartu`, `parsePopulasiFilter`, dan insight maksimal tiga kalimat.

- [ ] **Step 2: Tambah tes edge case**

Uji:

- `81/71/61/60` ke predikat tepat;
- null dan skor negatif tidak mendapat predikat;
- klasifikasi berisi mikro/kecil, menengah, besar, kosong/lain;
- status asing dan tipe asing diabaikan;
- tahun di luar 2000–2100 fallback;
- total nol menghasilkan persen null;
- filter status diabaikan hanya oleh facet status, bukan tabel;
- koordinat valid membutuhkan latitude dan longitude;
- sort list vendor whitelist dan fallback nama.

- [ ] **Step 3: Tambahkan helper yang hilang**

Jika query masih mengulang aturan koordinat/sort/status, pindahkan aturan murninya ke `helpers.ts`. Jangan memindahkan Knex ke helper.

- [ ] **Step 4: Jalankan tes**

```bash
cd apps/api
npx tsx --test ../mod/dashboard-vendor/helpers.test.ts
```

Expected: PASS.

---

### Task 3: SQL finalisasi RBAC — jangan dijalankan

**Files:**
- Create: `docs/database/script/315_dashboard-vendor_rbac_populasi.sql`

- [ ] **Step 1: Tulis header**

Sebut `DB_PG_SCHEMA`, tujuan konsolidasi state akhir, runner, idempotensi, dan bahwa agent tidak menjalankan tanpa konfirmasi.

- [ ] **Step 2: Update metadata**

Set:

```text
name       Manajemen Penyedia
description Statistik populasi penyedia terdaftar.
menu       005;Dashboard;ti ti-layout-dashboard/
icon       ti ti-building
onmenu     1
onview     tabpanel
sort_order 4
```

- [ ] **Step 3: Upsert action**

Pastikan `data_list`, `stats_summary`, `list_vendor` memiliki option/action/description benar dan `log=0`.

- [ ] **Step 4: Revoke vendor**

Hapus seluruh baris `fw_group_has_actions` dan `fw_group_has_modules` untuk `group_id='vendor'` dan `module_id='dashboard-vendor'`.

- [ ] **Step 5: Grant grup final**

Upsert module + seluruh action kepada `developer`, `tim-pengadaan`, `admin-master-data`, `executive`, `admin-sistem` dengan `WHERE EXISTS`.

- [ ] **Step 6: Jangan menyentuh vendor-dashboard**

Skrip tidak boleh mengubah module/action/grant/first-load `vendor-dashboard` atau meta grup vendor.

- [ ] **Step 7: Jangan eksekusi**

Simpan sebagai SSOT saja. Jangan menjalankan skrip lama 309 maupun skrip baru 315 dalam task implementasi.

---

### Task 4: Rapikan live/dummy/facade/handler

**Files:**
- Modify: `apps/mod/dashboard-vendor/dashboardVendorSource.ts`
- Modify: `apps/mod/dashboard-vendor/dashboardVendorDummy.ts`
- Modify: `apps/mod/dashboard-vendor/dashboardVendorServiceLive.ts`
- Modify: `apps/mod/dashboard-vendor/dashboardVendorService.ts`
- Modify: `apps/mod/dashboard-vendor/dashboard-vendor.ts`

- [ ] **Step 1: Audit produksi dummy**

Pastikan request dummy ditolak di production dan semua respons membawa `data_source` + `is_dummy`.

- [ ] **Step 2: Audit filter populasi**

Cari nama/kode, status, klasifikasi array, provinsi, tipe, periode `created_at`; tahun hanya memengaruhi tren pendaftaran.

- [ ] **Step 3: Audit KPI facet**

Total mengabaikan status. Terverifikasi=`active`; verifikasi=`draft|pending`; nonaktif=`deactivated|rejected`; blacklist=status blacklisted atau blacklist aktif pada tanggal hari ini. Persen memakai total non-status.

- [ ] **Step 4: Audit chart/list pendek**

Pastikan payload menyediakan:

```text
donut_klasifikasi, donut_status, tren_daftar, tren_puncak
top_kontrak, kinerja, peta, provinsi, kbli
terbaru, aktivitas, transaksi
```

- [ ] **Step 5: Perbaiki query KBLI bila perlu**

Expand `vendor_kbli`, join `md_kbli`, paginasi di dalam kartu. Semua query tenant-scoped; jangan gunakan data vendor login.

- [ ] **Step 6: Audit kontrak dan kinerja**

Top kontrak/transaksi mengecualikan `cancelled` dan `draft`. Kinerja hanya final dan non-null. Tren transaksi enam bulan berdasarkan `contract_mulai`.

- [ ] **Step 7: Audit peta**

Hanya pasangan koordinat lengkap; hitung `tanpa_koordinat`; marker membawa nama, tipe, klasifikasi, jumlah kontrak, predikat. Jangan mengklaim peta geografis presisi bila UI hanya scatter.

- [ ] **Step 8: Samakan dummy**

Dummy punya semua field, termasuk KBLI pagination, predikat, koordinat, aktivitas, dan tren transaksi enam angka.

- [ ] **Step 9: Audit handler**

Authorize sebelum dispatch; resolve tenant; hanya `data.list`, `stats.summary`, `list.vendor`; action lain `ERR_ACTION_404`; tidak resolve own vendor.

---

### Task 5: Finalkan UI populasi ApexCharts

**Files:**
- Modify: `apps/mod/dashboard-vendor/dashboard-vendor.vue`
- Modify/Delete or replace usage: `apps/mod/dashboard-vendor/components/VendorDashboardView.vue`
- Modify: `apps/mod/dashboard-vendor/dashboard-vendor.css`

- [ ] **Step 1: Hilangkan UI own-data tersisa**

Tidak boleh ada salam vendor login, kelengkapan profil, dokumen akun, undangan tender akun, atau tombol melengkapi profil pada render aktif.

- [ ] **Step 2: Gunakan metadata header**

Judul/subjudul dari `fw_modules` dengan fallback Manajemen Penyedia. Tampilkan source switch hanya bila dummy selectable.

- [ ] **Step 3: Lengkapi filter dan KPI**

Cari, status, klasifikasi, provinsi, tipe, rentang tanggal, tahun tren. Kartu total/terverifikasi/verifikasi/nonaktif/blacklist menampilkan persen secara aman (`—` bila null).

- [ ] **Step 4: Render ApexCharts**

Donut klasifikasi, donut status, line tren pendaftaran, bar provinsi, donut predikat. Gunakan opsi bersama, tema dark/light, label Indonesia, tinggi 220–280, toolbar mati.

- [ ] **Step 5: Render kinerja kondisional**

Jika `kinerja.tampil=false`, jangan render kartu top maupun donut predikat.

- [ ] **Step 6: Render peta/sebaran**

Tampilkan jumlah tanpa koordinat. Marker dapat diklik, memiliki tooltip/popup informatif, warna berdasarkan predikat atau abu bila belum dinilai.

- [ ] **Step 7: Render tabel/list**

Bidang usaha berhalaman, vendor terbaru, aktivitas 15, transaksi top 10 dengan sparkline/tren enam bulan, dan DataTable vendor berhalaman.

- [ ] **Step 8: Navigasi**

Klik penyedia membuka `vendor` dengan `vendor_id`; klik kinerja membuka `contract-vendor-eval`. Ini navigasi shell, bukan `module()` ke modul lain.

- [ ] **Step 9: Accessibility dan error**

Icon-only punya `aria-label`; loading/empty/error ramah; error halaman memakai `AppPageAlert`.

---

### Task 6: Verifikasi akhir

- [ ] Jalankan helper test dan `npm run server:build`.
- [ ] Jalankan lint modul dan periksa linter file yang disentuh.
- [ ] Cari `primevue/chart|chart.js`; hasil folder dashboard-vendor harus kosong.
- [ ] Cari request API di Vue; hanya `MODULE_ID='dashboard-vendor'`.
- [ ] Cari referensi own-data aktif (`s.vendor`, `completeness`, `tender_terbaru`) dan hapus dari render populasi.
- [ ] Pastikan folder `apps/mod/vendor-dashboard/` tidak berubah.
- [ ] Uji panel kinerja tersembunyi saat data final kosong.
- [ ] Uji filter status tidak menghilangkan nilai facet status.
- [ ] Uji deep-link vendor dan evaluasi.
- [ ] Verifikasi SQL 315 menetapkan section `005`, sort `4`, `onview=tabpanel`, revoke vendor.
- [ ] Laporkan SQL 315 belum dijalankan dan butuh konfirmasi terpisah.
