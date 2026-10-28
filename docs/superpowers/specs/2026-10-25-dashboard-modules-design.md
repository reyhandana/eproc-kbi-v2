# Design: Peta modul dashboard pengadaan

| Field | Nilai |
|-------|-------|
| Tanggal | 2026-10-25 |
| Status | Disetujui untuk diplan. Gelombang 1: `docs/superpowers/plans/2026-10-25-dashboard-eksekutif.md` lalu `docs/superpowers/plans/2026-10-25-dashboard-procurement-tender.md` |
| Sumber layar | `docs/requirement/dashboard-eproc-reverse-engineering.zip` (6 berkas) |
| Acuan UI | `apps/mod/dev-ref-dashboard-customer/` — halaman scroll, tanpa shell header/body/footer. Chart: ApexCharts (rule `29_addon_chart-apexcharts-dashboard`) |
| Sumber data | Rule `fw/13-dashboard-data-source`: live default, dummy hanya di dev |
| Requirement | FSD-10.1–10.9. FSD-10.10 tetap di modul `laporan` |

## 1. Keputusan

| Topik | Keputusan |
|-------|-----------|
| Satu halaman, satu `module_id` | Enam layar zip tidak digabung menjadi tab di `dashboard-procurement` |
| `dashboard` (framework) | Tetap beranda FW. Tidak diubah |
| `vendor-dashboard` | Tetap beranda akun grup `vendor` (own-data). Menu di section `005;Dashboard` (skrip `424`; sebelumnya Portal Vendor). Dokumen portal 2026-10-25 tetap berlaku |
| `dashboard-vendor` | Diubah peran menjadi statistik populasi penyedia (layar Manajemen Vendor di zip). Bukan modul baru `dashboard-penyedia`. Grant grup `vendor` dicabut saat gelombang itu |
| `contract-dashboard` | Tetap satu-satunya dashboard kontrak. Widget zip yang datanya ada ditambahkan di sini |
| `dashboard-procurement` | Menjadi dashboard tender (portofolio `paket`). Tab Vendor, PIC, dan Eksekutif dihapus dari UI. Pending Approval tetap di modul ini |
| `dashboard-eksekutif` | Modul baru. Gambar RUP, PR, paket, kontrak, unit, dan agenda |
| `dashboard-permintaan` | Modul baru. Monitoring PR pada tabel `request` |
| `dashboard-harga` | Modul baru, gelombang terakhir, widget yang kolomnya ada saja |
| Tabel baru | Tidak ada. Semua angka dari tabel domain yang sudah ada |
| Mutasi | Dashboard hanya baca. Klik baris membuka modul sumber lewat composable shell |
| RUP dan PR | Dihitung terpisah. `plan_item` tidak dijumlahkan dengan `request` menjadi satu kartu "RUP (PR)" |
| Selisih HPS dan kontrak | Ditampilkan sebagai selisih dua angka, dengan kalimat bahwa itu belum penghematan terealisasi |
| Skrip SQL | Registrasi RBAC mulai nomor **309**. Jika nomor itu sudah terpakai saat implementasi, pakai nomor kosong berikutnya. Jangan menimpa skrip yang ada |
| Implementasi | Dokumen ini adalah peta. Tiap gelombang mendapat plan implementasi sendiri setelah dokumen ini disetujui |

## 2. Section menu

**Keputusan 2026-10-25 (override peta awal):** semua dashboard produk digabung di section **`005;Dashboard`**. Skrip: `docs/database/script/312_menu_dashboard_section_unify.sql`.

```text
005 Dashboard
  1 dashboard-eksekutif
  2 dashboard-procurement
  3 contract-dashboard
  4 dashboard-vendor
  5 dashboard-permintaan   (gelombang 3, belum ada)
  6 dashboard-harga        (gelombang 5, belum ada)

009 Requisition            011 Procurement / 012 Contract / 013 Vendor Mgmt
  request, plan, …           paket, contract, vendor, … (tanpa dashboard)

015 Vendor
  vendor-dashboard           ← beranda akun penyedia (tetap di sini)
  paket-pekerjaan, paket-saya, …
```

`dashboard` (FW welcome) tetap `onmenu=0`. `dev-ref-dashboard-customer` tetap di Developer.

