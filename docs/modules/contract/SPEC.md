# SPEC: contract

| Field | Nilai |
|-------|-------|
| Status | Implementasi (daftar saja; profil di `contract-view`) |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` |
| Design | `docs/superpowers/specs/2026-10-23-contract-management-design.md` |
| Requirement | `docs/requirement/contract_management.md` |

## Tujuan Modul

Modul **`contract`** adalah daftar pelaksanaan kontrak pasca penandatanganan. Profil (hero, tab, dokumen, addendum, riwayat) ada di **`contract-view`**, dibuka lewat `useContractView`. Modul ini bukan penutupan pengadaan (PO/SPK, Agreement, Kick Off, TTE) — itu di **`contract-closure`**.

## Flow

1. Header kontrak sudah ada (dibuat dari penutupan `contract-closure`, atau status masih `draft` / `pending_approval`).
2. Pengguna membuka **`contract`**. Daftar memfilter tenant; penyedia hanya melihat kontraknya (`vendor_user`); PIC murni (`contract-owner` tanpa grup luas) hanya kontrak dengan `pic_user_id` dirinya.
3. Klik judul atau ikon mata membuka **`contract-view`** (tab multi-instance). Modul ini tidak merender detail inline.
4. Pensil di daftar membuka **`contract-edit`** (`useContractEdit`). Aktivasi tetap dari menu daftar (`draft` atau `pending_approval` → `active`). Profil membuka form yang sama lewat tombol Ubah, lalu mengaktifkan, mencatat dokumen, dan mengajukan addendum. Pengajuan progres, tagihan, dan BAST dilakukan di modul sibling.
5. Addendum diajukan dari tab Addendum di `contract-view` pada kontrak `active` atau `suspended`. Pengajuan belum mengubah nilai. Persetujuan menggeser `current_value` sebesar delta dan, bila diisi, tanggal selesai serta jatuh tempo milestone/termin. `initial_value` dan baris `contract_version` tidak ditimpa. Progres, tagihan, pembayaran, dan BAST tidak dihapus. Penolakan hanya mengubah status addendum.
6. Dashboard portofolio membuka tab daftar ini dengan `contract_id` dan `focus_at`. Daftar lalu membuka `contract-view`. Modul ini tidak memanggil API dashboard.

### Status / state

`draft` → `pending_approval` → `active` → `suspended` | `completed` → `closed` | `terminated` | `expired` | `cancelled`

Mapping lama: `berjalan` → `active`, `selesai` → `completed`, `dibatalkan` → `cancelled`.

Yang boleh diaktifkan: `draft`, `pending_approval`. Yang boleh diubah metanya: `draft`, `pending_approval`, `active`, `suspended`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Semua action (setup, aktifkan, ubah meta, monitor) |
| `contract-owner` | Baca + ubah meta kontrak yang menjadi PIC-nya + picklist + ajukan addendum |
| `vendor` | Baca own-data (`vendor_user` → `vendor_id`) + catat meta dokumen non-final + lihat addendum |
| `executive` | Baca portofolio + picklist filter + daftar dokumen + daftar addendum |
| `keu` | Baca portofolio + picklist filter + daftar dokumen + daftar addendum |

Grup luas (`developer`, `tim-pengadaan`, `executive`, `keu`) melihat seluruh kontrak tenant. `contract-owner` yang juga anggota grup luas tidak dipersempit ke PIC.

## Requirement yang Dicakup

- Contract Management: daftar dan detail pelaksanaan (bukan PR/tender/evaluasi pengadaan)
- Design Fase 1: hub list/detail + deep-link sibling
- KPI progres dan pembayaran di `contract_get` masih angka ringkas (0 bila agregat sibling belum dihitung di hub)
- Dokumen: meta tautan `contract_document` (bukan unggah berkas biner)
- Addendum §11: baseline `initial_value` tetap; `current_value` berubah saat addendum disetujui
- Riwayat: jejak `audit_log` header `contract` plus entitas anak milik `contract_id` yang sama

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `contract` | `contract_activate` mengubah status menjadi `active`; `contract_update_meta` mengubah meta header. Saat addendum disetujui: `current_value` bergeser dan `contract_selesai` bila tanggal selesai baru diisi. `initial_value` tidak ditulis |
| `contract_document` | `document_upsert` menambah atau mengubah meta (jenis, nama, tautan, versi, final). Baris final tidak diubah |
| `contract_amendment` | `amendment_submit` menambah baris `submitted`. `amendment_approve` mengubah status menjadi `approved` atau `rejected` dan mencatat dampak |
| `contract_milestone`, `contract_payment_term` | Hanya `jatuh_tempo` baris yang disebut di jadwal addendum. Baris tidak ditambah atau dihapus |
| `audit_log` | Jejak `activate`, `update_meta`, `amend` (entitas `contract`), `upsert` (entitas `contract_document`), serta `submit` / `approve` / `reject` (entitas `contract_amendment`) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | header bersama `kontrak` | Daftar dan detail |
| `vendor`, `vendor_user` | vendor | Nama penyedia dan own-data |
| `organisasi` | master organisasi | Nama unit + picklist |
| `fw_users`, `fw_group_has_users` | framework | Nama PIC, lingkup grup |
| `contract_document` | dokumen pelaksanaan | Tab dokumen |
| `contract_amendment` | addendum pelaksanaan | Tab Addendum |
| `contract_version` | versi dokumen `kontrak` | Tidak diubah saat addendum disetujui; tetap terbaca |
| `contract_milestone`, `progress_report`, `progress_verification` | `contract-progress` | Agregat riwayat |
| `contract_payment_term`, `payment_term_requirement`, `payment_request`, `payment_transaction` | `contract-payment` | Agregat riwayat |
| `bast`, `handover_request`, `handover_inspection`, `inspection_finding` | `contract-bast` | Agregat riwayat |
| `po_spk`, `agreement` | penutupan `kontrak` | Ringkasan di tab Ringkasan |
| `audit_log` | jejak domain | Tab riwayat |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract-closure` | baca header / PO / agreement | Tabel bersama; Vue tidak memanggil `module('contract-closure')`. Modul `kontrak` retired |
| `contract-progress` | sibling | `modulesStore.openModule` + `contract_id` (`ready: true`) |
| `contract-payment` | sibling | `modulesStore.openModule` + `contract_id` (`ready: true`) |
| `contract-bast` | sibling | `modulesStore.openModule` + `contract_id` (`ready: true`) |
| `contract-warranty` | sibling | `modulesStore.openModule` + `contract_id` (`ready: true`) |
| `contract-vendor-eval` | sibling | `modulesStore.openModule` + `contract_id` (`ready: true`) |
| `contract-view` | profil | `useContractView` — Vue daftar tidak memanggil `module('contract-view')` |
| `contract-edit` | form setup | `useContractEdit` — Vue daftar tidak memanggil `module('contract-edit')` |
| `contract-dashboard` | masuk | Tab daftar menerima `contract_id` + `focus_at`, lalu membuka `contract-view` |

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
| `document_list` | `document` | `list` | Daftar meta dokumen | semua grup modul | 0 |
| `document_upsert` | `document` | `upsert` | Catat/ubah meta dokumen | `developer`, `tim-pengadaan`, `contract-owner`, `vendor` | 1 |
| `amendment_list` | `amendment` | `list` | Daftar addendum | semua grup modul | 0 |
| `amendment_submit` | `amendment` | `submit` | Ajukan addendum | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `amendment_approve` | `amendment` | `approve` | Setujui atau tolak addendum | `developer`, `tim-pengadaan` | 1 |

