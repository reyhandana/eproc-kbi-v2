# SPEC: request-approval

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | 08b approval PR — inbox Purchase Request (`request`) |
| Requirement | FSD-3.2, FSD-3.3; Tech Spec §4 (approval engine) |

## Tujuan Modul

Approver melihat **Purchase Request yang menunggu persetujuannya**, membuka **detail** (PR + timeline persetujuan), lalu **menyetujui, menolak, atau mengembalikan** untuk revisi. Modul ini adalah UI + handler keputusan; pembentukan tugas dan urutan langkah dilakukan engine (`_shared/eprocApproval.ts`) berdasarkan alur master (`master-alur-sistem`, flag `request`).

`request_submit` di modul `request` yang memulai instance. Inbox ini yang memutuskan tugas milik user, lalu menyinkronkan `request_status` dan saldo pagu.

## Flow

1. Pemohon mengajukan Purchase Request di modul `request` (`request_submit`) → engine membuat `approval_instance` (tipe `request`) + `approval_tugas` per langkah alur (flag `request`, rentang nilai = HPS); `request_status` menjadi `pending`. Bila ikatan pagu mengharuskan, saldo `plan_item` dicadangkan (`request_saldo_reserved`).
2. Approver membuka modul → halaman daftar standar UI (rule 25): breadcrumb, judul, 4 kartu ringkasan personal (Menunggu Anda, Total HPS Menunggu, Disetujui, Ditolak & Revisi), filter Tahun/Unit/Metode/Status (default **Menunggu Anda**) + cari + Export CSV, tabel (judul + nomor, unit, metode, diajukan oleh, HPS, status tugas, aksi Tinjau) dengan urut server-side dan paginasi bernomor (`approval_list`).
3. **Tinjau** → detail (`approval_get`): hero (nomor, unit • tahun, status PR, kartu HPS), Informasi Purchase Request, Ruang Lingkup, Dokumen Pendukung (kosong), Riwayat Persetujuan, Aktivitas Terakhir; tombol **Kembalikan / Tolak / Setujui** di hero (hanya bila tugas `menunggu` dan milik user).
4. Keputusan (`approval_decide`) lewat dialog catatan:
   - **Setujui** — catatan opsional; langkah berikutnya aktif, atau PR `disetujui` bila langkah terakhir (`approved_by` = approver langkah terakhir; flag reserved di-commit tanpa mengembalikan saldo).
   - **Kembalikan** — catatan wajib (≥ 3 karakter); PR `dikembalikan` (pemohon dapat mengubah dan mengajukan ulang); saldo yang tercadang dilepas.
   - **Tolak** — catatan wajib; PR `ditolak` (final); saldo yang tercadang dilepas.
5. `decideApproval` dan `syncRequestApproval` berjalan dalam **satu transaksi** (status dokumen + lepas/commit saldo). `syncRequestApproval` memakai trx pemanggil bila sudah ada; pemanggil lazy (daftar/detail) membuka transaksi sendiri. Bila `actorUserId` kosong, `approved_by` / `updated_by` diambil dari tugas terakhir berstatus `disetujui` | `ditolak` | `dikembalikan`. Jejak audit entitas `request` ditulis setelah transaksi (`approval_approve` / `approval_reject` / `approval_kembali`).

### Status / state

Tugas: `menunggu` → `disetujui` \| `ditolak` \| `dikembalikan` (langkah berikutnya `tertunda` → `menunggu`; sisa langkah `dilewati` bila ditolak/dikembalikan).

Purchase Request: `pending` (dan `dikirim`, bila masih menunggu) → `disetujui` \| `ditolak` \| `dikembalikan`. Status lain tidak diubah oleh sinkron ini.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `approver` | Aktor utama: daftar, detail, keputusan |
| `direksi` | Sama seperti `approver` (untuk langkah level Direksi) |
| `admin-sistem` | Akses modul (melihat tugas milik sendiri) |

Keputusan hanya dapat diambil oleh **pemilik tugas** (engine juga memeriksa kepemilikan/delegasi). Delegasi (`approval_delegasi`) di UI belum didukung.

## Requirement yang Dicakup