`first_load_module` grup `executive` → `dashboard-eksekutif`. Grup `vendor` tetap `vendor-dashboard`.

## 3. Aturan bersama

1. Handler tiap modul memanggil `authorize`, lalu `resolveTenantId`. Query Knex berada di `{modul}ServiceLive.ts`. Dummy di `{modul}Dummy.ts` memakai bentuk field yang sama. Facade `{modul}Service.ts` memilih sumber lewat `{modul}Source.ts`.
2. Vue hanya `module(module_id_sendiri)`. Pindah layar memakai composable di `apps/web/resources/js/composables/`.
3. Filter umum pada body `data`: `tahun`, `tgl_from`, `tgl_to`, `organisasi_id`, `metode_id`, `jenis_pengadaan_id`, `status`, `q`, `data_source`. Modul boleh mengabaikan filter yang tidak dipakai layarnya.
4. Kartu facet (metode, status) menghitung ulang dengan mengabaikan filter dimensinya sendiri, supaya kartu tidak hilang saat kartu itu sedang dipilih.
5. Action minimum tiap dashboard: `data_list` (akses + opsi filter), `stats_summary` (KPI, seri chart, insight, daftar pendek), dan `list_monitoring` bila ada tabel berhalaman. Tidak meniru satu method PHP per widget.
6. Insight adalah 1–3 kalimat Bahasa Indonesia yang dihitung dari agregat yang sama. Teks tidak menyebut nama tabel atau kolom.
7. Chart memakai ApexCharts (`vue3-apexcharts`, impor lokal di modul). Jenis: `bar`, `line`, `area`, `donut`. Toolbar unduh mati. Tidak memakai `primevue/chart`, `chart.js`, atau Highcharts pada modul dashboard yang dibangun dari dokumen ini.
8. Baris kosong, harga nol, dan koordinat kosong dihitung apa adanya. Widget yang kolomnya tidak ada tidak dirender.
9. Grup `developer` mendapat semua action modul baru dan modul yang diubah.
10. Helper agregat di `apps/mod/_shared` baru dibuat saat modul kedua mengulang query yang sama. Gelombang 1 menyimpan query di folder modulnya.

### Lingkup organisasi

| Grup pada modul permintaan | Baris yang terlihat |
|----------------------------|---------------------|
| `developer`, `admin-sistem`, `tim-pengadaan`, `executive` | Seluruh tenant |
| `unit-pemohon` | `organisasi_id` dari `user_jabatan` user login. Jika user tidak punya organisasi, layar menampilkan keadaan kosong dengan ajakan menghubungi admin, bukan data tenant |

Modul eksekutif, tender, penyedia, dan harga tidak memakai lingkup unit. `contract-dashboard` mempertahankan aturan yang sudah ada: `contract-owner` tanpa grup portofolio hanya melihat kontrak `pic_user_id` dirinya.

### Predikat kinerja penyedia

Hanya `vendor_performance_review.review_status = 'finalized'` dengan `total_score` terisi. Rata-rata per `vendor_id`. Penyedia tanpa review final tidak masuk panel kinerja. Jika kedua daftar top kosong, seluruh panel kinerja disembunyikan.

| Rata-rata `total_score` | Label |
|-------------------------|-------|
| 81–100 | Sangat Baik |
| 71–80 | Baik |
| 61–70 | Cukup |
| 0–60 | Perlu Perbaikan |

### Nilai uang

| Konsep | Kolom |
|--------|-------|
| Pagu paket | `paket.paket_pagu` |
| HPS paket | `paket.paket_hps` |
| Pagu RUP | `plan_item.plan_item_pagu` |
| Nilai PR | `request.request_hps` |
| Nilai kontrak | `COALESCE(contract.current_value, contract.contract_nilai)` |
| Tahun paket | `paket.tahun_anggaran`, cadangan `EXTRACT(YEAR FROM paket_detail.paket_tanggal_mulai)` |
| Tahun kontrak | `EXTRACT(YEAR FROM COALESCE(contract.contract_mulai, contract.created_at))` |

## 4. Peta modul

