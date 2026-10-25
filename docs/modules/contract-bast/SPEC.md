# SPEC: contract-bast

| Field | Nilai |
|-------|-------|
| Status | Pemeriksaan serah terima, inspeksi, punch list, dan BAST (banyak dokumen per kontrak) |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` Task 1.4 |
| Requirement | FSD-7.2 (BAST penutupan); `docs/requirement/contract_management.md` §8 |

## Tujuan Modul

Modul **`contract-bast`** mengurus Berita Acara Serah Terima: daftar, detail, pengajuan, persetujuan, dan penolakan pada tabel `bast`. Penutupan pengadaan (`bast_jenis = closure`) dan pelaksanaan (`execution`) memakai tabel yang sama. Baris lama tanpa jenis dianggap penutupan.

Penutupan pengadaan (PO/SPK, Agreement, Kick Off) ada di `contract-closure`. Aksi BAST tidak dijalankan di sana.

Tampilan daftar: layout flat rule 25/28 (bukan shell `EprocDomainCard`); detail profil di `contract-bast-view`.

## Flow

1. Panitia atau penyedia membuka daftar BAST (filter kontrak, status, jenis). Tampilan awal jenis **pelaksanaan**. Jenis **penutupan** dan “semua jenis” tetap bisa dipilih. Klik baris membuka profil `contract-bast-view`. Ajukan, periksa, dan catat temuan tetap dialog di daftar ini.
2. Tab **Serah terima**: `handover_submit` membuat `handover_request` (`submitted`, atau `scheduled` bila jadwal diisi) plus `handover_item` bila lingkup diisi.
3. Tab **Inspeksi**: `handover_inspect` menjadwalkan (`scheduled`), memulai (`inspecting`, baris `handover_inspection` tanpa hasil), lalu mencatat hasil (`accepted` | `rectification_required` | `rejected`). Perbaikan boleh dijadwalkan atau diperiksa ulang.
4. Tab **Temuan**: `finding_upsert` mencatat punch list pada inspeksi. Temuan `blocker` yang masih `open` menolak hasil diterima dan menolak pengajuan BAST yang merujuk serah terima itu. `resolved` dan `waived` tidak menghalangi.
5. Tombol **Ajukan BAST dari serah terima ini** (status `accepted`) membuka tab BAST dengan `handover_request_id`. `bast_submit` pelaksanaan wajib merujuk serah terima `accepted` bila tabel serah terima ada. Penutupan boleh tanpa serah terima.
6. Satu kontrak boleh punya banyak BAST. Hanya baris draf atau ditolak yang ditimpa. Nomor yang diisi unik per tenant. `approved` / `voided` / `bast_terkunci` mengunci isian dokumen; koreksi adalah baris baru (`bast_versi` naik bila kolom ada). Persetujuan mengisi `bast_terkunci`.
7. `bast_approve` / `bast_reject` dari `submitted` atau `awaiting_approval`. Persetujuan **penutupan** menandai kontrak `completed` bila belum selesai/ditutup/dibatalkan. Persetujuan **pelaksanaan** tidak mengubah status kontrak.
8. Penyedia hanya melihat dan mengajukan kontrak miliknya. Penyedia tidak memeriksa, tidak mencatat temuan, dan tidak memutuskan BAST.
9. Daftar serah terima dan temuan memakai aksi baca `bast_list` dengan `daftar=handover` atau `daftar=finding` (tanpa action RBAC baru). Detail satu serah terima: `detail=true` + `handover_request_id`.

### Status / state

Serah terima (§8.4): `submitted` → `scheduled` → `inspecting` → `accepted` | `rectification_required` | `rejected`. Dari perbaikan boleh kembali ke `scheduled` atau `inspecting`. `accepted` dan `rejected` tidak berpindah lagi.

BAST: `draft` → `submitted` | `awaiting_approval` → `approved` | `rejected` | `voided`. Pengajuan di modul ini menulis `submitted` (keputusan langsung). `awaiting_approval` dikenali untuk keputusan. `approved` dan `voided` terkunci. Ditolak boleh diajukan ulang pada baris yang sama.

Jenis BAST: `closure` | `execution`. Lingkup opsional: `partial` | `final` | `milestone` | `pho` | `fho`. Jenis serah terima memakai nilai yang sama tanpa kosong (default `final`).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Baca, ajukan BAST, ajukan serah terima |
| `vendor` | Baca dan ajukan BAST serta serah terima kontrak sendiri |
| `pengawas-teknis` | Baca, inspeksi, temuan |
| `pemeriksa-bast` | Baca, setujui, tolak, inspeksi |
| `contract-owner` | Baca |
| `executive` | Baca |

## Requirement yang Dicakup

- FSD-7.2 — BAST pada pola penutupan, kini lewat modul ini
- Requirement Contract Management §8 — alur serah terima → inspeksi → temuan → BAST
- Desain §11 — `bast_jenis` memisahkan penutupan dan pelaksanaan

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `bast` | Ajukan, setujui, tolak. Kolom `bast_jenis` / `bast_lingkup` / `bast_nomor` / `handover_request_id` / `bast_versi` / `bast_terkunci` bila ada. Disahkan mengunci isian |
| `handover_request` | Permohonan serah terima |
| `handover_item` | Lingkup kuantitas yang diminta / diterima |
| `handover_inspection` | Jadwal pemeriksaan yang sudah mulai dan hasilnya |
| `inspection_finding` | Punch list |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | penutupan / pelaksanaan | Pastikan kontrak ada; penutupan diselesaikan saat BAST closure disetujui |
| `vendor`, `paket` | master / paket | Label daftar |
| `vendor_user` | vendor | Batas data milik penyedia |
| `handover_request` | modul ini | Validasi tautan BAST dan daftar pemeriksaan |
| `fw_users` / `fw_group_has_users` | framework | Penerima notifikasi dan deteksi grup vendor |
| `pic` | paket | Notifikasi PIC |
| `audit_log` | bersama | Jejak submit/approve/reject |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `kontrak` / `contract-view` | baca `contract`; tidak memanggil handler | Knex. Tab sibling membuka daftar ini dengan `contract_id` |
| `contract-bast-view` | detail satu BAST | `useContractBastView` dari daftar; keputusan setujui/tolak di profil |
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
| `handover_submit` | `handover` | `submit` | Ajukan serah terima | `developer`, `tim-pengadaan`, `vendor` | 0 |
| `handover_inspect` | `handover` | `inspect` | Jadwalkan, mulai, atau catat hasil | `developer`, `pemeriksa-bast`, `pengawas-teknis` | 1 |
| `finding_upsert` | `finding` | `upsert` | Catat atau perbarui temuan | `developer`, `pengawas-teknis` | 0 |
| `bast_handoff_inventory` | `bast` | `handoff_inventory` | Hook serah ke gudang/inventory (stub) | `developer`, `tim-pengadaan`, `pemeriksa-bast` | 0 |

`bast_handoff_inventory` menerima `bast_id`. Bila `inventory_enabled` tenant off → `{ ok: true, skipped: true }`. Bila on, masih stub (`skipped: true`, `stub: true`) sampai integrasi modul `inventory` tersedia.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Ajukan BAST | `eprocNotify` + audit | Pemeriksa yang diisi, PIC paket |
| Ajukan serah terima | `eprocNotify` + audit | PIC paket |
| Hasil pemeriksaan | `eprocNotify` + audit | Pemohon serah terima |
| Temuan dicatat / diubah | audit | — |
| Setujui / tolak | `fw_log_activity` (`log=1`) + `eprocNotify` + audit | Pengaju, PIC paket |
| Approval matrix | `startApproval` bila ada | Approver alur `bast`; kegagalan tidak menggagalkan pengajuan |

## Dependensi Helper `_shared`

- `eprocBastHelpers` — status BAST dan serah terima, kunci dokumen, temuan blocker, jenis, lingkup, urutan
- `eprocBastService` — list, get, submit, decide, handover, inspeksi, temuan
- `eprocContractHelpers.canVendorAccessContract`
- `eprocVendorHelpers` — `resolveVendorId`, `isVendorOwnDataActor`
- `eprocNotify`, `eprocAudit`, `eprocApproval`, `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Membuat header kontrak, PO/SPK, Agreement, Kick Off, TTE (`kontrak`)
- Milestone, progres, termin, tagihan
- Garansi dan evaluasi vendor
- Mengubah invoice menjadi lunas saat BAST disahkan
- Mutasi stok, kartu aset, atau penerimaan barang di modul `inventory` (hanya hook `bast_handoff_inventory`; implementasi penuh di fase integrasi)
