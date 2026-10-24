# SPEC: contract-closure

| Field | Nilai |
|-------|-------|
| Status | Implementasi (G0) |
| Plan | `docs/superpowers/plans/2026-10-24-contract-list-view-edit.md` Task 1 |
| Requirement | FSD-7.1–7.4; PRD §5.7 |

## Tujuan Modul

Modul **`contract-closure`** menggantikan layar penutupan yang sebelumnya hidup di **`kontrak`**: header kontrak dari penetapan pemenang, versioning dokumen, PO/SPK, Agreement, Kick Off, handoff Legal, dan pencatatan TTE internal.

Pelaksanaan setelah tanda tangan tetap di **`contract`** / **`contract-*`**. Keputusan BAST (ajukan, setujui, tolak) tetap di **`contract-bast`**. Kode modul `kontrak` sudah dihapus; registrasi DB-nya dicabut oleh skrip `292` (belum dieksekusi).

## Flow

1. Prasyarat: `penetapan` paket berstatus `ditetapkan`. `kontrak_insert` membuat satu baris `contract` (unik per paket), menyalin vendor dan nilai, pola dari flag tenant `contract_closure_pattern`.
2. `kontrak_versi_add` menambah versi dokumen (`draft` / `revisi` / `addendum`).
3. Pola B: `po_spk_upsert` (termasuk ToP) lalu `agreement_upsert`.
4. Pola A: `kontrak_handoff_legal` / `kontrak_return_legal` pada `contract_legal`.
5. Pola C: cukup versi dokumen; `kontrak_tutup_simple` menutup kontrak bila minimal satu versi ada.
6. `kick_off_upsert` mencatat jadwal dan notulen. `kontrak_tte_sign` mencatat TTE internal bila flag `tte_enabled`.
7. Penyedia memakai `kontrak_saya_list` / `kontrak_saya_get` (hanya kontrak `vendor_id` miliknya).

### Status / state

`contract_status`: `draft` → `active` → `completed` | `cancelled`

`contract_pola_penutupan`: `legal_handoff` | `po_spk_agreement_bast` | `simple_spk`

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Buat kontrak, versi, PO/SPK, Agreement, Kick Off, tutup pola C, TTE, handoff |
| `legal` | Baca, handoff/return, TTE |
| `executive` | Baca daftar, detail, Kick Off |
| `vendor` | Hanya `kontrak_saya_list` / `kontrak_saya_get` |

Pemeriksa BAST tidak diberi hak di modul ini.

## Requirement yang Dicakup

- FSD-7.1 — pola A handoff Legal
- FSD-7.2 — pola B PO/SPK + Agreement + Kick Off
- FSD-7.3 — pola C SPK sederhana
- FSD-7.4 — versioning dan TTE internal

## Tabel DB

### Ditulis (milik domain penutupan)

| Tabel | Fungsi |
|-------|--------|
| `contract` | Header kontrak per paket |
| `contract_version` | Versi dokumen |
| `contract_legal` | Jejak handoff/return Legal |
| `po_spk` | PO/SPK + ToP |
| `agreement` | Dokumen Agreement |
| `kick_off` | Jadwal dan notulen |
| `tte_dokumen` | Jejak TTE internal (`tte_entitas` tetap `kontrak` / `agreement` / `bast`) |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `penetapan` | `penetapan` | Gate buat kontrak |
| `paket` | `paket` | Judul paket |
| `vendor` | `vendor` | Nama penyedia |
| `bast` | `contract-bast` | Dibaca pada detail penyedia; tidak diubah di sini |
| `fw_users` / `fw_group_has_users` | framework | Audit dan gate ToP |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `penetapan` | baca penetapan `ditetapkan` | Knex di service modul ini |
| `paket` | tautan tahap `po_spk` / `agreement` / `kick_off` / `kontrak` | `openModule('contract-closure')` |
| `contract` | sibling pelaksanaan | Tabel `contract` bersama; Vue tidak memanggil `module('contract')` |
| `contract-bast` | sibling BAST | Tombol buka tab `openModule`; bukan `module('contract-bast')` |
| `kontrak` | retired | Kode dihapus; `292` mencabut `fw_modules` / RBAC dan memindahkan tautan tahap penutupan (belum dieksekusi). `bast` tetap di sini tidak disentuh |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `kontrak_paket_picklist` | Tim pengadaan | Paket penetapan `ditetapkan` yang belum punya kontrak |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul | `developer`, `tim-pengadaan`, `legal`, `executive` | 0 |
| `kontrak_list` | `kontrak` | `list` | Daftar | grup baca di atas | 0 |
| `kontrak_get` | `kontrak` | `get` | Detail | grup baca di atas | 0 |
| `kontrak_insert` | `kontrak` | `insert` | Buat dari penetapan | `developer`, `tim-pengadaan` | 1 |
| `kontrak_versi_add` | `kontrak` | `versi_add` | Tambah versi | `developer`, `tim-pengadaan` | 1 |
| `po_spk_upsert` | `po_spk` | `upsert` | PO/SPK + ToP | `developer`, `tim-pengadaan` | 0 |
| `agreement_upsert` | `agreement` | `upsert` | Agreement | `developer`, `tim-pengadaan` | 0 |
| `kontrak_paket_picklist` | `kontrak` | `paket_picklist` | Picklist paket | `developer`, `tim-pengadaan` | 0 |
| `kontrak_handoff_legal` | `kontrak` | `handoff_legal` | Handoff Legal | `developer`, `tim-pengadaan`, `legal` | 1 |
| `kontrak_return_legal` | `kontrak` | `return_legal` | Kembali ke pengadaan | `developer`, `legal` | 1 |
| `kick_off_upsert` | `kick_off` | `upsert` | Kick Off | `developer`, `tim-pengadaan` | 0 |
| `kick_off_list` | `kick_off` | `list` | Daftar Kick Off | `developer`, `tim-pengadaan`, `executive` | 0 |
| `kontrak_tutup_simple` | `kontrak` | `tutup_simple` | Tutup pola C | `developer`, `tim-pengadaan` | 1 |
| `kontrak_tte_sign` | `kontrak_tte` | `sign` | Catat TTE | `developer`, `tim-pengadaan`, `legal` | 1 |
| `kontrak_saya_list` | `kontrak` | `saya_list` | Daftar milik penyedia | `developer`, `vendor` | 0 |
| `kontrak_saya_get` | `kontrak` | `saya_get` | Detail milik penyedia | `developer`, `vendor` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Kontrak dibuat, versi, tutup pola C | `fw_log_activity` (`log=1`) + audit | Audit |
| Handoff / return Legal | `eprocNotify` | Grup `legal` / `tim-pengadaan` |
| TTE tercatat | audit | Audit |

## Dependensi Helper `_shared`

- `eprocContractClosureService` — dispatch aksi
- `eprocContractClosureHelpers` — validasi dan pesan
- `eprocContractClosureSaya` — daftar/detail penyedia
- `fwModuleHelpers`, `fwUserFacingErrors`, `eprocNotify`, `eprocAudit`, `eprocFlags`, `eprocTenant`

## Bukan Tanggung Jawab Modul Ini

- Pelaksanaan kontrak (milestone, progres, termin, tagihan, garansi, evaluasi) — `contract` / `contract-*`
- Ajukan / setujui / tolak BAST — `contract-bast`
- Mencabut modul `kontrak` dan merelink `md_tahap_module` di database — skrip 292 (Task 2)
- Integrasi PKI eksternal