| `module_id` | Layar zip | Keadaan | Gelombang |
|-------------|-----------|---------|-----------|
| `dashboard-eksekutif` | Kinerja Pengadaan | Baru | 1 |
| `dashboard-procurement` | Tender Management + Pending Approval | Diubah | 1 |
| `contract-dashboard` | Kontrak, ditambah widget yang belum ada | Diperkaya | 2 |
| `dashboard-permintaan` | Permintaan Pengadaan (PR) | Baru | 3 |
| `dashboard-vendor` | Manajemen Vendor | Peran diganti | 4 |
| `vendor-dashboard` | Tidak ada di zip. Beranda penyedia | Tetap | — |
| `dashboard-harga` | Analitik Harga, versi yang kolomnya ada | Baru | 5 |
| `dashboard` | Tidak ada di zip | Tetap | — |
| `laporan` | FSD-10.10 | Tetap | — |

## 5. `dashboard-eksekutif`

Gambar satu tenant untuk pimpinan: RUP, PR, paket, selisih HPS–kontrak, unit kerja, penyedia, dan agenda. Tidak menampilkan kotak kerja harian PIC.

### Aktor

`developer`, `executive`, `admin-sistem`, `tim-pengadaan`.

### Action

| action_id | option | action | Isi |
|-----------|--------|--------|-----|
| `data_list` | `data` | `list` | Akses + opsi tahun, organisasi, metode, jenis pengadaan, sumber anggaran (nilai distinct) |
| `stats_summary` | `stats` | `summary` | KPI, chart, insight, daftar pendek (maks. 5 atau 12 sesuai widget) |
| `list_aktif` | `list` | `aktif` | Tabel pengadaan aktif, halaman |
| `list_belum_kontrak` | `list` | `belum_kontrak` | Tabel penetapan yang kontraknya belum final, halaman |

### Kartu

RUP dari `plan_item` (status `draft`, `menunggu_approval`, `disetujui`, `ditolak`, `dikembalikan`, `final`):

- Jumlah item dan jumlah `plan_item_pagu`.
- Disetujui = `disetujui` + `final`, plus persen dari total item pada filter.
- Ditolak = `ditolak`, plus persen.
- Sudah pengadaan = item yang muncul di `request.plan_item_id`, `paket.plan_item_id`, atau `paket_item_source.plan_item_id`.

PR dari `request` (status `draft`, `dikirim`, `pending`, `disetujui`, `ditolak`, `dikembalikan`): jumlah dan jumlah `request_hps`. Ini kartu sendiri, terpisah dari RUP.

Paket dari `paket`:

- Jumlah dan jumlah `paket_pagu` (jika pagu null, kartu nilai memakai `paket_hps` dan labelnya "HPS").
- Dalam proses = `published`, `berjalan`, `evaluasi`.
- Berkontrak = ada baris `contract` pada `paket_id` dengan status selain `cancelled` dan `draft`.
- Belum berkontrak = `penetapan.penetapan_status = 'ditetapkan'` dan tidak ada `contract` berstatus `pending_approval`, `active`, `suspended`, `completed`, `expired`, `closed`, `terminated`.

Baris bawah:

- HPS vs nilai kontrak untuk paket yang punya keduanya. Selisih = jumlah HPS − jumlah nilai kontrak. Persen = selisih / jumlah HPS. Jika HPS 0, persen tidak ditampilkan.
- Pekerjaan aktif = `contract.contract_status = 'active'`.
- Selesai kontrak = `completed`, `closed`, `expired`, plus persen dari jumlah kontrak pada filter.

### Chart dan daftar pendek di `stats_summary`

| Widget | Sumber |
|--------|--------|
| Capaian nilai kontrak (total HPS, nilai kontrak, selisih, persen, seri untuk chart kolom) | Pasangan paket–kontrak di atas |
| Top 5 jenis pengadaan | `md_jenis_pengadaan` + jumlah paket + jumlah nilai kontrak. Kontribusi = nilai jenis / nilai total |
| Distribusi status paket | `paket_status`. Kelompok UI: berjalan = `published`+`berjalan`+`evaluasi`; selesai = `selesai`; awal = `draft`; lain = `dibatalkan`, `tender_ulang` |
| Donut metode | `metode` |
| Pengadaan aktif (jumlah, batas tahap 7 hari, rata-rata tahap closed/total tahap, jumlah HPS) | `paket` status dalam proses + `paket_tahap` |
| 5 kontrak terbaru | `contract` urut `created_at` desc |
| Tren bulanan tahun filter | jumlah `plan_item` baru, `request` baru, `contract` baru, dan jumlah nilai kontrak per bulan |
| Kinerja per organisasi | jumlah paket, jumlah pagu, jumlah nilai kontrak, jumlah paket yang punya `penetapan` ditetapkan |
| Belum berkontrak per organisasi dan per metode | definisi belum berkontrak di atas |
| Top 5 penyedia menurut nilai kontrak | `contract` + `vendor` |
| Top 10 kinerja | predikat §3, hanya review final |
| Agenda | `paket_tahap.paket_tahap_mulai`: hari ini, 7 hari, mendatang, selesai bulan ini (`paket_tahap_status = 'closed'` dan `paket_tahap_selesai` di bulan filter). Daftar minggu ini maks. 20 |

