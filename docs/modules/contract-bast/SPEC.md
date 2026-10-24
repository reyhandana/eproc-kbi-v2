# SPEC: contract-bast

| Field | Nilai |
|-------|-------|
| Status | Implementasi MVP (list / detail / ajukan / putuskan). Pemeriksaan serah terima masih stub |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` Task 0.5 |
| Requirement | FSD-7.2 (BAST penutupan); pelaksanaan BAST mengikuti `docs/superpowers/specs/2026-10-23-contract-management-design.md` §4.2 / §5 |

## Tujuan Modul

Modul **`contract-bast`** mengurus Berita Acara Serah Terima: daftar, detail, pengajuan, persetujuan, dan penolakan pada tabel `bast`. Penutupan pengadaan (`bast_jenis = closure`) dan pelaksanaan (`execution`) memakai tabel yang sama. Baris lama tanpa jenis dianggap penutupan.

Modul `kontrak` tetap untuk PO/SPK, Agreement, Kick Off, dan TTE. Aksi BAST tidak lagi dijalankan di sana.

## Flow

1. Panitia atau penyedia membuka daftar (filter kontrak, status, jenis; tampilan awal jenis pelaksanaan).
2. `bast_submit` — buat baris baru atau ajukan ulang baris draf/ditolak pada kontrak + jenis + lingkup yang sama. Wajib tautan dokumen. Jenis kosong disimpan sebagai `closure`.
3. Opsional `startApproval` bila matriks ada; bila tidak, status tetap `submitted` dan pemeriksa memutuskan langsung.
4. `bast_approve` / `bast_reject` — hanya dari `submitted`. Persetujuan **penutupan** menandai kontrak `completed` bila belum selesai/ditutup/dibatalkan. Persetujuan **pelaksanaan** tidak mengubah status kontrak.
5. Penyedia hanya melihat dan mengajukan kontrak miliknya (`vendor_user` → `vendor_id`). Penyedia tidak dapat memutuskan.
6. `handover_submit`, `handover_inspect`, `finding_upsert` mengembalikan pesan bahwa pemeriksaan belum tersedia.

### Status / state

`draft` → `submitted` → `approved` | `rejected` (ditolak boleh diajukan ulang).

Jenis: `closure` | `execution`. Lingkup opsional: `partial` | `final` | `milestone` | `pho` | `fho`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Baca dan ajukan BAST |
| `vendor` | Baca dan ajukan BAST kontrak sendiri |
| `pemeriksa-bast` | Baca, setujui, tolak |
| `pengawas-teknis` | Baca; inspeksi/temuan (stub) |
| `contract-owner` | Baca |
| `executive` | Baca |

## Requirement yang Dicakup

- FSD-7.2 — BAST pada pola penutupan, kini lewat modul ini
- Desain Contract Management §5 — alur handover → inspeksi → BAST (handover masih stub)
- Desain §11 — `bast_jenis` memisahkan penutupan dan pelaksanaan

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `bast` | Ajukan, setujui, tolak. Kolom `bast_jenis` / `bast_lingkup` / `bast_nomor` / `handover_request_id` bila ada |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | penutupan / pelaksanaan | Pastikan kontrak ada; penutupan diselesaikan saat BAST closure disetujui |
| `vendor`, `paket` | master / paket | Label daftar |
| `vendor_user` | vendor | Batas data milik penyedia |
| `handover_request` | pemeriksaan (Fase 1) | Validasi tautan bila diisi |
| `fw_users` / `fw_group_has_users` | framework | Penerima notifikasi dan deteksi grup vendor |
| `pic` | paket | Notifikasi PIC |
| `audit_log` | bersama | Jejak submit/approve/reject |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `kontrak` | baca `contract`; tidak memanggil handler | Knex. UI kontrak hanya `openModule` ke modul ini |
| `paket` | tahap `bast` membuka modul ini | `md_tahap_module` setelah skrip `279` |
| `vendor` | own-data | `vendor_user` di service |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada action proxy. Modul lain membaca tabel `bast` lewat Knex bila perlu |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul (sama dengan daftar) | `developer`, `tim-pengadaan`, `vendor`, `pemeriksa-bast`, `pengawas-teknis`, `contract-owner`, `executive` | 0 |
| `bast_list` | `bast` | `list` | Daftar BAST | sama dengan `data_list` | 0 |
| `bast_get` | `bast` | `get` | Detail BAST | sama dengan `data_list` | 0 |
| `bast_submit` | `bast` | `submit` | Ajukan BAST | `developer`, `tim-pengadaan`, `vendor` | 0 |
| `bast_approve` | `bast` | `approve` | Setujui BAST | `developer`, `pemeriksa-bast` | 1 |
| `bast_reject` | `bast` | `reject` | Tolak BAST | `developer`, `pemeriksa-bast` | 1 |
| `handover_submit` | `handover` | `submit` | Stub pengajuan serah terima | `developer`, `tim-pengadaan`, `vendor` | 0 |
| `handover_inspect` | `handover` | `inspect` | Stub inspeksi | `developer`, `pemeriksa-bast`, `pengawas-teknis` | 1 |
| `finding_upsert` | `finding` | `upsert` | Stub temuan | `developer`, `pengawas-teknis` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Ajukan BAST | `eprocNotify` + audit | Pemeriksa yang diisi, PIC paket |
| Setujui / tolak | `fw_log_activity` (`log=1`) + `eprocNotify` + audit | Pengaju, PIC paket |
| Approval matrix | `startApproval` bila ada | Approver alur `bast`; kegagalan tidak menggagalkan pengajuan |

## Dependensi Helper `_shared`

- `eprocBastHelpers` — status, jenis, lingkup, urutan
- `eprocBastService` — list, get, submit, decide, stub handover
- `eprocContractHelpers.canVendorAccessContract`
- `eprocVendorHelpers` — `resolveVendorId`, `isVendorOwnDataActor`
- `eprocNotify`, `eprocAudit`, `eprocApproval`, `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Membuat header kontrak, PO/SPK, Agreement, Kick Off, TTE (`kontrak`)
- Milestone, progres, termin, tagihan
- Garansi dan evaluasi vendor
- Alur pemeriksaan lengkap (handover item, inspeksi, punch list) — Fase 1
