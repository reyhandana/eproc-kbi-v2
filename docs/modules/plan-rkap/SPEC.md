# SPEC: plan-rkap

| Field | Nilai |
|-------|-------|
| Status | Implementasi (daftar baca-saja + data contoh) |
| Plan | `docs/plans/06-rencana.md` (abstraksi RKAP); modul ini memisahkan cermin anggaran dari paket RUP |
| Requirement | FSD-2.1 (alur rkap: pagu per unit/tahun dari sumber eksternal), PRD §5.2 |

## Tujuan Modul

Modul ini menampilkan **rencana anggaran (RKAP)** sebagai tabel. Satu baris = satu pos anggaran (CAPEX atau OPEX) yang berasal dari **sistem penganggaran lain**, bukan isian paket pengadaan.

Tidak ada form tambah atau ubah. Perubahan angka dilakukan di sistem sumber, lalu dicerminkan ke tabel `plan_rkap`. Kunci cermin adalah `plan_rkap_sumber` + `plan_rkap_sumber_id` per tenant. Konektor ke sistem luar belum dipasang; skrip seed mengisi **data contoh** seolah baris itu sudah disinkronkan dari E-RKAP.

Modul `plan` tetap pemilik paket RUP (`plan_item`). Modul ini tidak membuat, mengubah, atau mengunci saldo paket tersebut.

## Flow

1. Pengguna membuka menu **Rencana Anggaran (RKAP)** di grup Planning.
2. Halaman memuat daftar (`rkap_list`): filter tahun, unit, kategori, status, dan kata kunci; urutan kolom di server; kartu ringkasan mengikuti filter kecuali status.
3. Tabel menampilkan kode, nama, unit, akun, kategori, pagu, realisasi, saldo, sistem sumber, waktu sinkron, dan status.
4. Pengguna dapat mengekspor CSV sesuai filter (dibentuk di peramban dari hasil daftar, maksimal 1000 baris), memuat ulang, atau menekan **Sinkronkan**.
5. **Sinkronkan** (`rkap_sync`) menandai ulang waktu sinkron seluruh pos milik tenant, lalu daftar dimuat ulang. Pagu, realisasi, dan saldo tidak diubah dari tombol ini. Tarikan HTTP ke sistem penganggaran akan mengisi fungsi yang sama nanti (upsert pada kunci sumber).
6. Tidak ada simpan, hapus, atau unggah. Baris baru saat ini masuk lewat skrip data contoh.

### Status / state

Status mengikuti sistem sumber, bukan alur persetujuan aplikasi:

`aktif` | `ditutup`

Kategori: `capex` | `opex`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Melihat daftar dan menjalankan Sinkronkan (wajib) |
| `unit-pemohon` | Melihat daftar dan menjalankan Sinkronkan |
| `approver` | Melihat daftar dan menjalankan Sinkronkan |
| `tim-pengadaan` | Melihat daftar dan menjalankan Sinkronkan |
| `executive` | Melihat daftar dan menjalankan Sinkronkan |
| `admin-sistem` | Melihat daftar dan menjalankan Sinkronkan |

Tidak ada form isian. Satu-satunya tulis dari layar adalah waktu sinkron lewat tombol **Sinkronkan**.

## Requirement yang Dicakup

- FSD-2.1 — Alur RKAP: master CAPEX/OPEX per unit, pagu, saldo, tahun; sumber eksternal
- PRD §5.2 — Plan abstraction; sinkronisasi sumber pagu (cermin lokal, konektor menyusul)

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `plan_rkap` | Cermin pos rencana anggaran | `tenant_id`; unik `(tenant_id, plan_rkap_sumber, plan_rkap_sumber_id)` |

Kolom kunci: `plan_rkap_tahun`, `plan_rkap_kode`, `plan_rkap_nama`, `plan_rkap_uraian`, `plan_rkap_unit`, `organisasi_id`, `organisasi_kode`, `organisasi_nama`, `plan_rkap_kategori` (`capex`\|`opex`), `plan_rkap_akun`, `plan_rkap_pagu`, `plan_rkap_realisasi`, `plan_rkap_saldo`, `plan_rkap_status` (`aktif`\|`ditutup`), `plan_rkap_sumber`, `plan_rkap_sumber_id`, `plan_rkap_disinkronkan_pada`, audit `created_by` / `updated_by`.

DDL + registrasi + data contoh: `docs/database/script/321_plan-rkap_module.sql`.

Isi contoh berasal dari skrip. `rkap_sync` hanya menulis `plan_rkap_disinkronkan_pada`, `updated_at`, dan `updated_by`. Upsert angka dari sistem penganggaran menyusul pada kunci sumber yang sama.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | framework | FK audit pada baris yang disisipkan skrip |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `plan` | tidak berbagi baris | Paket RUP tetap di `plan` / `plan_item`. RKAP tidak menulis ke sana. |
| `request` / `paket` | belum | Ikatan pagu ke baris RKAP belum dipasang. |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada. Modul lain yang nanti butuh pos RKAP membaca tabel `plan_rkap` dari handler mereka sendiri.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul; penanda daftar hanya-baca | grup di bagian Aktor | 0 |
| `rkap_list` | `rkap` | `list` | Daftar pos anggaran (filter, urut, paginasi, `summary`) | grup di bagian Aktor | 0 |
| `rkap_sync` | `rkap` | `sync` | Tandai ulang waktu sinkron seluruh pos tenant. Pagu tidak diubah. | grup di bagian Aktor | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Sinkronkan | `fw_log_activity` (`log=1`) | Audit |

## Dependensi Helper `_shared`

- `eprocTenant.ts` — `resolveTenantId`
- `fwModuleHelpers.ts` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`
- `fwUserFacingErrors.ts` — `errValidate`

Helper lokal: `apps/mod/plan-rkap/helpers.ts` (whitelist urutan, tahun, status, kategori).

## Bukan Tanggung Jawab Modul Ini

- Menyusun atau menyetujui paket RUP — `plan` / `plan-edit` / `plan-approval`
- Memanggil API sistem penganggaran (konektor menyusul; tombol Sinkronkan sudah memakai `rkap_sync`)
- Mengurangi saldo saat purchase request atau paket terbentuk
- Mengubah angka pagu, realisasi, atau saldo dari layar ini