Klik kartu KPI mengisi tabel `list_aktif` atau `list_belum_kontrak` dengan filter status yang sama. Klik baris paket membuka `useProcurementProcess` bila `paket_status` bukan `draft`, dan `useProcReqView` bila `draft`. Klik baris RUP membuka modul `plan` dengan `plan_item_id`. Klik kontrak membuka `contract-view`.

### Yang tidak dibuat

Kartu "dikembalikan dari legal". Master sumber dana (filter memakai distinct `paket.sumber_anggaran`). Banner berita. Kalender bulanan interaktif pada gelombang 1; agenda tampil sebagai KPI plus daftar.

## 6. `dashboard-procurement`

Portofolio paket untuk tim pengadaan. Pending Approval (FSD-10.9) tetap di halaman yang sama, di bawah filter.

### Aktor

`developer`, `tim-pengadaan`, `tim-pemeriksa`, `admin-sistem`, `admin-master-data`, `executive` (baca). Grup `vendor` tidak mendapat modul ini.

### Action

| action_id | Nasib |
|-----------|-------|
| `data_list` | Tetap. Mengembalikan opsi filter |
| `stats_summary` | Baru. Menggantikan isi `dash_procurement` |
| `list_monitoring` | Baru. Tabel kegiatan berhalaman |
| `dash_pending_approval` | Tetap. Tugas `approval_tugas_status = 'menunggu'` untuk user login |
| `dash_procurement` | Handler mengembalikan payload yang sama dengan `stats_summary` selama satu rilis, lalu action tidak dipanggil UI |
| `dash_vendor`, `dash_user`, `dash_executive` | Dihapus dari UI. Grant grup bisnis dicabut. Handler menjawab aksi tidak dikenal |

### Filter

Tahun (default tahun berjalan), organisasi, status paket, tahap berjalan (`paket_tahap_status = 'ongoing'`), jenis pengadaan, publish, PIC, periode `paket_detail.paket_tanggal_mulai`, cari (`paket_judul`, `paket_kode`, nama organisasi, nama metode, nama PIC). Urutan tabel: whitelist `paket_tanggal_mulai`, judul, organisasi, metode, `paket_pagu`, nama tahap, `paket_status`.

Publish = `paket_detail.paket_tanggal_publish IS NOT NULL`. Toggle "PIC saya" memaksa `paket.paket_pic_user_id` = user login. Itu pengganti tab PIC.

### Kartu dan chart di `stats_summary`

- Satu kartu per `metode` plus kartu Semua. Klik kartu mengisi filter metode.
- Sudah publish, belum publish, gagal (`dibatalkan` + `tender_ulang`), sedang berjalan (`published`, `berjalan`, `evaluasi`).
- Highlight: metode dengan jumlah terbesar, tahap ongoing dengan jumlah terbesar, jumlah gagal, jumlah belum publish, jumlah `paket_pagu`, jumlah `paket_hps`.
- Donut metode, bar horizontal jumlah paket per tahap ongoing, donut status, donut publish, garis jumlah paket per bulan menurut `paket_tanggal_mulai`.
- Tiga kalimat insight dari agregat yang sama.

### Tabel `list_monitoring`

Kolom: kegiatan, organisasi, metode, periode mulai–selesai, pagu, HPS, tahap ongoing, status, publish. Klik baris sama dengan §5. Tidak ada tombol ubah.

### Pending Approval

Tetap action sekarang. Deep-link memakai peta `tipe_dokumen` → `module_id` yang sudah ada di `helpers.ts`. Daftar tidak menyalin data dokumen; hanya identitas tugas dan tautan.

