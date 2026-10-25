# Contract Dashboard Enrichment Implementation Plan

> **For agentic workers:** Implement task-by-task and mark each checkbox only after its verification step passes.

**Goal:** Memperkaya `contract-dashboard` dengan tren nilai, komposisi pola, jatuh tempo, kontrak terbaru, dan penyedia aktif tanpa mengubah widget progres, pembayaran, BAST, garansi, kinerja penyedia, atau aturan lingkup PIC yang sudah ada.

**Architecture:** Pertahankan handler dan action `data_list` / `stats_summary`. Tambahkan field pada payload `stats_summary` yang sama melalui helper, live service, dummy, dan facade bersama di `apps/mod/_shared/eprocContractDashboard*`; render widget tambahan di folder `apps/mod/contract-dashboard/`.

**Tech Stack:** TypeScript, Knex PostgreSQL, `node:test` melalui `tsx`, Vue 3 `<script setup>`, PrimeVue, ApexCharts (`vue3-apexcharts`).

## Global Constraints

- SSOT desain: `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §2, §3, §7, dan §11 gelombang 2.
- `module_id` tetap `contract-dashboard`; Vue hanya boleh memanggil `module('contract-dashboard', …)`.
- Jangan impor handler, helper, atau komponen dari folder modul fitur lain. Reuse lintas modul hanya melalui `_shared`.
- Service yang diperluas tetap `apps/mod/_shared/eprocContractDashboardService.ts` beserta file live/dummy/helpers/source pasangannya.
- Pertahankan widget saat ini: KPI portofolio, progres rencana vs realisasi, pembayaran, status, BAST, garansi, nilai penyedia, dan perhatian.
- Persen progres dan persen pembayaran tetap konsep terpisah.
- Lingkup `contract-owner` tetap irisan `contract.pic_user_id = user login` bila tidak memiliki grup portofolio luas; semua widget baru memakai scope yang sama.
- Tahun kontrak = `EXTRACT(YEAR FROM COALESCE(contract.contract_mulai, contract.created_at))`.
- Nilai kontrak = `COALESCE(contract.current_value, contract.contract_nilai, 0)`.
- Menu tetap `005;Dashboard;ti ti-layout-dashboard/`, `sort_order=3`.
- Chart wajib ApexCharts dengan impor lokal dan `toolbar.show=false`. Jangan memakai `chart.js`, `primevue/chart`, atau Highcharts.
- Live adalah default; dummy hanya dev dan harus memiliki bentuk payload identik.
- SPEC dan CHANGELOG wajib diperbarui mengikuti `eproc-module-spec`.
- Komentar satu baris wajib di atas setiap fungsi bernama dan state utama.
- Tidak ada SQL gelombang 2: tidak ada action, grant, atau metadata modul baru. Nomor `313` tidak dipakai oleh plan ini. Jika implementasi kemudian menemukan kebutuhan mutasi RBAC/metadata, buat `313_contract-dashboard_enrich.sql`, jelaskan alasannya, dan jangan eksekusi tanpa konfirmasi terpisah.
- Jangan menjalankan skrip SQL apa pun dalam implementasi plan ini.

## File map

| File | Peran |
|------|-------|
| `docs/modules/contract-dashboard/SPEC.md` | Kontrak payload dan widget gelombang 2 |
| `docs/modules/contract-dashboard/CHANGELOG.md` | Riwayat enrichment |
| `apps/mod/_shared/eprocContractDashboardHelpers.ts` | Tipe payload dan aturan murni |
| `apps/mod/_shared/eprocContractDashboardHelpers.test.ts` | Tes tahun, bucket jatuh tempo, pola, dan filter daftar |
| `apps/mod/_shared/eprocContractDashboardServiceLive.ts` | Query agregat live dengan scope yang sama |
| `apps/mod/_shared/eprocContractDashboardDummy.ts` | Payload demo lengkap |
| `apps/mod/_shared/eprocContractDashboardService.ts` | Facade live/dummy tetap satu pintu |
| `apps/mod/contract-dashboard/contract-dashboard.ts` | Handler existing, tanpa action baru |
| `apps/mod/contract-dashboard/contract-dashboard.vue` | Orkestrator filter tahun/status/pola/cari |
| `apps/mod/contract-dashboard/components/ContractDashboardView.vue` | Widget dan ApexCharts tambahan |
| `apps/mod/contract-dashboard/contract-dashboard.css` | Layout dan token widget baru |

---

### Task 1: Sinkronkan SPEC dan changelog

**Files:**
- Modify: `docs/modules/contract-dashboard/SPEC.md`
- Modify: `docs/modules/contract-dashboard/CHANGELOG.md`

- [ ] **Step 1: Perbarui tujuan dan flow**

Nyatakan dashboard tetap baca-saja dan enrichment menambah field pada action `stats_summary` yang sama. Dokumentasikan filter `tahun`, `status`, `pola`, dan `q`; filter status/pola/cari hanya memengaruhi `kontrak_terbaru`, sedangkan tahun memengaruhi seluruh widget baru.

- [ ] **Step 2: Perbarui tabel dan aktor**

Pastikan tabel baca mencakup `contract`, `vendor`, tabel progres/pembayaran/BAST/garansi yang sudah ada, dan `fw_group_has_users` untuk scope. Tidak ada tabel ditulis.

- [ ] **Step 3: Dokumentasikan payload tambahan**

Tambahkan `portfolio`, `tren_nilai`, `komposisi_pola`, `perlu_perhatian`, `jatuh_tempo`, `kontrak_terbaru`, dan `top_vendor_aktif`. Tegaskan `legal_handoff`, `po_spk_agreement_bast`, dan `simple_spk` memakai label SSOT `kontrakPolaLabel`.

- [ ] **Step 4: Tambah CHANGELOG tanggal 2026-10-25**

Bagian Changed: enrichment widget, filter daftar terbaru, dan chart ApexCharts tanpa menghapus widget lama.

---

### Task 2: Perluas helper murni dan tes

**Files:**
- Modify: `apps/mod/_shared/eprocContractDashboardHelpers.test.ts`
- Modify: `apps/mod/_shared/eprocContractDashboardHelpers.ts`

- [ ] **Step 1: Tulis tes gagal untuk aturan baru**

Uji:

- tahun kosong memakai tahun berjalan dan tahun valid 2000–2100 dipertahankan;
- `bucketJatuhTempo(0|30)` = `0_30`, `31|60` = `31_60`, `61|90` = `61_90`, di luar rentang = `null`;
- draft selalu masuk perhatian;
- aktif hanya masuk perhatian bila sisa hari `<=30`, termasuk kontrak terlambat;
- status selesai mencakup `completed`, `closed`, `expired`;
- pola null/asing mendapat label ramah, tiga pola baku memakai `kontrakPolaLabel`;
- whitelist sort daftar terbaru menolak kunci asing.

- [ ] **Step 2: Tambahkan tipe payload**

Perluas `ContractDashboardBody` tanpa mengubah field existing:

```text
filter
portfolio { total_dokumen, total_nilai, draft, aktif, akan_berakhir, selesai }
tren_nilai[{ bulan, jumlah, nilai }]
komposisi_pola[{ pola, label, jumlah, nilai }]
perlu_perhatian[<=10]
jatuh_tempo { buckets, terdekat[<=5] }
kontrak_terbaru { rows[<=10] }
top_vendor_aktif[<=5]
```

- [ ] **Step 3: Implementasikan helper**

Tambahkan parser filter, bucket jatuh tempo, predikat perhatian, status selesai, label pola, daftar bulan Indonesia, dan resolver sort. Helper murni tidak mengimpor Knex.

- [ ] **Step 4: Jalankan tes helper**

Run dari `apps/api`:

```bash
npx tsx --test ../mod/_shared/eprocContractDashboardHelpers.test.ts
```

Expected: PASS.

---

### Task 3: Konfirmasi bahwa SQL tidak diperlukan

**Files:** none

- [ ] **Step 1: Verifikasi action existing**

Pastikan `contract-dashboard.ts` tetap hanya menerima `data.list` dan `stats.summary`; seluruh widget baru berada dalam payload ringkasan yang sama.

- [ ] **Step 2: Verifikasi metadata menu**

Pastikan skrip penyatu menu yang sudah ada menetapkan `contract-dashboard` pada `005;Dashboard;ti ti-layout-dashboard/` dengan sort `3`.

- [ ] **Step 3: Catat keputusan**

Jangan membuat `313` selama tidak ada action/grant/metadata baru. Jangan menjalankan `312` atau skrip lain; eksekusi database harus diminta dan dikonfirmasi di chat terpisah.

---

### Task 4: Perluas live service

**Files:**
- Modify: `apps/mod/_shared/eprocContractDashboardServiceLive.ts`

- [ ] **Step 1: Reuse scope existing**

Semua query baru harus berangkat dari `scopedContracts(...)` / `applyScope(...)`, tenant yang sama, dan deteksi `pic_user_id` existing. Jangan membuat jalur query yang melewati scope.

- [ ] **Step 2: Tambah agregat portofolio**

Pada tahun filter hitung total dokumen, total nilai, draft, aktif, akan berakhir 30 hari, dan selesai (`completed`, `closed`, `expired`).

- [ ] **Step 3: Tambah tren dan pola**

Tren selalu 12 bulan, jumlah dan nilai menurut bulan `contract_mulai`; fallback tahun memakai `created_at`. Komposisi pola menghitung jumlah dan nilai per `contract_pola_penutupan`.

- [ ] **Step 4: Tambah perhatian dan jatuh tempo**

`perlu_perhatian`: draft atau aktif dengan sisa `<=30`, maksimal 10, urut paling mendesak. `jatuh_tempo`: bucket aktif 0–30, 31–60, 61–90 serta lima `contract_selesai` terdekat.

- [ ] **Step 5: Tambah daftar dan top vendor**

`kontrak_terbaru` maksimal 10 menurut `created_at DESC`; hanya bagian ini menerima `q`, `status`, dan `pola`. `top_vendor_aktif` maksimal 5 berdasarkan jumlah nilai kontrak aktif, sertakan jumlah kontrak.

- [ ] **Step 6: Tangani tabel/kolom opsional**

Ikuti pola existing `hasTable` / `hasColumn`; kembalikan angka nol dan array kosong, jangan memalsukan data atau memutus widget existing.

---

### Task 5: Samakan dummy dan facade

**Files:**
- Modify: `apps/mod/_shared/eprocContractDashboardDummy.ts`
- Modify: `apps/mod/_shared/eprocContractDashboardService.ts`

- [ ] **Step 1: Tambahkan seluruh field baru ke dummy**

Gunakan angka non-nol yang konsisten: total = draft + status lain, tren 12 bulan, tiga pola, bucket jatuh tempo, lima vendor maksimal, dan daftar perhatian/terbaru dengan `contract_id`.

- [ ] **Step 2: Pertahankan marker sumber**

Live mengembalikan `data_source:'live', is_dummy:false`; dummy mengembalikan `data_source:'dummy', is_dummy:true`.

- [ ] **Step 3: Pastikan facade tetap satu fungsi**

`getContractDashboardSummary` tetap entry point. Jangan menambah action atau facade modul fitur lain.

---

### Task 6: Tambah filter dan UI ApexCharts

**Files:**
- Modify: `apps/mod/contract-dashboard/contract-dashboard.vue`
- Modify: `apps/mod/contract-dashboard/components/ContractDashboardView.vue`
- Modify: `apps/mod/contract-dashboard/contract-dashboard.css`

- [ ] **Step 1: Tambah state filter**

Tambahkan tahun, status, pola, dan kata kunci dengan komentar satu baris. Kirim melalui `apiPayload`; keyword diterapkan lewat Enter/tombol cari agar tidak request per ketikan.

- [ ] **Step 2: Pertahankan widget existing**

Jangan mengganti struktur/kunci KPI lama. Tambahkan kartu total dokumen/nilai, draft, aktif, akan berakhir, selesai setelah header existing.

- [ ] **Step 3: Render ApexCharts**

Impor lokal `VueApexCharts`. Tampilkan:

- area/line tren nilai 12 bulan;
- donut komposisi pola;
- bar horizontal bucket jatuh tempo;
- bar top lima penyedia aktif.

Gunakan tinggi sekitar 280, label/tooltip Bahasa Indonesia, token warna, tema dark/light, dan `toolbar.show=false`.

- [ ] **Step 4: Render daftar**

Perhatian, lima tanggal terdekat, dan kontrak terbaru membuka layar `contract`/detail dengan `contract_id` dan `from_module_id='contract-dashboard'`. Navigasi shell tidak boleh menjadi request API modul lain.

- [ ] **Step 5: Tambah empty/loading/error states**

Array kosong menampilkan kalimat ramah. Error halaman tetap `AppPageAlert`; jangan toast ganda.

---

### Task 7: Verifikasi akhir

- [ ] Jalankan tes helper kontrak dan `npm run server:build`.
- [ ] Jalankan lint modul yang relevan dan periksa linter pada file Vue/TS yang diubah.
- [ ] Cari `primevue/chart|chart.js` di `apps/mod/contract-dashboard` dan pastikan tidak ada.
- [ ] Verifikasi `module(` di Vue hanya memakai `contract-dashboard`.
- [ ] Uji dummy dan live: widget lama tetap tampil, field baru tidak mengubah progres/pembayaran.
- [ ] Uji user `contract-owner`: seluruh widget baru hanya memuat kontrak PIC dirinya.
- [ ] Uji filter: tahun memengaruhi semua tambahan; status/pola/cari hanya daftar terbaru.
- [ ] Uji klik perhatian/terbaru membuka kontrak yang benar.
- [ ] Laporkan bahwa gelombang 2 code-only dan SQL `313` tidak dibuat/dieksekusi.
