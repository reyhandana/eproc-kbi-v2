# SPEC: contract

| Field | Nilai |
|-------|-------|
| Status | Implementasi (Fase 1 hub list/detail) |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` |
| Design | `docs/superpowers/specs/2026-10-23-contract-management-design.md` |
| Requirement | `docs/requirement/contract_management.md` |

## Tujuan Modul

Modul **`contract`** adalah hub pelaksanaan kontrak pasca penandatanganan: daftar portofolio, detail dengan KPI ringkas, dan deep-link ke modul sibling. Modul ini bukan penutupan pengadaan (PO/SPK, Agreement, Kick Off, TTE) — itu tetap di modul **`kontrak`**.

## Flow

1. Header kontrak sudah ada (dibuat dari penutupan `kontrak`, atau status masih `draft` / `pending_approval`).
2. Pengguna membuka **`contract`**. Daftar memfilter tenant; penyedia hanya melihat kontraknya (`vendor_user`); PIC murni (`contract-owner` tanpa grup luas) hanya kontrak dengan `pic_user_id` dirinya.
3. Detail menampilkan hero, KPI (progres terverifikasi serta nilai tertagih/disetujui/dibayar masih **0** sampai modul progres/pembayaran hidup), tab Ringkasan, placeholder sibling, dokumen, dan riwayat audit.
4. Tim pengadaan mengaktifkan kontrak (`draft` atau `pending_approval` → `active`) dan mengubah meta header. Pengajuan progres, tagihan, dan BAST dilakukan di modul sibling.

### Status / state

`draft` → `pending_approval` → `active` → `suspended` | `completed` → `closed` | `terminated` | `expired` | `cancelled`

Mapping lama: `berjalan` → `active`, `selesai` → `completed`, `dibatalkan` → `cancelled`.

Yang boleh diaktifkan: `draft`, `pending_approval`. Yang boleh diubah metanya: `draft`, `pending_approval`, `active`, `suspended`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Semua action (setup, aktifkan, ubah meta, monitor) |
| `contract-owner` | Baca + ubah meta kontrak yang menjadi PIC-nya + picklist |
| `vendor` | Baca own-data (`vendor_user` → `vendor_id`) |
| `executive` | Baca portofolio + picklist filter |
| `keu` | Baca portofolio + picklist filter |

Grup luas (`developer`, `tim-pengadaan`, `executive`, `keu`) melihat seluruh kontrak tenant. `contract-owner` yang juga anggota grup luas tidak dipersempit ke PIC.

## Requirement yang Dicakup

- Contract Management: daftar dan detail pelaksanaan (bukan PR/tender/evaluasi pengadaan)
- Design Fase 1: hub list/detail + deep-link sibling
- KPI progres dan pembayaran sengaja stub 0 di `contract_get`

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `contract` | `contract_activate` mengubah `contract_status` menjadi `active`; `contract_update_meta` mengubah judul, jenis, unit, PIC, metode, periode, garansi, mata uang, catatan pajak |
| `audit_log` | Jejak `activate` dan `update_meta` (entitas `contract`) bila tabel ada |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | header bersama `kontrak` | Daftar dan detail |
| `vendor`, `vendor_user` | vendor | Nama penyedia dan own-data |
| `organisasi` | master organisasi | Nama unit + picklist |
| `fw_users`, `fw_group_has_users` | framework | Nama PIC, lingkup grup |
| `contract_document` | dokumen pelaksanaan | Tab dokumen (baca) |
| `po_spk`, `agreement` | penutupan `kontrak` | Ringkasan di tab Ringkasan |
| `audit_log` | jejak domain | Tab riwayat |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `kontrak` | baca header / PO / agreement | Tabel bersama; Vue tidak memanggil `module('kontrak')` |
| `contract-progress` | sibling (belum ada modul) | Tab placeholder `ready: false` sampai modul terdaftar |
| `contract-payment` | sibling (belum ada modul) | Tab placeholder `ready: false` sampai modul terdaftar |
| `contract-bast` | sibling | `modulesStore.openModule` + `contract_id` (`ready: true` bila modul terpasang) |
| `contract-warranty`, `contract-vendor-eval` | belum ada | Tab placeholder tanpa tombol buka |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada proxy ke modul lain |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul + lingkup | semua grup modul | 0 |
| `contract_list` | `contract` | `list` | Daftar + `summary` | semua grup modul | 0 |
| `contract_get` | `contract` | `get` | Detail hub + KPI stub | semua grup modul | 0 |
| `contract_activate` | `contract` | `activate` | Jadikan `active` | `developer`, `tim-pengadaan` | 1 |
| `contract_update_meta` | `contract` | `update_meta` | Ubah meta header | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `contract_vendor_picklist` | `contract` | `vendor_picklist` | Pilihan penyedia | staf (bukan `vendor`) | 0 |
| `contract_unit_picklist` | `contract` | `unit_picklist` | Pilihan unit | staf (bukan `vendor`) | 0 |

`contract_list` mengembalikan `listResponse` plus `summary.status_counts` dan `summary.total_nilai`. Hitungan status dan total nilai mengikuti filter lain, **tidak** filter status.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Aktivasi / ubah meta | `audit_log` | pembaca riwayat detail |
| Notifikasi inbox aktivasi | menyusul | PIC dan tim pengadaan (bukan bagian task hub ini) |

## Dependensi Helper `_shared`

- `eprocContractHelpers.ts` — status, sort whitelist, parse meta, bobot milestone
- `eprocContractService.ts` — list, get, activate, update meta, picklist, lingkup vendor/PIC
- `fwModuleHelpers` (`listResponse`), `eprocAudit`, `eprocTahapContext`, `eprocDetailRules`, `fwUserFacingErrors`

## Deferred (fix pass Task 1.1)

- Field **`pic_user_id`** di dialog ubah meta: API `contract_update_meta` dan `parseContractMetaPatch` sudah mendukung; UI belum (butuh picklist/search pengguna internal). PIC tetap tampil read-only di detail.

## Bukan Tanggung Jawab Modul Ini

- Membuat header dari penetapan, PO/SPK, Agreement, Kick Off, TTE — modul **`kontrak`**
- Milestone, laporan progres, verifikasi — **`contract-progress`**
- Termin, tagihan, sinkron bayar — **`contract-payment`**
- Pemeriksaan dan BAST — **`contract-bast`**
- Garansi, evaluasi vendor, buku besar, inventaris