## 7. `contract-dashboard`

Widget yang sudah ada (KPI portofolio, progres vs pembayaran, BAST, garansi, nilai penyedia, lingkup PIC) tetap. Gelombang 2 menambah field pada `stats_summary` yang sama, tanpa action baru.

| Tambahan | Aturan |
|----------|--------|
| Total dokumen dan total nilai pada tahun | `contract` tahun §3 |
| Draft | `contract_status = 'draft'` |
| Aktif | `active` |
| Akan berakhir | `active` dan `contract_selesai` antara hari ini dan hari ini + 30 |
| Selesai | `completed`, `closed`, `expired` |
| Tren nilai per bulan | jumlah `COALESCE(current_value, contract_nilai)` menurut bulan `contract_mulai` |
| Komposisi tipe | hitung per `contract.contract_pola_penutupan`. Label dari `kontrakPolaLabel` yang sudah ada (`legal_handoff`, `po_spk_agreement_bast`, `simple_spk`) |
| Perlu perhatian | status `draft`, atau aktif dengan sisa ≤ 30 hari. Maks. 10, klik membuka `contract` dengan `contract_id` |
| Jatuh tempo | jumlah aktif pada sisa 0–30, 31–60, 61–90 hari, plus 5 tanggal `contract_selesai` terdekat |
| Kontrak terbaru | 10 `created_at` terbaru. Filter cari, pola, dan status hanya memengaruhi daftar ini |
| Top 5 penyedia aktif | `vendor_id` dengan kontrak `active`, jumlah kontrak dan jumlah nilai |

Tahun header memakai filter yang sama dengan modul ini hari ini. `contract-owner` tetap melihat irisan PIC-nya, termasuk widget baru.

## 8. `dashboard-permintaan`

Monitoring Purchase Request. Pembuatan PR tetap di `request-edit`. Dokumen tim pengadaan (`procurement-request` / `paket`) tidak dihitung di sini.

### Aktor

`developer`, `unit-pemohon` (lingkup §3), `tim-pengadaan`, `admin-sistem`, `approver` (baca).

Menu: `009;Requisition`, di dekat `request`.

### Action

`data_list`, `stats_summary`, `list_monitoring`.

### Pemetaan kartu status

| Kartu | `request_status` |
|-------|------------------|
| Draft | `draft` |
| Perlu review | `pending`, `dikirim` |
| Koreksi | `dikembalikan` |
| Ditolak | `ditolak` |
| Disetujui | `disetujui` |
| Total nilai | jumlah `request_hps` pada filter, dalam format ringkas |

Kartu metode: satu kartu per `metode` plus Semua. Klik kartu memfilter tabel dan chart, dengan pengecualian facet §3.

### Chart

Donut metode, bar horizontal status, garis jumlah PR per bulan pada tahun filter (`created_at`), bar horizontal jumlah PR per organisasi (maks. 12). Highlight: metode terbanyak, status terbanyak, jumlah draft+koreksi+ditolak, total `request_hps`.

### Tabel

Kolom: nomor, judul, organisasi, metode, tanggal dibuat, nilai, status. Urutan whitelist: `created_at`, `request_hps`, nama organisasi, nama metode. Klik baris membuka `request-view`.

### Insight

Tiga kalimat: metode yang paling sering, jumlah disetujui vs yang masih draft/perlu review/koreksi/ditolak, organisasi dengan draft+ditolak terbanyak.

## 9. `dashboard-vendor`

Mengganti sisa UI own-data. Setelah gelombang 4, modul ini hanya agregat populasi penyedia. Beranda penyedia tetap `vendor-dashboard`.

### Aktor

`developer`, `tim-pengadaan`, `admin-master-data`, `executive`, `admin-sistem`. Grant `vendor` pada `fw_group_has_modules` dan `fw_group_has_actions` untuk `module_id = 'dashboard-vendor'` dihapus. `onview` diubah dari `tab-no-close` menjadi `tabpanel`. Nama menu: **Manajemen Penyedia**. Section tetap `005;Dashboard`.

### Action

`data_list`, `stats_summary`, `list_vendor` (halaman).

### Filter

