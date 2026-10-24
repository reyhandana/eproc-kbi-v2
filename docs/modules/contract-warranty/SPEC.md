# SPEC: contract-warranty

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` Task 2.3 |
| Requirement | `docs/requirement/contract_management.md` §9 |

## Tujuan Modul

Modul **`contract-warranty`** mencatat masa garansi atau pemeliharaan suatu kontrak, klaim kerusakan selama masa itu, dan pelepasan retensi bila diperjanjikan. Tanggal mulai diisi eksplisit. Tanggal berita acara serah terima tidak dipakai sebagai tanggal mulai.

Modul `contract` tetap menjadi hub. Tab Garansi membuka modul ini dengan `contract_id`. Mutasi masa garansi, klaim, tindak lanjut, dan pelepasan retensi hanya lewat dialog di halaman daftar.

## Flow

1. Tim pengadaan atau PIC mencatat masa garansi: judul, tanggal mulai, tanggal selesai, hari tanggapan, hari penyelesaian, dan retensi (tidak ada atau ditahan beserta nilainya).
2. Penyedia, PIC, atau tim pengadaan mengajukan klaim hanya bila hari ini berada di antara tanggal mulai dan selesai. Tenggat SLA dihitung dari tanggal ajuan.
3. PIC, tim pengadaan, atau pengawas menindaklanjuti klaim: ditangani, selesai, atau ditolak. Selesai dan ditolak wajib punya catatan.
4. Tim pengadaan atau keuangan melepas retensi yang berstatus ditahan setelah tidak ada klaim terbuka.
5. Saat daftar dibuka, PIC yang masa garansinya berakhir dalam 14 hari mendapat satu pengingat. Pengingat tidak diulang sampai tanggal selesai berubah.

### Status / state

Masa garansi tersimpan: `active | closed`. Tampilan `expired` dihitung bila tanggal selesai sudah lewat dan status masih `active`.

Klaim: `submitted → in_progress → resolved | rejected`. Dari `submitted` boleh langsung `resolved` atau `rejected`.

Retensi: `none | held | released`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Mencatat masa, klaim, tindak lanjut, dan melepas retensi |
| `contract-owner` | Mencatat masa serta mengajukan dan menindaklanjuti klaim pada kontrak yang menjadi tanggung jawabnya |
| `pengawas-teknis` | Membaca dan menindaklanjuti klaim |
| `keu` | Membaca dan melepas retensi |
| `vendor` | Membaca dan mengajukan klaim kontrak sendiri |
| `executive` | Membaca |

Penyedia murni dibatasi `vendor_user` → `vendor_id` → `contract.vendor_id`. PIC murni hanya melihat kontrak dengan `pic_user_id` dirinya. Staf luas melihat seluruh tenant.

## Requirement yang Dicakup

- Requirement §9 — awal dan akhir masa garansi, klaim, SLA, penugasan penyedia kontrak, catatan perbaikan, pengingat menjelang akhir, dan pelepasan retensi
- Aturan §9 — masa garansi tidak diasumsikan mulai dari tanggal BAST final; `starts_at` wajib eksplisit

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `contract_warranty` | Masa garansi, SLA, retensi, stempel pengingat akhir |
| `warranty_claim` | Klaim, tenggat, catatan tindak lanjut |
| `audit_log` | Jejak simpan, ajuan, tindak lanjut, dan pelepasan |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | pelaksanaan | Status, PIC, penyedia, lingkup |
| `contract_item` | pelaksanaan | Opsional, bila masa menempel pada satu item |
| `vendor` | penyedia | Penugasan klaim ke penyedia kontrak |
| `vendor_user` | vendor | Batas data milik penyedia |
| `fw_group_has_users` | framework | Lingkup peran |
| `fw_notifikasi` | framework | Pengingat akhir masa dan klaim baru |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | dibuka dari tab Garansi | `modulesStore.openModule` + `contract_id` |
| `contract-bast` | tidak dibaca | Tanggal BAST tidak menjadi `starts_at` |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | semua grup modul | 0 |
| `warranty_list` | `warranty` | `list` | Daftar + ringkasan + klaim baris terpilih | semua grup modul | 0 |
| `warranty_upsert` | `warranty` | `upsert` | Tambah atau ubah masa | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `claim_submit` | `claim` | `submit` | Ajukan klaim | `developer`, `tim-pengadaan`, `contract-owner`, `vendor` | 1 |
| `claim_resolve` | `claim` | `resolve` | Tindak lanjut klaim | `developer`, `tim-pengadaan`, `contract-owner`, `pengawas-teknis` | 1 |
| `retention_release` | `retention` | `release` | Lepas retensi | `developer`, `tim-pengadaan`, `keu` | 1 |

`warranty_list` mengembalikan `listResponse` plus `summary` (hitungan status, klaim terbuka, mendekati akhir, retensi ditahan, dan `claims` bila `contract_warranty_id` dikirim). Hitungan ringkasan mengikuti filter selain status.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Masa berakhir dalam 14 hari | `fw-notifikasi` | PIC kontrak, sekali sampai tanggal selesai berubah |
| Klaim baru | `fw-notifikasi` | PIC kontrak |

## Dependensi Helper `_shared`

- `eprocContractWarrantyService.ts` — daftar, simpan, klaim, retensi, pengingat
- `eprocContractWarrantyHelpers.ts` — jendela tanggal, SLA, transisi klaim, retensi
- `eprocNotify`, `eprocAudit`, `eprocTenant`, `fwModuleHelpers`

## Bukan Tanggung Jawab Modul Ini

- Menentukan tanggal mulai dari BAST final
- Membayar retensi di buku besar
- Menutup kontrak
- Evaluasi kinerja penyedia
