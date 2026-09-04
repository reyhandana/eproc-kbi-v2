# SPEC: rbac-eproc

| Field | Nilai |
|-------|-------|
| Status | Draft |
| Plan | `docs/plans/02-rbac-groups.md` |
| Requirement | Tech Spec §7, BRD v0.3 §5 |

> **Bukan `fw_modules` runtime** — folder ini mendokumentasikan matriks RBAC grup bisnis eProcurement. Manajemen user/grup tetap lewat modul FW (`dev-user-groups`, `user-group-management`, `dev-module-user`).

## Tujuan

Mendaftarkan dan mendokumentasikan `fw_groups.group_id` aktor bisnis eProcurement agar setiap registrasi modul domain (`eproc-*`) dapat meng-assign `fw_group_has_modules` dan `fw_group_has_actions` secara konsisten dengan Tech Spec §7.

Grup `developer` bawaan FW **tidak** di-insert ulang; tetap wajib mendapat akses penuh ke setiap modul baru saat registrasi modul (plan berikutnya).

## Flow

1. Skrip `docs/database/script/029_insert_eproc_groups.sql` men-seed 12 grup bisnis ke `fw_groups` (idempoten).
2. Group sample FW existing (`admin`, `grp-staf`, `eo-*`, dll.) **tidak** dihapus atau di-update.
3. Assignment modul/action per grup dibuat **per plan modul** (bukan di skrip 029).
4. Verifikasi manual: setelah user menjalankan skrip, cek daftar grup di modul `dev-user-groups`.

## Matriks Group → Modul (Tech Spec §7)

| `fw_groups.group_id` | Padanan Aktor Bisnis | Modul yang Diakses (utama) |
|---|---|---|
| `developer` | — (wajib di semua modul untuk development) | Semua modul |
| `admin-sistem` | Admin Sistem | `eproc-config-engine`, manajemen user/RBAC bawaan FW |
| `admin-master-data` | Admin Master Data | `eproc-master-data` |
| `unit-pemohon` | Unit Pemohon/Pengusul | `eproc-rencana` (buat), `eproc-prakondisi` (ajukan), `eproc-usulan` (buat/submit) |
| `approver` | Approver Prakondisi/Rencana/Usulan | `eproc-rencana` (approve), `eproc-prakondisi` (approve), `eproc-usulan` (approve) |
| `tim-pengadaan` | Tim Pengadaan / UMU-PTI | `eproc-paket`, `eproc-tender`, `eproc-bidding`, `eproc-evaluasi`, `eproc-penetapan`, `eproc-kontrak` (pola B/C) |
| `keu` / `kepatuhan` | Anggota Tim Kontrol (pluggable, opsional) | `eproc-usulan` (anggota tim), `eproc-evaluasi` (verifikasi/approval bersyarat) |
| `tim-pemeriksa` | Tim Pemeriksa (pluggable, opsional) | `eproc-evaluasi` (approval BA) |
| `legal` | Legal | `eproc-kontrak` (pola A — legal handoff) |
| `pemeriksa-bast` | Pemeriksa BAST | `eproc-kontrak` (approval BAST, pola B) |
| `vendor` | Vendor/Penyedia | `eproc-vendor` (profil sendiri), `eproc-tender` (lihat undangan/aanwijzing), `eproc-bidding` (submit ronde/lelang) — **akses dibatasi ke data miliknya** |
| `executive` | Executive/Manajemen | `eproc-dashboard`, `eproc-laporan` (read-only) |

**Business Rule**: setiap modul baru wajib assign ke `developer` (akses penuh untuk development) + group bisnis relevan sesuai tabel di atas — ini bagian wajib dari skrip SQL registrasi modul (Tech Spec §8).

## Aktor (grup yang di-seed skrip 029)

| `group_id` | Label (`name`) | Peran ringkas |
|------------|----------------|---------------|
| `admin-sistem` | Admin Sistem | Konfigurasi engine + user/RBAC FW |
| `admin-master-data` | Admin Master Data | Master data eProcurement |
| `unit-pemohon` | Unit Pemohon | Pengusul rencana/prakondisi/usulan |
| `approver` | Approver | Approval prakondisi/rencana/usulan |
| `tim-pengadaan` | Tim Pengadaan | Operasional paket hingga kontrak |
| `keu` | Keuangan (pluggable) | Tim kontrol keuangan (opsional) |
| `kepatuhan` | Kepatuhan (pluggable) | Tim kontrol kepatuhan (opsional) |
| `tim-pemeriksa` | Tim Pemeriksa | Approval BA evaluasi (opsional) |
| `legal` | Legal | Handoff kontrak pola A |
| `pemeriksa-bast` | Pemeriksa BAST | Approval BAST pola B |
| `vendor` | Vendor/Penyedia | Portal vendor (own-data scoping) |
| `executive` | Executive | Dashboard & laporan read-only |

## Requirement yang Dicakup

- Tech Spec §7 — pemetaan aktor bisnis ke `fw_groups`
- Tech Spec §8 — aturan assign `developer` + grup bisnis per modul (plan modul)
- BRD v0.3 §5 — daftar aktor lengkap

## Tabel DB

### Ditulis (skrip 029)

| Tabel | Fungsi |
|-------|--------|
| `fw_groups` | Insert 12 baris grup bisnis eProcurement (`ON CONFLICT DO NOTHING`) |

### Dibaca (framework)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| — | — | Skrip hanya INSERT; tidak query tabel lain |

## Hubungan dengan Modul Lain

| Modul / artefak | Arah | Mekanisme |
|-----------------|------|-----------|
| `eproc-*` (belum ada) | assign RBAC | Skrip registrasi modul per plan — `fw_group_has_modules` + `fw_group_has_actions` |
| `dev-user-groups` | UI verifikasi | List grup setelah skrip dijalankan user |
| `_shared` approval | baca grup | `approval_level` dapat merujuk `group_id` untuk assignee |

Tidak ada handler Node atau Vue untuk `rbac-eproc` — hanya dokumentasi + skrip SQL.

## Daftar option/action

Tidak ada — bukan modul runtime. Matriks action per modul disusun di `SPEC.md` masing-masing `eproc-*` (contoh Tech Spec §7.1–§7.3).

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

Tidak ada.

## Bukan Tanggung Jawab Dokumen Ini

- Insert/update group FW sample existing (`admin`, `eo-*`, dll.)
- Assignment `fw_group_has_modules` / `fw_group_has_actions` (plan modul domain)
- Matriks action detail per modul (masuk SPEC modul `eproc-*` masing-masing)
- Tabel `users` domain terpisah — vendor = grup `vendor` di `fw_users` + junction `fw_group_has_users`
