# SPEC: contract-dashboard

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/plans/00-overview.md` |
| Requirement | `docs/requirement/contract_management.md` §14 |

## Tujuan Modul

Dashboard baca-saja untuk portofolio pelaksanaan kontrak: kontrak aktif, terlambat, hampir jatuh tempo, progres rencana versus realisasi, outstanding pembayaran, BAST yang menunggu, klaim garansi terbuka, dan ringkasan nilai penyedia. Enrichment gelombang 2 menambah tren nilai, komposisi pola, jatuh tempo, kontrak terbaru, serta penyedia aktif pada payload `stats_summary` yang sama. Angka progres dan angka pembayaran tetap ditampilkan terpisah. Pola header / section title / filter dialog mengikuti **`dashboard-vendor`** (selaras section Dashboard).

## Flow

1. Pengguna membuka **`contract-dashboard`**. Handler membatasi baris pada tenant; PIC murni (`contract-owner` tanpa grup luas) hanya kontrak dengan `pic_user_id` dirinya.
2. Layar memuat `stats_summary` (atau `data_list` bila hanya itu yang diizinkan) dengan `data_source` live atau dummy. Filter `tahun` memengaruhi seluruh widget gelombang 2; `status`, `pola`, dan `q` hanya memengaruhi `kontrak_terbaru`.
3. Kartu KPI membuka tab modul sibling. Baris perhatian, jatuh tempo, dan terbaru membuka `contract-view` melalui navigasi shell dengan `contract_id`.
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
| `contract` | `contract` | Jumlah, nilai, tahun, pola, jatuh tempo, status, dan daftar terbaru |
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

Keduanya mengembalikan objek yang sama. Field lama tetap: `kpis`, `by_status`, `attention`, `vendor_scores`, `data_source`, `is_dummy`. Field tambahan:

- `filter`
- `portfolio { total_dokumen, total_nilai, draft, aktif, akan_berakhir, selesai }`
- `tren_nilai[{ bulan, jumlah, nilai }]`
- `komposisi_pola[{ pola, label, jumlah, nilai }]`
- `perlu_perhatian` (maksimal 10)
- `jatuh_tempo { buckets, terdekat }` (terdekat maksimal 5)
- `kontrak_terbaru { rows }` (maksimal 10)
- `top_vendor_aktif` (maksimal 5)

Label pola `legal_handoff`, `po_spk_agreement_bast`, dan `simple_spk` berasal dari SSOT `kontrakPolaLabel`.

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
- `eprocContractClosureHelpers.ts` — label baku pola penutupan kontrak
- `eprocTahapContext.ts` — tenant dan aktor penyedia

## Bukan Tanggung Jawab Modul Ini

- Mengubah kontrak, progres, tagihan, BAST, garansi, atau penilaian.
- Menghitung denda keterlambatan.
- Menonaktifkan penyedia berdasarkan nilai.
- Menyamakan persen pembayaran dengan persen progres.
- Menambah action, tabel, grant, atau metadata menu pada gelombang 2.
