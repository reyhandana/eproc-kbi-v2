# SPEC: contract-dashboard

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/plans/00-overview.md` |
| Requirement | `docs/requirement/contract_management.md` §14 |

## Tujuan Modul

Dashboard baca-saja untuk portofolio pelaksanaan kontrak: kontrak aktif, terlambat, hampir jatuh tempo, progres rencana versus realisasi, outstanding pembayaran, BAST yang menunggu, klaim garansi terbuka, dan ringkasan nilai penyedia. Angka progres dan angka pembayaran ditampilkan terpisah.

## Flow

1. Pengguna membuka **`contract-dashboard`**. Handler membatasi baris pada tenant; PIC murni (`contract-owner` tanpa grup luas) hanya kontrak dengan `pic_user_id` dirinya.
2. Layar memuat `stats_summary` (atau `data_list` bila hanya itu yang diizinkan) dengan `data_source` live atau dummy.
3. Kartu KPI membuka tab modul sibling. Baris "Perlu perhatian" membuka modul `contract` dengan `contract_id` dan `focus_at`.
4. Tidak ada simpan, pengajuan, atau persetujuan dari layar ini.

### Status / state

Tidak memiliki status sendiri. Membaca status header kontrak dan status anak (milestone, tagihan, BAST, klaim, penilaian).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Baca KPI |
| `executive` | Baca KPI portofolio |
| `tim-pengadaan` | Baca KPI portofolio |
| `contract-owner` | Baca KPI kontrak yang menjadi PIC-nya |

## Requirement yang Dicakup

- Requirement §14.1 — KPI ringkasan portofolio
- Requirement §14.2 — kartu nilai, progres, pembayaran, dan BAST (agregat, bukan satu kontrak)
- Requirement §16.1 — progres tidak disamakan dengan pembayaran

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| — | Tidak menulis |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | `contract` | Jumlah, nilai, jatuh tempo, status |
| `contract_amendment` | `contract` | Nilai addendum disetujui |
| `contract_milestone`, `progress_report`, `progress_verification` | `contract-progress` | Progres rencana vs realisasi, milestone |
| `contract_payment_term`, `payment_request`, `payment_transaction` | `contract-payment` | Tagihan, disetujui, dibayar, outstanding |
| `handover_request`, `bast` | `contract-bast` | Menunggu inspeksi / pengesahan |
| `warranty_claim` | `contract-warranty` | Klaim terbuka |
| `vendor_performance_review`, `vendor` | `contract-vendor-eval` / master | Rata-rata nilai final |
| `fw_group_has_users` | framework | Lingkup PIC vs portofolio |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | buka tab | `modulesStore.openModule` + `contract_id` |
| `contract-progress` | buka tab | `modulesStore.openModule` |
| `contract-payment` | buka tab | `modulesStore.openModule` |
| `contract-bast` | buka tab | `modulesStore.openModule` |
| `contract-warranty` | buka tab | `modulesStore.openModule` |
| `contract-vendor-eval` | buka tab | `modulesStore.openModule` |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul dan KPI yang sama dengan ringkasan | `developer`, `executive`, `tim-pengadaan`, `contract-owner` | 0 |
| `stats_summary` | `stats` | `summary` | KPI portofolio | `developer`, `executive`, `tim-pengadaan`, `contract-owner` | 0 |

Keduanya mengembalikan objek yang sama: `kpis`, `by_status`, `attention`, `vendor_scores`, `data_source`, `is_dummy`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak mengirim notifikasi |

## Dependensi Helper `_shared`

- `eprocContractDashboardService.ts` — facade live/dummy
- `eprocContractDashboardServiceLive.ts` — agregat Knex
- `eprocContractDashboardDummy.ts` — data demo
- `eprocContractDashboardSource.ts` — guard production
- `eprocContractDashboardHelpers.ts` — selisih progres dan outstanding
- `eprocTahapContext.ts` — tenant dan aktor penyedia

## Bukan Tanggung Jawab Modul Ini

- Mengubah kontrak, progres, tagihan, BAST, garansi, atau penilaian.
- Menghitung denda keterlambatan.
- Menonaktifkan penyedia berdasarkan nilai.
- Menyamakan persen pembayaran dengan persen progres.
