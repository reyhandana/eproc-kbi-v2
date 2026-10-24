# SPEC: contract-vendor-eval

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` Task 3.1 |
| Requirement | `docs/requirement/contract_management.md` §10 |

## Tujuan Modul

Modul **`contract-vendor-eval`** menilai kinerja penyedia selama realisasi kontrak. Nilai total adalah agregasi skor × bobot. Indikator bawaan berjumlah 100 persen dan dapat diganti per organisasi selama jumlah bobot aktif tetap 100.

Penilaian final dikunci. Revisi wajib menyertakan alasan dan jejak nilai sebelumnya. Skor, termasuk yang di bawah ambang, **tidak** menonaktifkan penyedia.

Modul `contract` adalah hub. Tab Evaluasi membuka modul ini dengan `contract_id`. Form skor berbobot ada di `contract-vendor-eval-edit` (tab). Daftar ini mengurus saringan, ajuan, tinjau, setujui, kunci, dan rekap.

## Flow

1. Saat indikator organisasi masih kosong, sistem mengisi lima indikator bawaan (35/25/20/10/10).
2. Penilai atau tim pengadaan membuka tab `contract-vendor-eval-edit` untuk menyimpan draf: jenis (tonggak, berkala, atau final), periode bila diisi, skala 0–100 atau 1–5, ambang lulus, nilai tiap indikator, komentar, dan catatan bukti. Setelah simpan, daftar ini memuat ulang lewat event `fw:vendor-eval-saved`.
3. Ajukan mengubah draf menjadi diajukan. Peninjau dapat menandai sedang ditinjau, lalu menyetujui.
4. Finalisasi mengunci penilaian yang sudah disetujui.
5. Revisi penilaian final wajib alasan. Status kembali ke draf dan nilai lama masuk histori.
6. Rekap menampilkan rata-rata nilai final per penyedia, dengan saringan periode dan jenis pekerjaan.

### Status / state

`draft → submitted → under_review → approved → finalized`

Setujui boleh langsung dari `submitted`. `finalized` kembali ke `draft` hanya lewat revisi beralasan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `penilai-vendor` | Mengisi, mengajukan, meninjau, menyetujui, mengunci, dan membaca rekap |
| `tim-pengadaan` | Sama dengan penilai (kelola dan baca) |
| `contract-owner` | Membaca penilaian kontrak yang menjadi tanggung jawabnya |
| `executive` | Membaca |

Penyedia tidak menilai. PIC murni hanya melihat kontrak dengan `pic_user_id` dirinya.

## Requirement yang Dicakup

- Requirement §10 — formulir indikator berbobot, periode, komentar dan bukti, pengesahan, kunci final, revisi beralasan, rekap lintas kontrak
- Desain F3 — `vendor_performance_criterion`, `vendor_performance_review`, `vendor_performance_scores`
- Bukan tanggung jawab desain §10 — tidak memblokir vendor dari skor

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `vendor_performance_criterion` | Indikator dan bobot per organisasi |
| `vendor_performance_review` | Penilaian, total, status, alasan dan histori revisi |
| `vendor_performance_scores` | Nilai dan salinan bobot per indikator |
| `audit_log` | Jejak simpan, revisi, ajuan, setujui, kunci |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | pelaksanaan | Lingkup, penyedia, PIC, jenis pekerjaan |
| `vendor` | penyedia | Nama pada daftar dan rekap; tidak diubah |
| `fw_users` | framework | Nama penilai |
| `fw_group_has_users` | framework | Lingkup peran |
| `fw_notifikasi` | framework | Kabar ke PIC saat diajukan atau dikunci |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | dibuka dari tab Evaluasi | `modulesStore.openModule` + `contract_id` |
| `contract-vendor-eval-edit` | form skor | `useContractVendorEvalEdit` — bukan `module('contract-vendor-eval-edit')` |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue, mengubah `vendor_status`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `vendor_score_summary` | pembaca rekap | Rata-rata final per penyedia, `blocks_vendor: false` |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | semua grup modul | 0 |
| `criterion_list` | `criterion` | `list` | Indikator aktif | semua grup modul | 0 |
| `review_list` | `review` | `list` | Daftar + `summary.status_counts` | semua grup modul | 0 |
| `review_upsert` | `review` | `upsert` | Simpan draf atau revisi final | `developer`, `penilai-vendor`, `tim-pengadaan` | 1 |
| `review_submit` | `review` | `submit` | Ajukan | grup yang sama | 1 |
| `review_approve` | `review` | `approve` | Tinjau (`mode=tinjau`) atau setujui | grup yang sama | 1 |
| `review_finalize` | `review` | `finalize` | Kunci | grup yang sama | 1 |
| `vendor_score_summary` | `vendor` | `score_summary` | Rekap lintas kontrak | semua grup modul | 0 |

`review_list` mengembalikan `listResponse`. Hitungan ringkasan mengikuti filter selain status. Skrip: `288_vendor_performance.sql`, `289_insert_contract-vendor-eval_module.sql` (belum dieksekusi).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Penilaian diajukan atau dikunci | `fw-notifikasi` | PIC kontrak, bila bukan pelaku |
| Simpan, revisi, ajuan, setujui, kunci | `audit_log` | jejak modul |

## Dependensi Helper `_shared`

- `eprocContractVendorEvalService.ts` — daftar, simpan, transisi status, rekap
- `eprocContractVendorEvalHelpers.ts` — agregasi bobot, kunci/revisi, rekap tanpa blokir
- `eprocNotify`, `eprocAudit`, `eprocTenant`, `fwModuleHelpers`

## Bukan Tanggung Jawab Modul Ini

- Menonaktifkan atau memblokir penyedia
- Menutup kontrak
- Mengubah progres, tagihan, atau garansi
- Form skor panjang (milik `contract-vendor-eval-edit`)
