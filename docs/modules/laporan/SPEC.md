# SPEC: laporan

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 16 MVP) |
| Plan | `docs/plans/16-laporan.md` |
| Requirement | FSD-10.10; PRD §5.7 (rekap operasional + ekspor) |

## Tujuan Modul

Menyediakan **rekap operasional read-only** (usulan, pengadaan, vendor, metode×jenis, kontrak, kinerja, helpdesk) dengan filter periode (dan opsional metode), plus **ekspor CSV** (Excel/PDF Fase 2). Tidak punya tabel milik; semua query Knex di handler modul ini.

## Flow

1. Pengguna membuka modul → pilih jenis laporan.
2. UI memanggil `lap_*` dengan `period_from` / `period_to` (+ filter opsional).
3. AppTable (chrome `EprocDomainCard`) menampilkan baris agregat/detail ringkas.
4. Tombol ekspor memanggil `lap_export` dengan `report_type` yang sama → unduh CSV di browser.

### Status / state

Read-only; tidak mengubah data domain.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Semua laporan + export |
| `executive` | Semua laporan + export (read-only) |
| `admin-sistem` | Semua laporan + export |

## Requirement yang Dicakup

- FSD-10.10 — rekap operasional
- PRD §5.7 — ekspor (CSV MVP; Excel/PDF Fase 2)

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| — | Tidak ada |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `usulan`, `metode` | usulan / master-data | Rekap usulan |
| `paket`, `paket_tahap`, `paket_detail` | paket | Pengadaan & kinerja |
| `vendor`, `vendor_skor`, `vendor_tiket` | vendor | Vendor, rapor, helpdesk |
| `jenis_pengadaan` | master-data | Matriks metode×jenis (via evaluasi_metode bila ada) |
| `kontrak` | kontrak | Nilai kontrak |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| Domain transaksi | baca | Knex di handler `laporan` |

Tidak boleh: `module('modul-lain')` dari Vue; impor handler lain.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul + katalog jenis laporan | developer, tim-pengadaan, executive, admin-sistem | 0 |
| `lap_usulan` | `lap` | `usulan` | Rekap usulan | sama | 0 |
| `lap_pengadaan` | `lap` | `pengadaan` | Rekap paket/pengadaan | sama | 0 |
| `lap_vendor` | `lap` | `vendor` | Rekap vendor | sama | 0 |
| `lap_metode_jenis` | `lap` | `metode_jenis` | Matriks metode × jenis | sama | 0 |
| `lap_kontrak` | `lap` | `kontrak` | Rekap kontrak | sama | 0 |
| `lap_kinerja` | `lap` | `kinerja` | Kinerja paket (waktu/HPS) | sama | 0 |
| `lap_helpdesk` | `lap` | `helpdesk` | Tiket vendor helpdesk | sama | 0 |
| `lap_export` | `lap` | `export` | Payload baris untuk CSV | sama | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocTenant`, `fwUserFacingErrors`, `fwModuleHelpers` (paging opsional)
- UI: `EprocDomainCard` + `AppTable` (pola `master-data-metode`)

## Bukan Tanggung Jawab Modul Ini

- Dashboard persona (`dashboard-procurement`)
- Mutasi domain
- Rekap batal / lumpsum (kandidat, bukan MVP)
- Excel/PDF native (Fase 2)
