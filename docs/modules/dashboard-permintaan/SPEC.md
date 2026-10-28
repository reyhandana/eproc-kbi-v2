# SPEC: dashboard-permintaan

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/superpowers/plans/2026-10-25-dashboard-permintaan.md` |
| Requirement | FSD-10 — dashboard Permintaan Pengadaan; desain dashboard §3 dan §8 |

## Tujuan dan Flow

Dashboard baca-saja untuk memonitor Purchase Request (`request`) berdasarkan status, metode, nilai HPS, tren bulanan, dan organisasi. Dokumen tim pengadaan pada `procurement-request`/`paket` tidak dihitung.

1. `data_list` memuat scope akses dan opsi filter.
2. `stats_summary` memuat kartu status/nilai, facet metode, chart, highlight, dan insight.
3. `list_monitoring` memuat tabel server-side; klik baris membuka `request-view` melalui composable shell.
4. Modul tidak menulis data bisnis dan tidak menjalankan proses approval.

Status kartu: Draft=`draft`; Perlu review=`pending`+`dikirim`; Koreksi=`dikembalikan`; Ditolak=`ditolak`; Disetujui=`disetujui`.

## Aktor dan Lingkup

| `group_id` | Lingkup |
|------------|---------|
| `developer` | Seluruh tenant; semua action |
| `admin-sistem` | Seluruh tenant; baca |
| `tim-pengadaan` | Seluruh tenant; baca |

Grup `unit-pemohon` **tidak** lagi diberi grant modul ini (skrip `391`); beranda persona unit pemohon → modul `dashboard`.

Grup `approver` **tidak** lagi diberi grant modul ini (skrip `397`); first-load yang masih `dashboard-permintaan` diarahkan ke `request-approval`.

## Tabel DB

### Dibaca

| Tabel | Kegunaan |
|-------|----------|
| `request` | KPI, chart, insight, monitoring |
| `organisasi` | Label, filter, chart organisasi |
| `md_metode` | Label, filter, facet metode |
| `user_jabatan` | Scope organisasi `unit-pemohon` |
| `fw_group_has_users` | Resolusi grup pengguna |

### Ditulis

Tidak ada tabel bisnis yang ditulis. Skrip 314 hanya meregistrasikan modul, action, dan grant pada tabel RBAC framework.

## Hubungan Modul

`request-view` menerima navigasi dengan `request_id` dan `from_module_id`. Vue hanya memanggil action `dashboard-permintaan`; tidak mengimpor handler atau memanggil API modul lain.

## Option / Action

| `action_id` | option | action | Isi | Grup | log |
|-------------|--------|--------|-----|------|-----|
| `data_list` | `data` | `list` | Scope dan opsi filter | seluruh aktor | 0 |
| `stats_summary` | `stats` | `summary` | KPI, facet, chart, highlight, insight | seluruh aktor | 0 |
| `list_monitoring` | `list` | `monitoring` | Tabel PR berhalaman | seluruh aktor | 0 |

Kartu status mengabaikan filter status; kartu metode mengabaikan filter metode. Filter lain tetap diterapkan. Pengurutan monitoring dibatasi ke `created_at`, `request_hps`, `organisasi_nama`, dan `metode_nama`.

## Sumber Data dan UI

Live adalah default. Dummy hanya dapat dipilih di development saat flag server dan web aktif, serta tidak membaca database (`useFwDashboardSource` dengan `forceInDev`). Chart memakai ApexCharts lokal dengan toolbar nonaktif. Pola header / section title / filter dialog mengikuti **`dashboard-vendor`** (selaras `dashboard-eksekutif` dan `dashboard-procurement`): breadcrumb dari `fw_modules`, judul uppercase, mode lamp REAL-TIME/DATA DEMO tanpa background, tombol Filter membuka `AppModalDialog`, section head (judul | garis | subteks) hanya untuk kelompok konten setelah KPI.

## Event / Notifikasi

Tidak ada notifikasi atau mutasi aktivitas; semua action `log=0`.

## Helper

Helper status, filter, scope, sort, persen, dan insight berada di folder modul karena hanya dimiliki dashboard ini. Helper framework yang dipakai: `eprocRequestWorkContext` (`resolveActorTenantId`), `fwModuleHelpers`, dan `fwUserFacingErrors`. PR di-scope tenant lewat `organisasi.tenant_id` karena `request` tidak punya `tenant_id`.

## Bukan Tanggung Jawab

- Membuat atau mengubah PR (`request-edit`).
- Approval PR (`request-approval`).
- Membuat paket/proses pengadaan.
- Menambah tabel/kolom domain atau mengeksekusi SQL registrasi.