- FSD-3.2 — Submit request masuk approval berjenjang; keputusan approver di inbox ini
- FSD-3.3 — Monitoring status tugas (menunggu / disetujui / ditolak / revisi)
- Tech Spec §4 — approval engine (`decideApproval`, instance tipe `request`)

## Tabel DB

### Ditulis (lewat engine `_shared`)

| Tabel | Fungsi |
|-------|--------|
| `approval_tugas` | Status keputusan + catatan (via `decideApproval`) |
| `approval_instance` | Status instance (menunggu → terminal) |
| `request` | Sinkron `request_status`, `approved_by` (bila disetujui), `request_saldo_reserved` (milik modul `request`, ditulis dari handler ini lewat Knex) |
| `plan_item` | Lepas saldo pagu hanya bila ditolak/dikembalikan dan saldo sempat dicadangkan (milik `plan`) |
| `audit_log` | Jejak keputusan (`approval_approve` / `approval_reject` / `approval_kembali`) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `request`, `request_detail`, `request_lingkup` | `request` | Header, deskripsi, ruang lingkup |
| `md_alur_level` | `master-alur-sistem` | Nama langkah pada timeline |
| `fw_users` | framework | Nama pemohon/approver |
| `md_metode` | master | Label metode di daftar/detail |
| `organisasi` | struktur | Nama unit |
| `plan_item` | `plan` | Saldo saat release |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` | baca/tulis status PR | Knex + `_shared/eprocRequestApproval.ts` (bukan `module('request')`). Submit tetap `request_submit` |
| `master-alur-sistem` | konfigurasi | Alur flag `request` menentukan langkah & approver |
| `_shared/eprocApproval` | engine | `decideApproval` |
| `plan` | tulis saldo (tolak/kembali) | `releaseSaldoIfNeeded` ke `plan_item` |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Bootstrap modul (buka tab); return `{ ok: true }` | `developer`, `approver`, `direksi`, `admin-sistem` | 0 |
| `approval_list` | `approval` | `list` | Daftar tugas milik user: `status` (`menunggu` default, `disetujui`, `ditolak`, `dikembalikan`, `selesai`, `semua`), `tahun` / `request_tahun`, `organisasi_id` / `unit`, `metode_id`, `keyword`, urut `sort_field`+`sort_order` (whitelist: judul, unit, metode, diajukan, hps, status), paginasi; `summary`: `status_counts`, `hps_menunggu`, opsi tahun/unit/metode | sama | 0 |
| `approval_get` | `approval` | `get` | Detail PR + timeline + `aktivitas` (audit) untuk satu tugas milik user; `boleh_memutuskan` bila tugas `menunggu` | sama | 0 |
| `approval_decide` | `approval` | `decide` | `keputusan` (`approve` \| `reject` \| `kembali`) + `catatan`; sinkron status + saldo dalam satu transaksi | sama | 1 |

Registrasi: `docs/database/script/134_insert_request-approval_module.sql` (termasuk `data_list`).

## Event / Notifikasi

Belum ada notifikasi otomatis ke approver berikutnya (tahap lanjut). Keputusan menulis `audit_log` (`log=1` pada `approval_decide`).

## Dependensi Helper `_shared`

`eprocApproval` (`decideApproval`), `eprocRequestApproval` (`syncRequestApproval`, `loadRequestApprovalTimeline`, `loadRequestApprovalAktivitas`, `REQUEST_TIPE_DOKUMEN`), `eprocAudit`, `eprocMdHelpers`, `eprocStruktur`, `eprocTenant`, `fwModuleHelpers`, `fwUserFacingErrors`. Helper lokal: `request-approval-helpers.ts`. `loadRequestAktivitas` di `eprocApprovalView` tetap untuk detail pemohon (`request` / `request-view`).

## Bukan Tanggung Jawab Modul Ini

- Form / ubah / ajukan Purchase Request — modul `request` + `request-edit` (`request_submit`)
- Profil PR untuk pemohon — `request-view`
- Mengatur alur & approver — `master-alur-sistem` (flag `request`)
- Notifikasi ke approver berikutnya
- Tautan publik OTP untuk approver eksternal — jalur `apps/api` (`publicApproval`), UI belum ada
- Delegasi di UI