Cari nama atau kode, status (`draft`, `pending`, `active`, `rejected`, `blacklisted`, `deactivated`), klasifikasi (elemen `vendor_klasifikasi_usaha`), provinsi (`vendor_provinsi`), tipe (`vendor_tipe` `badan` atau `perorangan`), periode `created_at`. Tahun terpisah hanya untuk tren pendaftaran.

### Kartu

| Kartu | Aturan |
|-------|--------|
| Total | semua baris pada filter kecuali filter status diabaikan pada kartu facet status |
| Terverifikasi | `vendor_status = 'active'` |
| Dalam verifikasi | `draft`, `pending` |
| Nonaktif | `deactivated`, `rejected` |
| Blacklist | `vendor_status = 'blacklisted'` atau ada `vendor_blacklist_status = 'active'` yang periodenya meliputi hari ini |

Persen tiap kartu = jumlah kartu / total pada filter non-status.

### Chart dan daftar

- Donut klasifikasi: nilai array `vendor_klasifikasi_usaha`. Nilai yang mengandung "mikro" atau "kecil" digabung ke label Kecil. Menengah, Besar, dan sisa ke Lainnya. Penyedia tanpa klasifikasi masuk Lainnya.
- Donut status sesuai kartu.
- Tren pendaftaran: jumlah `vendor.created_at` per bulan pada tahun chart, plus bulan dengan jumlah tertinggi.
- Top 10 nilai kontrak: jumlah `COALESCE(current_value, contract_nilai)` per vendor, kontrak selain `cancelled` dan `draft`.
- Top kinerja dan donut predikat: §3.
- Peta: marker `vendor_latitude` dan `vendor_longitude` yang keduanya terisi. Warna marker = predikat, atau abu jika belum ada review final. Popup: nama, tipe, klasifikasi, jumlah kontrak, predikat. Angka "tanpa koordinat" ditampilkan di judul kartu.
- Bar dan donut per `vendor_provinsi`. Provinsi kosong berlabel "Provinsi belum diisi".
- Tabel bidang: `vendor_kbli` di-expand, dihitung, lalu di-join `md_kbli` untuk nama. Halaman di dalam kartu.
- Vendor terbaru: 10 `created_at` terbaru.
- Aktivitas: 15 `vendor_riwayat` terbaru (teks yang sudah disimpan riwayat, plus waktu).
- Top 10 transaksi: vendor, jumlah kontrak, nilai, predikat. Tren 6 bulan = jumlah nilai kontrak per bulan `contract_mulai` enam bulan terakhir, untuk sparkline.

Klik "lihat penyedia" membuka modul `vendor` (layar staf) dengan `vendor_id`. Klik kinerja membuka `contract-vendor-eval`.

## 10. `dashboard-harga`

Membandingkan harga penawaran antar teks wilayah yang sudah diisi penyedia. Bukan katalog harga resmi dan bukan harga pasar.

### Aktor

`developer`, `tim-pengadaan`, `executive` (baca). Menu `011;Procurement` saat gelombang ini dikerjakan.

### Action

| action_id | Isi |
|-----------|-----|
| `data_list` | Opsi tahun kontrak, daftar distinct `penawaran_rincian.rincian_wilayah` yang tidak kosong, jenis pengadaan |
| `stats_summary` | KPI cakupan, kualitas data, matriks komoditas (maks. 12, atau semua bila `semua=1`) |
| `item_compare` | Satu item (nama + satuan) per wilayah: harga rata-rata, vs rata-rata seluruh wilayah terpilih |
| `item_detail` | Satu item + satu wilayah: min, median, maks, daftar penawaran, acuan kontrak bila ada |

### Identitas item

Kunci item = `lower(trim(rincian_nama))` + `lower(trim(rincian_satuan))`. Dua spesifikasi dengan nama dan satuan sama terhitung satu item. Batasan ini ditulis di subjudul layar.

Wilayah = `trim(rincian_wilayah)`. Tidak ada master wilayah. Filter daerah memilih nilai teks itu.

Tahun acuan = tahun `contract.contract_mulai` bila rincian bisa dihubungkan: `penawaran_rincian` → `bidding_submission` → `paket` → `contract`, dan penyedia penawaran = `contract.vendor_id`. Jenis pengadaan = `paket.jenis_pengadaan_id`.

### KPI perbandingan

