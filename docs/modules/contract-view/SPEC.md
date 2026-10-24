# SPEC: contract-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-24-contract-list-view-edit.md` |
| Design | `docs/superpowers/specs/2026-10-24-contract-list-view-edit-design.md` |
| Requirement | `docs/requirement/contract_management.md` |

## Tujuan Modul

Profil **baca dan aksi ringan** satu kontrak pelaksanaan. Tidak tampil di menu (`onmenu=0`, `onview=panel`). Dibuka sebagai tab multi-instance dari daftar `contract` lewat `openContractView` (`payload.contract_id`). Tanpa id → pesan untuk kembali ke daftar.

Layout mengikuti hero + tab `request-view`, dengan isi dari detail pelaksanaan: KPI, ringkasan, deep-link sibling, addendum, dokumen (daftar kiri + `AppDocumentPreview` kanan), dan riwayat. Tombol Ubah membuka `contract-edit`. Dialog yang tersisa hanya meta dokumen dan ajuan addendum.

## Flow

1. Daftar `contract` (atau deep-link dashboard yang mendarat di daftar) memanggil `openContractView({ contract_id, contract_title })`.
2. `data_list` mengisi lingkup penyedia. `contract_get` mengisi header, KPI, penutupan, dan aktivitas. `document_list` mengisi tab Dokumen. `amendment_list` mengisi tab Addendum.
3. Tab Dokumen: pilih berkas di kiri; PDF dan gambar dipratinjau di kanan; jenis lain menampilkan unduh.
4. Aktifkan, catat dokumen, dan ajukan/putuskan addendum memakai action modul ini. Ubah meta membuka `contract-edit`. Setelah simpan di profil (dokumen, addendum, aktivasi), event `fw:contract-saved` menyegarkan daftar.
5. Tab sibling membuka modul terkait lewat `openModule` + `contract_id` (bukan `module('modul-lain')`).

### Status / state

Sama dengan header `contract`: `draft` → `pending_approval` → `active` → `suspended` | `completed` → `closed` | `terminated` | `expired` | `cancelled`.

Yang boleh diaktifkan: `draft`, `pending_approval`. Yang boleh diubah metanya: `draft`, `pending_approval`, `active`, `suspended`. Addendum diajukan saat `active` atau `suspended`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Semua action |
| `contract-owner` | Baca + ubah meta + dokumen + ajukan addendum + picklist unit |
| `vendor` | Baca own-data + catat dokumen non-final + daftar addendum |
| `executive` | Baca + picklist unit + daftar dokumen + daftar addendum |
| `keu` | Baca + picklist unit + daftar dokumen + daftar addendum |

## Requirement yang Dicakup

- Contract Management: profil pelaksanaan satu kontrak
- Pratinjau dokumen PDF/gambar di tab Dokumen (rule 28)
- Addendum §11: baseline `initial_value` tetap; `current_value` berubah saat addendum disetujui
- Riwayat: jejak `audit_log` pada payload `contract_get` (bukan action terpisah)

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `contract` | `contract_activate`, `contract_update_meta`, serta pergeseran `current_value` saat addendum disetujui |
| `contract_document` | `document_upsert` |
| `contract_amendment` | `amendment_submit`, `amendment_approve` |
| `contract_milestone`, `contract_payment_term` | Hanya jatuh tempo yang disebut jadwal addendum |
| `audit_log` | Jejak aktivasi, ubah meta, dokumen, dan addendum |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | header bersama | Profil |
| `vendor`, `vendor_user` | vendor | Nama penyedia dan own-data |
| `organisasi` | master organisasi | Nama unit + picklist |
| `fw_users` | framework | Nama PIC dan aktor riwayat |
| `contract_document` | dokumen pelaksanaan | Tab dokumen |
| `contract_amendment` | addendum | Tab Addendum |
| `po_spk`, `agreement` | `contract-closure` | Ringkasan penutupan |
| `audit_log` | jejak domain | Tab riwayat (lewat `contract_get`) |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | dibuka dari daftar | `useContractView` — bukan `module('contract')` |
| `contract-edit` | tombol Ubah | `useContractEdit` — bukan `module('contract-edit')` |
| `contract-progress` / `contract-payment` / `contract-bast` / `contract-warranty` / `contract-vendor-eval` | sibling | `modulesStore.openModule` + `contract_id` |
| Tabel domain | baca/tulis | Knex `_shared/eprocContractService` dan `eprocContractAmendmentService` |

Tidak boleh: impor handler modul lain, `module('contract', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Lingkup penyedia / PIC | semua grup modul | 0 |
| `contract_get` | `contract` | `get` | Detail + KPI + aktivitas + penutupan | semua | 0 |
| `contract_activate` | `contract` | `activate` | Jadikan `active` | `developer`, `tim-pengadaan` | 1 |
| `contract_update_meta` | `contract` | `update_meta` | Ubah meta header | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `contract_unit_picklist` | `contract` | `unit_picklist` | Pilihan unit | staf (bukan `vendor`) | 0 |
| `document_list` | `document` | `list` | Daftar meta dokumen | semua | 0 |
| `document_upsert` | `document` | `upsert` | Catat/ubah meta dokumen | `developer`, `tim-pengadaan`, `contract-owner`, `vendor` | 1 |
| `amendment_list` | `amendment` | `list` | Daftar addendum | semua | 0 |
| `amendment_submit` | `amendment` | `submit` | Ajukan addendum | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `amendment_approve` | `amendment` | `approve` | Setujui atau tolak | `developer`, `tim-pengadaan` | 1 |

Skrip: `docs/database/script/293_insert_contract-view_module.sql` (belum dieksekusi sampai dikonfirmasi).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Simpan meta / aktifkan / addendum | `fw:contract-saved` | Daftar `contract` memuat ulang |
| Jejak mutasi | `audit_log` | Tab Riwayat |

## Dependensi Helper `_shared`

- `eprocContractService.ts` — `dataList`, `contractGet`, `contractActivate`, `contractUpdateMeta`, `contractUnitPicklist`, `documentList`, `documentUpsert`
- `eprocContractAmendmentService.ts` — `amendmentList`, `amendmentSubmit`, `amendmentApprove`
- `eprocContractHelpers.ts` — status boleh diubah / diaktifkan
- `eprocDetailRules.ts` — durasi dan hari relatif

## Bukan Tanggung Jawab Modul Ini

- Daftar paginasi dan filter portofolio — `contract`
- Form setup panjang (rule 26) — `contract-edit`
- Milestone, tagihan, BAST, garansi, evaluasi — modul sibling
- Penutupan PO/SPK dan Agreement — `contract-closure`

## Deferred

- (kosong — PIC diisi di `contract-edit`)
