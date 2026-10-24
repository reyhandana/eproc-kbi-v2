# SPEC: contract-vendor-eval-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-24-contract-list-view-edit.md` Task 7 |
| Requirement | `docs/requirement/contract_management.md` §10 |

## Tujuan Modul

Modul **`contract-vendor-eval-edit`** adalah tab form untuk mengisi skor indikator berbobot pada satu penilaian kinerja penyedia. Nilai total adalah agregasi skor × bobot. Indikator bawaan berjumlah 100 persen.

Form ini tidak mengajukan, meninjau, menyetujui, atau mengunci. Itu tetap di daftar `contract-vendor-eval`. Skor, termasuk yang di bawah ambang, **tidak** menonaktifkan penyedia.

`onmenu=0`. Dibuka dari daftar lewat `useContractVendorEvalEdit`.

## Flow

1. Daftar membuka tab ini dengan `contract_id`. Bila ubah atau revisi, payload juga membawa `vendor_performance_review_id`.
2. Form memuat indikator aktif, lalu penilaian yang ada bila id dikirim.
3. Penilai mengisi jenis, skala, ambang, periode (keduanya atau tidak sama sekali), nilai tiap indikator, komentar, dan catatan bukti.
4. Simpan Draft tetap di form dan memuat ulang penilaian. Simpan & Lanjutkan menutup tab. Keduanya menolak skor yang belum lengkap, karena total berbobot tidak disimpan sebagian.
5. Revisi penilaian final wajib alasan. Setelah simpan, status kembali ke draf.
6. Event `fw:vendor-eval-saved` memberitahu daftar agar memuat ulang. Tidak ada modul detail terpisah.

### Status / state

Form hanya menulis `draft`, atau membuka `finalized` kembali ke `draft`. Transisi `submitted → under_review → approved → finalized` bukan tanggung jawab modul ini.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `penilai-vendor` | Mengisi dan merevisi skor |
| `tim-pengadaan` | Sama dengan penilai |

`contract-owner` dan `executive` tidak membuka form ini. Mereka membaca dari daftar.

## Requirement yang Dicakup

- Requirement §10 — formulir indikator berbobot, periode, komentar dan bukti, revisi beralasan
- Desain F3 — `vendor_performance_criterion`, `vendor_performance_review`, `vendor_performance_scores`
- Bukan tanggung jawab desain §10 — tidak memblokir vendor dari skor

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `vendor_performance_criterion` | Indikator bawaan bila organisasi masih kosong (lewat service bersama) |
| `vendor_performance_review` | Penilaian, total, status draf, alasan dan histori revisi |
| `vendor_performance_scores` | Nilai dan salinan bobot per indikator |
| `audit_log` | Jejak simpan dan revisi |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | pelaksanaan | Lingkup, penyedia, judul |
| `vendor` | penyedia | Nama pada ringkasan; tidak diubah |
| `fw_users` | framework | Nama penilai |
| `fw_group_has_users` | framework | Lingkup peran |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract-vendor-eval` | dibuka dari daftar | `useContractVendorEvalEdit`; event `fw:vendor-eval-saved` |

Tidak boleh: impor handler modul daftar, `module('contract-vendor-eval', …)` dari Vue, mengubah `vendor_status`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka form | `developer`, `penilai-vendor`, `tim-pengadaan` | 0 |
| `criterion_list` | `criterion` | `list` | Indikator aktif | grup yang sama | 0 |
| `review_get` | `review` | `get` | Satu penilaian beserta skor | grup yang sama | 0 |
| `review_upsert` | `review` | `upsert` | Simpan draf atau revisi final | grup yang sama | 1 |

Skrip: `docs/database/script/296_insert_contract-vendor-eval-edit_module.sql` (belum dieksekusi).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Simpan draf atau revisi | `fw:vendor-eval-saved` (window) | daftar `contract-vendor-eval` |
| Simpan, revisi | `audit_log` | jejak modul |
| Kabar PIC saat diajukan atau dikunci | — | bukan modul ini |

## Dependensi Helper `_shared`

- `eprocContractVendorEvalService.ts` — `criterionList`, `reviewGet`, `reviewUpsert`
- `eprocContractVendorEvalHelpers.ts` — agregasi bobot dan revisi
- `eprocTransactionEditShell.css` — header, badan, footer tab form

## Bukan Tanggung Jawab Modul Ini

- Mengajukan, meninjau, menyetujui, atau mengunci penilaian
- Rekap lintas kontrak
- Menonaktifkan atau memblokir penyedia
- Menutup kontrak
