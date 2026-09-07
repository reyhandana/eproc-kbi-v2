# SPEC: dashboard-procurement

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 15 MVP) |
| Plan | `docs/plans/15-dashboard.md` |
| Requirement | FSD-10.1–10.9; PRD §5 (dashboard & pending approval); Tech Spec §4 |

## Tujuan Modul

Menyediakan **satu modul dashboard pengadaan** terpisah dari dashboard welcome FW (`dashboard`), dengan persona Procurement, Vendor, User/PIC, Executive, plus kotak **Pending Approval** lintas dokumen. Semua agregat dihitung di handler modul ini (Knex read-only ke tabel domain); Vue **tidak** memanggil `module('modul-lain')`.

`module_id` = `dashboard-procurement` (bukan `dashboard`) agar tidak menimpa modul Framework.

## Flow

1. Pengguna membuka modul → `data_list` mengembalikan meta persona yang boleh dilihat menurut RBAC.
2. UI memuat panel sesuai hak: `dash_procurement` / `dash_vendor` / `dash_user` / `dash_executive`.
3. Kotak Pending Approval memuat `dash_pending_approval` (tugas `menunggu` untuk `user_id` login).
4. Klik baris approval membuka deep-link FW `/m/{module_sumber}` (bukan API modul lain).
5. Sumber data: **live** (default); demo hanya jika env mengizinkan (`useFwDashboardSource`).

### Status / state

Read-only; tidak mengubah status dokumen. Status yang ditampilkan mengikuti tabel sumber (`paket_status`, `vendor_status`, `approval_tugas_status`, dll.).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Procurement, User/PIC, Pending Approval |
| `tim-pemeriksa` | Procurement (baca), Pending Approval |
| `admin-sistem` | Procurement, User, Executive, Pending Approval |
| `admin-master-data` | Procurement (baca), Pending Approval |
| `executive` | Executive + Pending Approval |
| `vendor` | Hanya `dash_vendor` (own-data) + `data_list` |

## Requirement yang Dicakup

- FSD-10.1–10.8 — dashboard persona (MVP KPI ringkas)
- FSD-10.9 — Pending Approval lintas dokumen
- PRD — dashboard operasional & eksekutif; vendor lihat status sendiri

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| — | Tidak ada tabel milik; hanya registrasi `fw_*` |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket`, `paket_tahap` | `paket` | KPI status, overdue tahap, nilai HPS berjalan |
| `vendor`, `vendor_user` | `vendor` | Status verifikasi, partisipasi own-data |
| `bidding_ronde_peserta`, `tender_undangan` | `bidding` / `tender` | Partisipasi vendor (opsional bila tabel ada) |
| `kontrak` | `kontrak` | Nilai kontrak / ringkas eksekutif |
| `usulan` | `usulan` | Ringkas usulan (eksekutif/user) |
| `approval_tugas`, `approval_instance` | `_shared` / Plan 01 | Pending Approval |
| `fw_group_has_users` | FW | Deteksi aktor vendor |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket`, `vendor`, `kontrak`, … | baca tabel | Knex di handler ini |
| Modul sumber approval | navigasi UI | Deep-link `/m/{module_id}` |

Tidak boleh: impor handler modul lain; `module('paket')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul + meta persona | semua group di atas | 0 |
| `dash_procurement` | `dash` | `procurement` | KPI pengadaan | developer, tim-pengadaan, tim-pemeriksa, admin-* | 0 |
| `dash_vendor` | `dash` | `vendor` | KPI vendor (own-data bila group vendor) | developer, vendor, tim-pengadaan, admin-sistem | 0 |
| `dash_user` | `dash` | `user` | KPI PIC / jadwal user | developer, tim-pengadaan, admin-sistem | 0 |
| `dash_executive` | `dash` | `executive` | Ringkas eksekutif | developer, executive, admin-sistem | 0 |
| `dash_pending_approval` | `dash` | `pending_approval` | Antrian approval user login | semua group di atas (kec. vendor murni opsional) | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Modul ini tidak mengirim notifikasi |

## Dependensi Helper `_shared`

- `eprocTenant` (`resolveTenantId`)
- `fwModuleHelpers` (paging pending list bila perlu)
- `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Mutasi paket/kontrak/usulan/approval (hanya baca + deep-link)
- Dashboard welcome Framework (`apps/mod/dashboard/`)
- Modul `laporan` (Plan 16)
- Formula evaluasi / stage engine
