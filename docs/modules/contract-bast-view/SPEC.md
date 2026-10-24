# SPEC: contract-bast-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-24-contract-list-view-edit.md` Task 6 |
| Requirement | FSD-7.2; `docs/requirement/contract_management.md` §8 |

## Tujuan Modul

Profil baca satu Berita Acara Serah Terima. Tidak tampil di menu (`onmenu=0`, `onview=panel`). Dibuka dari daftar `contract-bast` lewat `useContractBastView` (`payload.bast_id`).

Layout ringkas mengikuti hero `request-view`: identitas, status, informasi, dan pratinjau tautan dokumen (`AppDocumentPreview`). Setujui dan tolak ada di profil. Pengajuan, inspeksi, dan temuan tetap dialog di daftar.

## Flow

1. Daftar `contract-bast` memanggil `openContractBastView({ bast_id, bast_nomor })`.
2. `bast_get` mengisi header, tautan dokumen, dan ringkasan serah terima bila ada.
3. PDF dan gambar dipratinjau; jenis lain menampilkan unduh. Tanpa URL, panel kosong.
4. Pemeriksa yang berhak menyetujui atau menolak dari profil bila status `submitted` atau `awaiting_approval`.
5. Kembali menutup tab dan membuka modul sumber (`from_module_id`) atau daftar `contract-bast`.

### Status / state

Sama dengan `bast` di daftar: `draft` → `submitted` | `awaiting_approval` → `approved` | `rejected` | `voided`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Baca |
| `vendor` | Baca own-data |
| `pemeriksa-bast` | Baca, setujui, tolak |
| `pengawas-teknis` | Baca |
| `contract-owner` | Baca |
| `executive` | Baca |

## Requirement yang Dicakup

- FSD-7.2 — melihat dokumen BAST
- Requirement Contract Management §8 — keputusan pada dokumen yang diajukan

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `bast` | Setujui atau tolak lewat service yang sama dengan daftar |
| `contract` | Penutupan diselesaikan saat BAST closure disetujui (di service) |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `bast`, `handover_*`, `inspection_finding` | `contract-bast` | Detail dan ringkasan serah terima |
| `contract`, `vendor`, `paket` | pelaksanaan / master | Label profil |
| `vendor_user` | vendor | Batas data milik penyedia |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract-bast` | membuka profil | `useContractBastView`; bukan `module('contract-bast')` |
| `contract-view` | deep-link ke daftar | Tab Pemeriksaan & BAST membuka `contract-bast` dengan `contract_id` |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada action proxy |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses profil | semua grup di atas | 0 |
| `bast_get` | `bast` | `get` | Detail BAST | semua grup di atas | 0 |
| `bast_approve` | `bast` | `approve` | Setujui BAST | `developer`, `pemeriksa-bast` | 1 |
| `bast_reject` | `bast` | `reject` | Tolak BAST | `developer`, `pemeriksa-bast` | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Setujui / tolak | sama dengan `bastDecide` di service daftar | Pengaju, PIC paket |

## Dependensi Helper `_shared`

- `eprocBastService.bastGet`, `bastDecide`
- `eprocBastHelpers` — label status, jenis, serah terima

## Bukan Tanggung Jawab Modul Ini

- Mengajukan BAST, serah terima, inspeksi, atau temuan (dialog di `contract-bast`)
- Milestone, termin, dan penutupan pengadaan di luar efek persetujuan BAST penutupan
