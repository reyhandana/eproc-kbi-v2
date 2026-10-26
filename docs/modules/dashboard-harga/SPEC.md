# SPEC: dashboard-harga

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/superpowers/plans/2026-10-25-dashboard-harga.md` |
| Requirement | FSD-10 — Analitik Harga; desain dashboard §3 dan §10 |

## Tujuan dan Flow

Dashboard baca-saja untuk membandingkan harga penawaran antar teks wilayah, mengukur cakupan, dan memperlihatkan kualitas isian. Informasi ini bukan katalog harga resmi dan bukan harga pasar. Identitas item memakai `lower(trim(nama))` + `lower(trim(satuan))`, sehingga spesifikasi berbeda yang kebetulan memiliki nama dan satuan sama dapat tergabung.

1. `data_list` memuat tahun kontrak, wilayah teks, dan jenis pengadaan.
2. `stats_summary` memuat KPI, matriks maksimal 12 item secara default, dan masalah kualitas.
3. `item_compare` membandingkan satu item lintas wilayah.
4. `item_detail` memuat statistik, penawaran penyedia, dan acuan kontrak untuk item+wilayah.

Harga statistik hanya nilai positif. Harga nol/null tetap dihitung sebagai masalah kualitas. Acuan kontrak tidak dipecah per wilayah karena item kontrak tidak menyimpan wilayah.

## Aktor

`developer`, `tim-pengadaan`, dan `executive` mendapat seluruh action baca dalam lingkup tenant aktif.

## Tabel DB

### Dibaca

| Tabel | Kegunaan |
|-------|----------|
| `penawaran_rincian` | Nama, satuan, wilayah, dan harga penawaran |
| `bidding_submission`, `bidding_ronde`, `paket_tahap` | Jalur rincian ke paket dan vendor |
| `paket`, `md_jenis_pengadaan` | Tahun/jenis dan label paket |
| `contract`, `contract_item` | Tahun kontrak serta acuan harga item |
| `vendor` | Nama penyedia |

### Ditulis

Tidak ada tabel bisnis yang ditulis. Skrip 318 hanya meregistrasikan modul, action, dan grant RBAC.

## Hubungan Modul

Modul hanya membaca tabel domain bersama melalui handlernya sendiri. Vue tidak memanggil API `paket`, `bidding`, `contract`, atau `vendor`, serta tidak mengimpor kode modul fitur lain.

## Option / Action

| `action_id` | option | action | Isi | Grup | log |
|-------------|--------|--------|-----|------|-----|
| `data_list` | `data` | `list` | Opsi tahun, wilayah, jenis | seluruh aktor | 0 |
| `stats_summary` | `stats` | `summary` | KPI, matriks, kualitas | seluruh aktor | 0 |
| `item_compare` | `item` | `compare` | Perbandingan item lintas wilayah | seluruh aktor | 0 |
| `item_detail` | `item` | `detail` | Detail item+wilayah dan acuan | seluruh aktor | 0 |

## Sumber Data dan UI

Live adalah default. Dummy hanya tersedia di development saat flag server dan web aktif. Widget disembunyikan bila tabel/kolom sumber belum tersedia atau tidak memiliki data. Chart memakai ApexCharts lokal dengan toolbar nonaktif.

Acuan layout dashboard: `apps/mod/dev-ref-dashboard-customer/` (tanpa shell); pola header / breadcrumb / mode lamp / filter dialog / section title mengikuti **`dashboard-vendor`** (sudah diterapkan juga di `dashboard-eksekutif` dan `dashboard-procurement`). Filter tahun–wilayah–jenis–cakupan item hidup di dialog `AppModalDialog` (Reset / Batal / Terapkan), bukan kartu filter inline.

## Event / Notifikasi

Tidak ada notifikasi atau log mutasi; semua action `log=0`.

## Helper

Normalisasi item, median, cakupan, statistik harga, dan validasi filter berada di folder modul karena hanya dimiliki dashboard ini.

## Bukan Tanggung Jawab

- Menjadi katalog harga resmi atau menyatakan harga pasar.
- Mengklaim selisih terhadap kontrak sebagai penghematan terealisasi.
- Membandingkan PPN atau tempo pembayaran.
- Ekspor data, perubahan penawaran, kontrak, vendor, atau master wilayah.
