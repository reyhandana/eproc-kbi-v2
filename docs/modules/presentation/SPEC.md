# SPEC: presentation

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — (halaman penjelasan, bukan transaksi) |
| Requirement | Gambaran sistem untuk pengguna internal: alur, modul, aktor |

## Tujuan Modul

Modul ini menjelaskan cara kerja e-Procurement dalam satu halaman: siklus dokumen dari rencana sampai serah terima, diagram alur per bidang, katalog seluruh modul, daftar aktor, dan modul yang menjadi wilayah tiap aktor.

Isinya statis, disusun dari modul yang ada di `apps/mod/`. Bukan laporan operasional dan bukan pengatur izin.

## Flow

1. Pengguna membuka menu Penjelasan → Penjelasan Sistem.
2. Handler `data_list` memeriksa izin baca, lalu halaman menampilkan bagian HTML.
3. Diagram digambar dengan Vue Flow. Kotak dapat digeser; zoom lewat kontrol diagram, bukan roda mouse, agar halaman tetap bisa digulir.
4. Katalog modul dapat disaring menurut kelompok atau kata kunci.
5. Memilih kartu aktor membuka bagian modul milik aktor itu.

### Status / state

Tidak ada status dokumen. Halaman hanya baca.

## Aktor

Semua grup bisnis boleh membaca. Pengembang wajib.

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Baca |
| `admin-sistem` | Baca |
| `admin-master-data` | Baca |
| `unit-pemohon` | Baca |
| `approver` | Baca |
| `tim-pengadaan` | Baca |
| `keu` | Baca |
| `kepatuhan` | Baca |
| `tim-pemeriksa` | Baca |
| `legal` | Baca |
| `pemeriksa-bast` | Baca |
| `vendor` | Baca |
| `executive` | Baca |
| `contract-owner` | Baca |
| `pengawas-teknis` | Baca |
| `penilai-vendor` | Baca |

## Requirement yang Dicakup

- Tech Spec §4 dan §7 — peta modul dan aktor, disajikan sebagai penjelasan
- Stage architecture — tahap pemilihan digambar sebagai bagian alur paket

## Tabel DB

### Ditulis (milik modul ini)

Tidak ada tabel domain.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_modules`, `fw_actions`, `fw_group_has_*` | framework | Hanya lewat registrasi RBAC. Handler tidak membaca baris bisnis. |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| Seluruh modul domain | disebut di katalog | Teks dan diagram di `content.ts`. Tidak ada panggilan API atau impor kode modul lain. |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

Matriks "modul per aktor" menjelaskan peran yang dirancang. Izin sungguhan tetap `fw_group_has_modules` / `fw_group_has_actions`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Membuka halaman penjelasan | semua grup di bagian Aktor | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

Tidak ada. Pustaka diagram: `@vue-flow/core`, `@vue-flow/background`, `@vue-flow/controls` di `apps/web`.

## Bukan Tanggung Jawab Modul Ini

- Mengubah data rencana, permintaan, paket, kontrak, atau penyedia.
- Menjadi sumber izin RBAC.
- Menggantikan SPEC tiap modul.
