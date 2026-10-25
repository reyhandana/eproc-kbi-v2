# Dashboard Permintaan Implementation Plan

> **For agentic workers:** Implement task-by-task and mark each checkbox only after its verification step passes.

**Goal:** Menambah dashboard baca-saja `dashboard-permintaan` untuk monitoring Purchase Request, dengan lingkup organisasi bagi `unit-pemohon`, KPI status/nilai, chart, insight, dan tabel yang membuka `request-view`.

**Architecture:** Modul terisolasi dengan helper murni dan tes di folder sendiri. Handler tipis mengotorisasi action dan resolve tenant/lingkup. Query Knex hanya di `dashboardPermintaanServiceLive.ts`; dummy identik bentuknya; facade memilih live/dummy. Vue hanya memanggil tiga action miliknya.

**Tech Stack:** TypeScript, Knex PostgreSQL, `node:test` melalui `tsx`, Vue 3 `<script setup>`, PrimeVue DataTable, ApexCharts (`vue3-apexcharts`).

## Global Constraints

- SSOT desain: `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §2, §3, §8, dan §11 gelombang 3.
- `module_id` = folder = handler = Vue = `dashboard-permintaan`.
- Vue hanya boleh memanggil `module('dashboard-permintaan', …)`.
- Jangan impor file dari folder modul fitur lain. Navigasi ke `request-view` memakai composable shell.
- Tidak ada tabel baru dan dashboard tidak menulis data.
- Dokumen `procurement-request` / `paket` tidak dihitung sebagai Purchase Request.
- Status kartu: draft; perlu review=`pending`+`dikirim`; koreksi=`dikembalikan`; ditolak; disetujui.
- Nilai = jumlah `request.request_hps`.
- Lingkup `unit-pemohon` berasal dari `user_jabatan.organisasi_id`. Tanpa organisasi: payload kosong dengan petunjuk menghubungi admin, bukan seluruh tenant.
- `developer`, `admin-sistem`, `tim-pengadaan` melihat tenant; desain juga memberi `approver` akses baca tenant.
- Menu wajib `005;Dashboard;ti ti-layout-dashboard/`, `sort_order=5`, mengalahkan teks desain lama `009;Requisition`.
- Chart wajib ApexCharts, impor lokal, `toolbar.show=false`; jangan memakai `chart.js`, `primevue/chart`, atau Highcharts.
- Live default; dummy hanya dev dengan production guard.
- SPEC dan CHANGELOG wajib melalui pola `eproc-module-spec`.
- Komentar satu baris wajib pada fungsi bernama dan state utama.
- SQL SSOT: `docs/database/script/314_insert_dashboard-permintaan_module.sql`.
- Jangan menjalankan SQL 314. Tampilkan target dan nama skrip lalu minta konfirmasi pada chat terpisah bila implementasi kelak perlu diterapkan.

## File map

| File | Peran |
|------|-------|
| `docs/modules/dashboard-permintaan/SPEC.md` | Flow, aktor, scope, action, tabel |
| `docs/modules/dashboard-permintaan/CHANGELOG.md` | Riwayat modul |
| `docs/database/script/314_insert_dashboard-permintaan_module.sql` | Registrasi modul/action/RBAC |
| `apps/mod/dashboard-permintaan/helpers.ts` | Status, filter, scope, insight, sort |
| `apps/mod/dashboard-permintaan/helpers.test.ts` | Tes aturan murni |
| `apps/mod/dashboard-permintaan/dashboardPermintaanSource.ts` | Guard live/dummy |
| `apps/mod/dashboard-permintaan/dashboardPermintaanDummy.ts` | Payload demo |
| `apps/mod/dashboard-permintaan/dashboardPermintaanServiceLive.ts` | Query live |
| `apps/mod/dashboard-permintaan/dashboardPermintaanService.ts` | Facade |
| `apps/mod/dashboard-permintaan/dashboard-permintaan.ts` | Handler RBAC |
| `apps/mod/dashboard-permintaan/dashboard-permintaan.vue` | Orkestrator |
| `apps/mod/dashboard-permintaan/components/PermintaanDashboardView.vue` | KPI, chart, tabel |
| `apps/mod/dashboard-permintaan/dashboard-permintaan.css` | Token dan layout |
| `apps/api/package.json` | Glob tes modul bila belum tercakup |

---

### Task 1: Tulis SPEC dan changelog

**Files:**
- Create: `docs/modules/dashboard-permintaan/SPEC.md`
- Create: `docs/modules/dashboard-permintaan/CHANGELOG.md`

- [ ] **Step 1: Tulis tujuan dan flow**

Flow: `data_list` memuat opsi, `stats_summary` memuat KPI/chart/insight, `list_monitoring` memuat tabel berhalaman, lalu baris membuka `request-view`.

- [ ] **Step 2: Dokumentasikan aktor dan scope**

Cantumkan `developer`, `unit-pemohon`, `tim-pengadaan`, `admin-sistem`, `approver`. Jelaskan scope organisasi dan empty state wajib untuk unit tanpa jabatan organisasi.

- [ ] **Step 3: Dokumentasikan tabel**

Dibaca: `request`, `organisasi`, `md_metode`, `user_jabatan`, `fw_group_has_users`, dan tabel framework yang diperlukan untuk identitas. Ditulis: tidak ada.

- [ ] **Step 4: Dokumentasikan action**

| action_id | option | action | Isi |
|-----------|--------|--------|-----|
| `data_list` | `data` | `list` | Akses dan opsi filter |
| `stats_summary` | `stats` | `summary` | KPI, chart, insight |
| `list_monitoring` | `list` | `monitoring` | PR berhalaman |

- [ ] **Step 5: Tulis CHANGELOG tanggal 2026-10-25**

Bagian Added: dashboard PR, scope organisasi, live/dummy, chart ApexCharts, tabel deep-link.

---

### Task 2: Helper murni dan tes

**Files:**
- Create: `apps/mod/dashboard-permintaan/helpers.test.ts`
- Create: `apps/mod/dashboard-permintaan/helpers.ts`
- Modify: `apps/api/package.json` bila glob belum ada

- [ ] **Step 1: Tulis tes gagal**

Uji:

- pemetaan lima kartu status;
- `persen` mengembalikan `null` bila total nol;
- parser tahun, organisasi, metode, status, keyword, tanggal, page/limit;
- whitelist sort hanya `created_at`, `request_hps`, `organisasi_nama`, `metode_nama`;
- filter status kartu/facet mengabaikan dimensinya sendiri;
- scope `unit-pemohon` tanpa organisasi menghasilkan `empty=true`;
- insight maksimal tiga kalimat dan tidak menyebut tabel/kolom.

- [ ] **Step 2: Implementasikan helper**

Export minimal:

```text
parsePermintaanFilter
kelompokStatusRequest
persen
resolveMonitoringSort
buildPermintaanInsight
resolveOrganisationScope
BULAN
MONITORING_SORT
```

`resolveOrganisationScope` murni menerima daftar grup + organisasi hasil lookup; query ke `user_jabatan` tetap di live service/handler.

- [ ] **Step 3: Tambah glob tes**

Tambahkan `'../mod/dashboard-permintaan/*.test.ts'` ke script `test` bila belum tercakup.

- [ ] **Step 4: Jalankan tes**

```bash
cd apps/api
npx tsx --test ../mod/dashboard-permintaan/helpers.test.ts
```

Expected: PASS.

---

### Task 3: Registrasi SQL — jangan dijalankan

**Files:**
- Create: `docs/database/script/314_insert_dashboard-permintaan_module.sql`

- [ ] **Step 1: Tulis header aman**

Sebut `DB_PG_SCHEMA`, PostgreSQL, idempoten, perintah runner, dan larangan eksekusi tanpa konfirmasi. Kualifikasi semua tabel dengan schema dinamis/pola skrip repo.

- [ ] **Step 2: Registrasikan modul**

Nilai:

```text
module_id  dashboard-permintaan
module     DashboardPermintaan
name       Dashboard Permintaan
menu       005;Dashboard;ti ti-layout-dashboard/
icon       ti ti-file-description
onmenu     1
onview     tabpanel
sort_order 5
```

- [ ] **Step 3: Registrasikan tiga action**

Gunakan `ON CONFLICT` idempoten. `log=0`.

- [ ] **Step 4: Grant grup**

Berikan seluruh action kepada `developer`, `unit-pemohon`, `tim-pengadaan`, `admin-sistem`, `approver` hanya bila grup ada. Developer tidak boleh terlewat.

- [ ] **Step 5: Jangan eksekusi**

Tidak menjalankan `./script/run-pg-sql.sh ...314...` dalam plan ini.

---

### Task 4: Live/dummy/facade/handler

**Files:**
- Create: `apps/mod/dashboard-permintaan/dashboardPermintaanSource.ts`
- Create: `apps/mod/dashboard-permintaan/dashboardPermintaanDummy.ts`
- Create: `apps/mod/dashboard-permintaan/dashboardPermintaanServiceLive.ts`
- Create: `apps/mod/dashboard-permintaan/dashboardPermintaanService.ts`
- Create: `apps/mod/dashboard-permintaan/dashboard-permintaan.ts`

- [ ] **Step 1: Buat source resolver**

Ikuti production guard dashboard existing: dummy hanya jika bukan production dan `FW_DASHBOARD_DUMMY_ENABLED=true`; permintaan dummy yang dilarang melempar validasi ramah pengguna.

- [ ] **Step 2: Definisikan bentuk payload**

`stats_summary`:

```text
filter, scope
kartu { total, draft, perlu_review, koreksi, ditolak, disetujui, total_nilai }
metode_facet
donut_metode
bar_status
tren_bulanan[12]
organisasi[<=12]
highlight
insight[<=3]
data_source, is_dummy
```

`data_list`: tahun, organisasi sesuai scope, metode, status. `list_monitoring`: array + meta root dari `listResponse`.

- [ ] **Step 3: Implementasikan lookup scope**

Handler/service resolve tenant. Cek grup user. Untuk `unit-pemohon` yang tidak memiliki grup luas, ambil organisasi aktif dari `user_jabatan`; bila lebih dari satu, batasi ke himpunan organisasi user atau pilih sesuai kontrak proyek yang didokumentasikan. Tanpa organisasi kembalikan `scope.empty=true`.

- [ ] **Step 4: Implementasikan query live**

Semua query wajib `tenant_id` dan scope. Filter tahun berdasarkan `request.created_at`; tanggal memotong `created_at`; organisasi/metode/status/q diterapkan konsisten.

- [ ] **Step 5: Terapkan facet**

Kartu status mengabaikan filter status saat menghitung distribusi. Kartu metode mengabaikan filter metode. Filter lain tetap berlaku.

- [ ] **Step 6: Implementasikan chart dan highlight**

Donut metode, bar status, tren 12 bulan, top 12 organisasi. Highlight: metode terbanyak, status terbanyak, jumlah draft+koreksi+ditolak, total HPS.

- [ ] **Step 7: Implementasikan list monitoring**

Kolom: `request_id`, nomor, judul, organisasi, metode, `created_at`, `request_hps`, status. Pagination default 10, maksimum 100, sort whitelist.

- [ ] **Step 8: Implementasikan dummy**

Bentuk harus identik, 12 bulan lengkap, semua status/metode terlihat, dan ada baris list untuk uji navigasi. Scope dummy tidak boleh membocorkan data live.

- [ ] **Step 9: Implementasikan facade dan handler**

Handler mengotorisasi `${option}_${action}` sebelum dispatch. Hanya tiga action di SPEC. Error validasi memakai `errValidate`; action asing `ERR_ACTION_404`.

---

### Task 5: UI ApexCharts

**Files:**
- Create: `apps/mod/dashboard-permintaan/dashboard-permintaan.vue`
- Create: `apps/mod/dashboard-permintaan/components/PermintaanDashboardView.vue`
- Create: `apps/mod/dashboard-permintaan/dashboard-permintaan.css`

- [ ] **Step 1: Buat orkestrator**

Gunakan `MODULE_ID='dashboard-permintaan'`, `useApi`, `useRbac`, `useFwDashboardSource`, metadata header dari boot, `AppPageAlert`, dan `apiPayload`. Tanpa shell CRUD.

- [ ] **Step 2: Buat filter**

Tahun, organisasi (dikunci/terbatas untuk unit), metode, status, rentang tanggal, cari. Enter menerapkan keyword; tombol reset dan muat ulang tersedia.

- [ ] **Step 3: Buat KPI/facet**

Tampilkan lima kartu status, total nilai, dan kartu metode + Semua. Klik kartu mengatur filter tabel/chart.

- [ ] **Step 4: Render ApexCharts**

Impor lokal `VueApexCharts`. Donut metode, bar horizontal status, line jumlah PR 12 bulan, bar horizontal organisasi maksimal 12. Tinggi sekitar 280, tema dark/light, label Indonesia, toolbar mati.

- [ ] **Step 5: Render insight dan tabel**

DataTable lazy dengan pagination server, highlight keyword, empty state ramah, formatter tanggal/rupiah SSOT. Klik judul/ikon mata memakai composable pembuka `request-view` dengan `request_id` dan `from_module_id`.

- [ ] **Step 6: Empty state scope**

Bila `scope.empty`, jangan render angka tenant. Tampilkan ajakan menghubungi admin untuk melengkapi organisasi.

---

### Task 6: Verifikasi akhir

- [ ] Jalankan `npx tsx --test ../mod/dashboard-permintaan/helpers.test.ts`.
- [ ] Jalankan `npm run server:build`.
- [ ] Jalankan lint modul dan periksa linter file baru.
- [ ] Cari `primevue/chart|chart.js` dalam folder modul; hasil harus kosong.
- [ ] Verifikasi semua request Vue memakai `MODULE_ID` sendiri.
- [ ] Uji `developer`: melihat seluruh tenant.
- [ ] Uji `unit-pemohon` dengan organisasi: hanya PR organisasinya.
- [ ] Uji `unit-pemohon` tanpa organisasi: empty state, tidak ada data tenant.
- [ ] Uji facet, filter, pagination, sort asing fallback, dan deep-link `request-view`.
- [ ] Verifikasi menu yang direncanakan = section `005`, sort `5`.
- [ ] Laporkan SQL 314 sudah dibuat tetapi belum dijalankan; minta konfirmasi terpisah bila akan diterapkan.