- Jumlah kunci item pada filter.
- Jumlah wilayah yang punya minimal satu harga > 0.
- Jumlah baris `penawaran_rincian` dengan harga > 0.
- Cakupan = pasangan (item × wilayah) yang punya harga > 0, dibagi pasangan yang muncul pada data filter. Jika penyebut 0, cakupan tidak ditampilkan.
- Pada matriks: harga terendah, rata-rata, dan tertinggi lintas wilayah, plus nama item dan wilayahnya.

### Detail

Harga min dan maks menyebut nama vendor dari `bidding_submission`. Median = nilai tengah harga > 0 pada item+wilayah itu. Acuan kontrak = rata-rata `contract_item.contract_item_harga` pada tahun filter untuk `lower(trim(contract_item_uraian))` + satuan yang sama. Acuan tidak dipecah per wilayah, karena `contract_item` tidak menyimpan wilayah. Jika tidak ada baris, kartu acuan menampilkan kalimat "Belum ada harga kontrak untuk item ini", bukan angka 0.

Subjudul detail memuat kalimat: selisih terhadap kontrak belum penghematan terealisasi; spesifikasi, jumlah, dan masa berlaku perlu diperiksa sebelum dipakai.

### Kualitas data

Empat angka dari baris pada filter tahun dan jenis:

- harga 0 atau null
- `rincian_satuan` kosong
- `rincian_wilayah` kosong
- daftar maks. 50 baris masalah tersebut (nama item, paket, vendor, jenis masalah)

Kartu status PPN dan tempo bayar tidak dibuat. Ekspor berkas tidak termasuk gelombang ini.

## 11. Gelombang

| Gelombang | Isi | Selesai bila |
|-----------|-----|----------------|
| 1 | `dashboard-eksekutif` utuh. `dashboard-procurement` menjadi tender + pending approval. `first_load` grup `executive` | Pimpinan melihat RUP, PR, paket, selisih HPS–kontrak, dan agenda dari data live. Tab vendor/PIC/eksekutif lama hilang |
| 2 | Widget §7 masuk `contract-dashboard` | Angka progres dan pembayaran yang sudah ada tetap terpisah. Tren, pola, dan jatuh tempo tampil |
| 3 | `dashboard-permintaan` | Unit pemohon hanya melihat organisasinya. Klik baris membuka `request-view` |
| 4 | `dashboard-vendor` diganti agregat populasi. Grant `vendor` dicabut. SPEC modul itu diperbarui | Grup `vendor` tidak lagi membuka modul ini. `vendor-dashboard` tetap beranda mereka |
| 5 | `dashboard-harga` sesuai §10 | Layar menampilkan perbandingan, cakupan, dan kualitas tanpa kolom yang tidak ada |

Tiap gelombang: `docs/modules/{module_id}/SPEC.md` + `CHANGELOG.md`, skrip registrasi di `docs/database/script/`, uji helper murni (pemetaan status, predikat, kunci item, lingkup organisasi), lalu UI. Eksekusi SQL hanya setelah konfirmasi target dan nama skrip.

## 12. Di luar cakupan

- Mengubah `vendor-dashboard`, alur portal penyedia, atau `first_load` grup `vendor`.
- Modul `laporan` dan ekspor FSD-10.10.
- Tabel, kolom, atau master baru (sumber dana, wilayah layanan, PPN rincian, tempo bayar).
- Kalender agenda bulanan, banner berita, dan ekspor analitik harga.
- Menulis ulang `contract-dashboard` atau menyamakan persen progres dengan persen pembayaran.
- Dashboard framework `apps/mod/dashboard/`.

## 13. Risiko

- `dashboard-vendor` hari ini masih menjalankan query own-data. Gelombang 4 mengganti service dan mencabut grant `vendor` dalam satu skrip, supaya penyedia tidak melihat agregat populasi lewat modul lama.
- Kunci item harga menggabungkan nama yang hanya kebetulan sama. Subjudul layar menyatakan batasan itu.
- Selisih HPS–kontrak dan selisih penawaran–kontrak mudah dibaca sebagai penghematan. Kedua layar memakai kalimat yang sama: angka itu belum penghematan terealisasi.
- `plan_item` yang belum tertaut ke `request` atau `paket` tetap dihitung sebagai RUP, dan tidak masuk kartu "sudah pengadaan".
