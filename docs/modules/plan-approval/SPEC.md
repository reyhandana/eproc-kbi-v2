# SPEC: plan-approval

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Approval paket RUP (`plan`) — integrasi `master-alur-sistem` ↔ `eprocApproval` |
| Requirement | Flow pengadaan tahap 2 (approval berjenjang); Tech Spec §4 (approval engine) |

## Tujuan Modul

Approver melihat **paket RUP yang menunggu persetujuannya**, membuka **detail** (paket + timeline persetujuan), lalu **menyetujui, menolak, atau mengembalikan** untuk revisi. Modul ini adalah UI + handler keputusan; pembentukan tugas dan urutan langkah dilakukan engine (`_shared/eprocApproval.ts`) berdasarkan alur master (`master-alur-sistem`, flag `plan`).

## Flow

1. Pemohon mengajukan paket di modul `plan` (`plan_submit`) → engine membuat `approval_instance` (tipe `plan`) + `approval_tugas` per langkah alur; paket `menunggu_approval`.
2. Approver membuka modul → halaman daftar standar UI (rule 25): breadcrumb, judul, 4 kartu ringkasan personal (Menunggu Anda, Total Pagu Menunggu, Disetujui, Ditolak & Revisi), filter Tahun/Unit/Jenis/Status (default **Menunggu Anda**) + cari + Export CSV, tabel (paket + kode, unit, jenis & metode, diajukan oleh, pagu & saldo, status tugas, aksi Tinjau) dengan urut server-side dan paginasi bernomor (`approval_list`).
3. **Tinjau** → detail (`approval_get`) bergaya detail RUP: hero (kode, unit • tahun, status paket, kartu Pagu/Terpakai/Saldo/Utilisasi), Informasi Paket, Jadwal Pengadaan, Dokumen Pendukung (kosong), Riwayat Persetujuan, Aktivitas Terakhir; tombol **Kembalikan / Tolak / Setujui** di hero (hanya bila tugas menunggu dan milik user).
4. Keputusan (`approval_decide`) lewat dialog catatan:
   - **Setujui** — catatan opsional; langkah berikutnya aktif, atau paket `disetujui` bila langkah terakhir.
   - **Kembalikan** — catatan wajib (≥ 3 karakter); paket `dikembalikan` (pemohon dapat mengubah dan mengajukan ulang).
   - **Tolak** — catatan wajib; paket `ditolak` (final, hanya dapat dihapus).
5. Keputusan dan sinkron status paket berjalan dalam **satu transaksi**; `approved_by` paket = approver yang menyetujui langkah terakhir.

### Status / state

Tugas: `menunggu` → `disetujui` \| `ditolak` \| `dikembalikan` (langkah berikutnya `tertunda` → `menunggu`; sisa langkah `dilewati` bila ditolak/dikembalikan). Paket mengikuti instance: lihat modul `plan`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `approver` | Aktor utama: daftar, detail, keputusan |
| `direksi` | Sama seperti `approver` (untuk langkah level Direksi) |
| `admin-sistem` | Akses modul (melihat tugas milik sendiri) |

Keputusan hanya dapat diambil oleh **pemilik tugas** (engine juga memeriksa kepemilikan/delegasi). Delegasi (`approval_delegasi`) di UI belum didukung.

## Tabel DB

### Ditulis (lewat engine `_shared`)

| Tabel | Fungsi |
|-------|--------|
| `approval_tugas` | Status keputusan + catatan (via `decideApproval`) |
| `approval_instance` | Status instance (menunggu → terminal) |
| `plan_item` | Sinkron `plan_item_status` + `approved_by` (milik modul `plan`, ditulis dari handler ini lewat Knex) |
| `audit_log` | Jejak keputusan (`approval_approve` / `approval_reject` / `approval_kembali`) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `plan`, `plan_item` | `plan` | Data paket |
| `md_jenis_pengadaan` / `md_metode` | master | Label jenis/metode |
| `md_alur_level` | `master-alur-sistem` | Nama langkah pada timeline |
| `fw_users` | framework | Nama pemohon/approver |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `plan` | baca/tulis status paket | Knex + `_shared/eprocPlanApproval.ts` (bukan `module('plan')`) |
| `master-alur-sistem` | konfigurasi | Alur flag `plan` menentukan langkah & approver |
| `_shared/eprocApproval` | engine | `decideApproval` |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `approval_list` | `approval` | `list` | Daftar tugas: `status` (`menunggu` default, `disetujui`, `ditolak`, `dikembalikan`, `selesai`, `semua`), `plan_tahun`, `unit`, `jenis_pengadaan_id`, `keyword`, urut `sort_field`+`sort_order` (whitelist), paginasi; `summary`: hitungan per status, `pagu_menunggu`, opsi tahun/unit/jenis | `developer`, `approver`, `direksi`, `admin-sistem` | 0 |
| `approval_get` | `approval` | `get` | Detail paket + timeline + `aktivitas` (audit) untuk satu tugas milik user | sama | 0 |
| `approval_decide` | `approval` | `decide` | `keputusan` (`approve` \| `reject` \| `kembali`) + `catatan` | sama | 1 |

## Event / Notifikasi

Belum ada notifikasi otomatis ke approver berikutnya (tahap lanjut).

## Dependensi Helper `_shared`

`eprocApproval` (`decideApproval`), `eprocPlanApproval` (`syncPlanItemApproval`, `loadPlanApprovalTimeline`, `loadPlanAktivitas`), `eprocDetailRules` (hari relatif, durasi, utilisasi, inisial), `eprocMdHelpers`, `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`. Helper lokal: `plan-approval-helpers.ts`.

## Bukan Tanggung Jawab Modul Ini

- Mengajukan/mengubah paket — modul `plan`
- Mengatur alur & approver — `master-alur-sistem`
- Tautan publik OTP untuk approver eksternal — jalur `apps/api` (`publicApproval`), UI belum ada
- Notifikasi & delegasi di UI
