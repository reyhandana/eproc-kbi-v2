# SPEC: usulan-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/08-usulan.md` |
| Requirement | FSD-3.1–3.2, PRD §5.3; Tech Spec §6.1 |

## Tujuan Modul

Wizard buat dan ubah **usulan pengadaan**. Modul ini tidak tampil di menu (`onmenu=0`); dibuka sebagai dialog (`onview=modal`) dari `usulan` atau `usulan-view` lewat `openModule(..., asModal=true, payload)`.

Aturan bisnis (status draft/dikembalikan, justifikasi penunjukan, ikatan pagu, submit + approval) sama dengan `usulan` — logika Knex ada di `_shared/eprocUsulanService.ts`.

## Flow

1. Daftar `usulan` memanggil `openUsulanCreate` / `openUsulanEdit` (`useUsulanEdit`).
2. Wizard: Identitas → Metode & anggaran → Lingkup (simpan draf) → Lampiran → Tim & penyedia → Tinjau.
3. Langkah lampiran/tim/vendor aktif setelah `usulan_id` ada.
4. Simpan draf (`usulan_insert` / `usulan_update`); ajukan di langkah tinjau (`usulan_submit`).
5. Setelah simpan, event window `fw:usulan-saved` agar daftar/profil memuat ulang.

### Status / state

`draft` / `dikembalikan` dapat diedit. Setelah `pending` ke atas, form terkunci.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `unit-pemohon` | CRUD draft, dokumen, tim, vendor, submit, picklist |
| `approver` / `keu` / `kepatuhan` / `tim-pengadaan` | Baca get + picklist (tanpa mutasi) |

## Requirement yang Dicakup

- FSD-3.1 — Form mandiri (`standalone_form`)
- FSD-3.2 — Pengisian usulan, tim, vendor, penunjukan, submit
- PRD §5.3 — Procurement requisition

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `usulan` | Header + status + HPS |
| `usulan_detail` | Lingkup / justifikasi |
| `usulan_dokumen` | Lampiran |
| `usulan_tim` | Anggota tim |
| `usulan_vendor` | Undangan penyedia |
| `rencana_item` | Reserve/release saldo saat submit (milik `rencana`) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `md_metode` / `metode` | `master-data-metode` | Picklist + heuristik penunjukan |
| `rencana` / `rencana_item` | `rencana` | Ikatan pagu |
| `vendor` | `vendor` | Undangan aktif |
| `tenant_config` | `config-engine` | Flags |
| `approval_*` | approval shared | `startApproval` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `usulan` | dibuka dari daftar | composable `useUsulanEdit` — **bukan** `module('usulan')` dari Vue |
| `usulan-view` | dibuka dari profil | composable yang sama |
| Tabel domain | baca/tulis | Knex di handler sendiri / `_shared/eprocUsulanService` |

Tidak boleh: impor handler `usulan.ts`, `module('usulan', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. Tetangga baca tabel `usulan` dari handler mereka. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka wizard + meta flag | semua grup di atas | 0 |
| `usulan_get` | `usulan` | `get` | Muat form | semua | 0 |
| `usulan_insert` | `usulan` | `insert` | Buat draft | `developer`, `unit-pemohon` | 1 |
| `usulan_update` | `usulan` | `update` | Ubah draft | `developer`, `unit-pemohon` | 1 |
| `usulan_submit` | `usulan` | `submit` | Ajukan | `developer`, `unit-pemohon` | 1 |
| `usulan_tim_sync` | `usulan_tim` | `sync` | Sinkron tim | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_add` | `usulan_vendor` | `add` | Undang vendor | `developer`, `unit-pemohon` | 1 |
| `usulan_vendor_remove` | `usulan_vendor` | `remove` | Hapus undangan | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_list` | `usulan_dokumen` | `list` | Daftar lampiran | semua | 0 |
| `usulan_dokumen_insert` | `usulan_dokumen` | `insert` | Tambah lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_delete` | `usulan_dokumen` | `delete` | Hapus lampiran | `developer`, `unit-pemohon` | 1 |
| `usulan_metode_picklist` | `usulan` | `metode_picklist` | Picklist metode | semua | 0 |
| `usulan_vendor_picklist` | `usulan` | `vendor_picklist` | Picklist vendor | semua | 0 |
| `usulan_rencana_item_picklist` | `usulan` | `rencana_item_picklist` | Picklist item rencana | semua | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Mutasi (log=1) | `fw_log_activity` | Audit |
| Simpan / ajukan | `fw:usulan-saved` (window) | Daftar + profil |
| Submit | approval engine / `fw-notifikasi` | Approver |

## Dependensi Helper `_shared`

- `eprocUsulanService.ts` — query/mutasi domain
- `eprocUsulanHelpers.ts` — validasi pagu, penunjukan, pesan
- `eprocFlags` / `eprocTenant` / `eprocApproval` / `eprocAudit`

## Bukan Tanggung Jawab Modul Ini

- Daftar usulan — `usulan`
- Profil baca — `usulan-view`
- Membentuk paket — `paket`
