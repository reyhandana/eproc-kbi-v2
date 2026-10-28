# SPEC: berita

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | Modul berita dan pengumuman, menggantikan `fw-berita` di menu |

## Tujuan Modul

Daftar berita dan pengumuman untuk pengelola. Pengelola menyusun kategori berjenjang dan membuka form tulis. Pembaca internal dan vendor memakai modul `inbox`, bukan daftar ini.

## Flow

1. Pengelola membuka menu Berita & Pengumuman.
2. Daftar memuat filter jenis, status, dan kata kunci. Kartu ringkasan bisa disembunyikan.
3. Klik judul membuka tab baca (`berita-view`). Tombol tulis membuka tab form (`berita-entry`).
4. Pengelola mengatur kategori (kode akar `01`, anak `01.01`) dari dialog di daftar.
5. Hapus hanya untuk pengelola.

### Status / state

`draf` → `terbit` → `arsip`. Arsip bisa diterbitkan lagi dari halaman baca.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer`, `admin-sistem`, `tim-pengadaan` | Daftar lengkap, hapus, kategori. `isadmin` diperlakukan sama di layanan. |
| Pembaca internal dan `vendor` | Tidak memakai modul ini. Kotak masuk ada di `inbox`. |

## Requirement yang Dicakup

- Daftar berita dan pengumuman dengan kategori berjenjang.
- Sasaran pembaca disaring di server, bukan di halaman.
- Modul framework `fw-berita` dinonaktifkan lewat skrip, kodenya tidak dihapus.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `berita` | Hapus tulisan. |
| `berita_kategori` | Tambah, ubah, hapus kategori. |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `berita`, `berita_audiens` | bersama `berita-entry` / `berita-view` | Daftar dan saringan pembaca. |
| `fw_users` | framework | Nama penulis. |
| `organisasi`, `user_jabatan` | organisasi | Unit pembaca dan nama unit sasaran. |
| `vendor`, `paket`, `paket_vendor` | vendor / paket | Lensa vendor dan label pengadaan. |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `berita-entry` | buka tab | `useBeritaEntry` di shell web |
| `berita-view` | buka tab | `useBeritaView` di shell web |
| `inbox` | dibaca pembaca | Kotak masuk memakai tabel `berita` yang sama. Menu daftar ini dicabut dari grup pembaca. |
| `portal-publik` | dibaca portal | Portal meng-query `berita` sendiri bila sasaran `publik` dan status `terbit` |
| `fw-berita` | digantikan | `active = 0`, `onmenu = 0` |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar + ringkasan status | `developer`, `admin-sistem`, `tim-pengadaan` | 0 |
| `berita_delete` | `berita` | `delete` | Hapus tulisan | pengelola | 1 |
| `kategori_list` | `kategori` | `list` | Pohon kategori | pengelola | 0 |
| `kategori_save` | `kategori` | `save` | Simpan kategori | pengelola | 1 |
| `kategori_delete` | `kategori` | `delete` | Hapus kategori yang tidak terpakai | pengelola | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| `fw:berita-saved` | event window | Daftar ini memuat ulang |

## Dependensi Helper `_shared`

- `eprocBeritaService`, `eprocBeritaHelpers`

## Bukan Tanggung Jawab Modul Ini

- Menulis isi, sampul, dan sasaran (itu `berita-entry`).
- Menerbitkan atau mengarsipkan (itu `berita-view`).
- Menampilkan halaman pengunjung `/front`.
- Kotak masuk pembaca (`inbox`), termasuk jejak sudah dibaca.