`contract_list` mengembalikan `listResponse` plus `summary.status_counts` dan `summary.total_nilai`. Hitungan status dan total nilai mengikuti filter lain, **tidak** filter status.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Aktivasi / ubah meta / dokumen / addendum | `audit_log` | pembaca tab Riwayat |
| Tenggat milestone dekat atau lewat | `eprocNotify` saat simpan milestone | PIC, pengawas teknis, penyedia |
| Laporan progres diajukan | `eprocNotify` di `contract-progress` | pengawas + PIC |
| Verifikasi minta revisi | `eprocNotify` di `contract-progress` | pengaju + akun penyedia |
| BAST diajukan | `eprocNotify` di `contract-bast` | pemeriksa + PIC paket |
| Tagihan masuk atau perlu perbaikan | `eprocNotify` di `contract-payment` | keuangan atau penyedia |

Pengingat terjadwal (bukan saat simpan) dan peristiwa Fase 2 (garansi, evaluasi) tidak dibuat di hub ini.

## Dependensi Helper `_shared`

- `eprocContractHelpers.ts` — status, sort whitelist, parse meta, parse dokumen, judul riwayat, bobot milestone
- `eprocContractAmendmentHelpers.ts` — delta nilai, baseline, jadwal terdampak, histori tidak dihapus
- `eprocContractAmendmentService.ts` — daftar, ajukan, setujui/tolak addendum
- `eprocContractService.ts` — list, get, activate, update meta, dokumen, riwayat agregat, picklist, lingkup vendor/PIC
- `fwModuleHelpers` (`listResponse`), `eprocAudit`, `eprocTahapContext`, `eprocDetailRules`, `fwUserFacingErrors`

## Deferred

- Field PIC dan form setup panjang ada di `contract-edit`, bukan dialog daftar.

## Bukan Tanggung Jawab Modul Ini

- Profil hero, tab dokumen (pratinjau), addendum, dan riwayat — **`contract-view`**
- Form setup meta (judul, jenis, metode, PIC, periode) — **`contract-edit`**
- Membuat header dari penetapan, PO/SPK, Agreement, Kick Off, TTE — modul **`contract-closure`**
- Milestone, laporan progres, verifikasi — **`contract-progress`**
- Termin, tagihan, sinkron bayar — **`contract-payment`**
- Pemeriksaan dan BAST — **`contract-bast`**
- Garansi, evaluasi vendor, buku besar, inventaris
