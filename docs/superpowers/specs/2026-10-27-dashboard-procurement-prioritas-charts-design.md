# Design: dashboard-procurement — chart tambahan & daftar prioritas

**Tanggal:** 2026-10-27  
**Modul:** `dashboard-procurement`  
**Status:** Disetujui untuk rencana implementasi  
**Acuan visual:** mockup analitik portofolio pengadaan (donut jenis/metode, bar PIC/HPS/tahap, tren masuk vs selesai, pagu vs HPS, daftar paket prioritas)

## Ringkasan keputusan

| Topik | Keputusan |
|-------|-----------|
| Lingkup | Tambah bagian mockup yang **belum ada**; jangan rebuild seluruh dashboard |
| Modul | Tetap `dashboard-procurement` (bukan module_id baru) |
| Pendekatan | Perluas `stats_summary` + ubah `list_monitoring` menjadi daftar prioritas |
| Tabel | Monitoring diganti gaya **Daftar Paket Prioritas** (bukan tabel kedua) |
| Tenggat | Tahap ongoing (`paket_tahap.paket_tahap_selesai`) dulu; fallback `paket_detail.paket_tanggal_selesai` |
| Tren masuk/selesai | Masuk = `paket.created_at` per bulan; Selesai = `paket_status = 'selesai'` dan `paket_tanggal_selesai` di bulan itu |
| Chart engine | ApexCharts (`vue3-apexcharts`) — rule `29_addon_chart-apexcharts-dashboard` |
| Sumber data | Live + dummy bersama (rule `13-dashboard-data-source`) |
| RBAC | Tidak menambah action_id baru |

## Yang sudah ada (tidak dihapus)

- Facet kartu metode, status proses (publish/gagal/berjalan), sorotan, insight
- Chart: metode (donut), tahap (bar), status (donut), publish (donut)
- Pending Approval
- Filter dialog, live/demo switcher, deep-link buka paket

## Yang ditambah / diubah

### Chart baru di `stats_summary.charts`

| Kunci | Tampilan | Definisi agregat |
|-------|----------|------------------|
| `masuk_selesai` | Combo bar + line bulanan | Bentuk: `{ labels: BULAN[12], masuk: number[12], selesai: number[12] }`. Masuk dari `created_at` tahun filter; selesai dari status `selesai` + bulan `paket_tanggal_selesai`. **Mengganti** chart `bulanan` di UI; payload boleh tetap mengisi `bulanan` sementara (UI tidak memakainya) |
| `pagu_hps` | Bar grup bulanan (Rp) | Bentuk: `{ labels: BULAN[12], pagu: number[12], hps: number[12] }` — jumlah nilai dikelompokkan bulan `created_at` tahun filter |
| `jenis` | Donut | Bentuk sama `TenderChart` + `total` opsional; jumlah paket per `md_jenis_pengadaan` |
| `pic` | Bar horizontal | Bentuk `TenderChart`; paket aktif per PIC (`paket_pic_user_id` / nama); aktif = status bukan `selesai` / `dibatalkan` / `tender_ulang`; urut menurun; **top 10** |
| `hps_metode` | Bar horizontal | Bentuk `TenderChart` (nilai = akumulasi `paket_hps` per metode, filter aktif) |

Chart lama `metode`, `tahap`, `status`, `publish` tetap.

### Daftar prioritas (`list_monitoring`)

Payload baris diperluas:

| Field | Arti |
|-------|------|
| (field existing) | `paket_id`, kode, judul, organisasi, metode, HPS, tahap, status, PIC, … |
| `tenggat` | ISO date atau null |
| `tenggat_sumber` | `'tahap'` \| `'paket'` \| `null` |
| `hari_relatif` | Teks Indonesia singkat (mis. `7 hari lewat`, `Besok`) |
| `perlu_tindakan` | `true` jika `tenggat` ada dan `tenggat <= hari_ini` (tanggal lokal server/tenant) |

**Urutan default:** `perlu_tindakan` desc, lalu `tenggat` asc (nulls last). Whitelist sort ditambah `tenggat`, `paket_hps` (dan boleh `perlu_tindakan`).

**UI tabel:** judul “Daftar Paket Prioritas”; badge jumlah paket aktif (total list setelah filter); kolom: paket (kode+judul), unit/PIC, metode, nilai HPS, tahap, status tindakan (`Perlu tindakan` jika `perlu_tindakan`, selain itu `Dalam jadwal`), tenggat (`{hari_relatif} / {tanggal DM3Y}` atau `—`), aksi Detail. Klik Detail/baris = navigasi paket yang sama. Paginasi di dalam kartu. Kolom periode mulai dan publish tidak ditampilkan di tabel ini.

### Helper murni + tes

Di `helpers.ts` (dengan unit test):

- `resolveTenggat({ tahapSelesai, paketSelesai })`
- `hariRelatif(tenggat, today)`
- `isPerluTindakan(tenggat, today)`
- Builder seri bulanan masuk/selesai dan pagu/hps agar live/dummy konsisten (wajib jika mengurangi duplikasi)

### Dummy

`dashboardDummy.ts` mengisi semua kunci chart baru dan baris list dengan tenggat campuran (lewat / besok / on track).

### Dokumentasi modul

Update `docs/modules/dashboard-procurement/SPEC.md` dan `CHANGELOG.md` setelah implementasi.

## Arsitektur

```
Vue (dashboard-procurement.vue)
  └─ ProcurementTenderDashboardView.vue
       ├─ ApexCharts ← summary.charts.*
       └─ DataTable prioritas ← list_monitoring

Handler → dashboardService → Live | Dummy
  ├─ getTenderSummary*  (charts diperluas)
  └─ getTenderList*     (tenggat + sort prioritas)
```

Tidak memanggil `module('modul-lain')` dari Vue. Query tetap Knex di folder modul / pola service yang ada.

## UI — urutan scroll

1. Breadcrumb + head (mode live/demo, filter, refresh)  
2. Facet metode + status proses + sorotan + insight  
3. Grid chart (lama + baru; tinggi ~280)  
4. Daftar Paket Prioritas  
5. Pending Approval  

Error halaman: `AppPageAlert` + `formatUserFacingError`. Chart kosong: `noData` Apex. Empty table: teks Indonesia.

## Di luar lingkup

- Module_id / action RBAC baru  
- Redesign facet metode / status proses / pending approval  
- Chart tanpa Apex (CSS/SVG “tanpa library”)  
- Menghitung agregat bisnis di Vue  
- Mengubah snapshot `fw26-postgres-*.sql`

## Kriteria selesai

1. Semua chart baru tampil live dan dummy dengan bentuk payload yang sama.  
2. Tren memakai definisi masuk=`created_at` / selesai=status+tanggal selesai.  
3. Tabel prioritas menampilkan tenggat (aturan C), status “Perlu tindakan” / setara on-track, sort default prioritas.  
4. Tes helper tenggat/hari relatif lulus.  
5. SPEC + CHANGELOG modul terbarui.

## File utama yang disentuh

- `apps/mod/dashboard-procurement/helpers.ts` (+ `helpers.test.ts`)
- `apps/mod/dashboard-procurement/dashboardDummy.ts`
- `apps/mod/dashboard-procurement/dashboardServiceLive.ts`
- `apps/mod/dashboard-procurement/components/ProcurementTenderDashboardView.vue`
- `apps/mod/dashboard-procurement/dashboard-procurement.css` (bila perlu layout grid/badge)
- `docs/modules/dashboard-procurement/SPEC.md`, `CHANGELOG.md`
