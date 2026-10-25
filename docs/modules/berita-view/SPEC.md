# SPEC: berita-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | Halaman baca satu berita atau pengumuman |

## Tujuan Modul

Menampilkan satu tulisan yang boleh dibaca pemakai yang sedang login: sampul, ringkasan, isi yang sudah dibersihkan, jadwal tayang, dan sasaran. Pengelola dapat menerbitkan, mengarsipkan, atau membuka form ubah.

## Flow

1. Daftar pengelola, kotak masuk, atau form membuka tab ini dengan `berita_id`.
2. Pembaca biasa hanya mendapat tulisan `terbit` yang masih tayang dan cocok dengan unit, vendor, atau sasaran publiknya.
3. Pengelola melihat draf dan arsip juga.
4. Terbitkan mensyaratkan isi dan minimal satu sasaran. Arsip menarik tulisan dari halaman publik.

### Status / state

`draf` dan `arsip` dapat menjadi `terbit`. `terbit` dapat menjadi `arsip`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer`, `admin-sistem`, `tim-pengadaan` | Baca semua, terbitkan, arsip. |
| Pembaca pada SPEC `inbox` | `data_list` dan `berita_get` untuk tulisan yang menyasar mereka. |

## Requirement yang Dicakup

- Halaman baca terpisah dari daftar.
- Tulisan publik yang terbit ikut halaman depan lewat modul portal, bukan lewat tab ini.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `berita` | Mengubah status terbit atau arsip. |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `berita`, `berita_audiens`, `berita_kategori` | bersama modul berita | Isi dan label sasaran. |
| `fw_users`, `organisasi`, `paket`, `vendor`, `paket_vendor`, `user_jabatan` | framework / domain | Nama penulis dan lensa pembaca. |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `berita` | dibuka dari daftar pengelola | `useBeritaView` |
| `inbox` | dibuka dari kotak masuk | `useBeritaView` |
| `berita-entry` | tombol ubah | `useBeritaEntry`, hanya bila pemakai punya modul form |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Meta halaman baca | pengelola dan pembaca | 0 |
| `berita_get` | `berita` | `get` | Satu tulisan | pengelola dan pembaca | 0 |
| `berita_terbitkan` | `berita` | `terbitkan` | Jadikan terbit | pengelola | 1 |
| `berita_arsip` | `berita` | `arsip` | Jadikan arsip | pengelola | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| `fw:berita-saved` | event window | Daftar, setelah ubah status |

## Dependensi Helper `_shared`

- `eprocBeritaService`, `eprocBeritaHelpers`

## Bukan Tanggung Jawab Modul Ini

- Mengubah isi dan sampul.
- Mengelola kategori.
- Merakit JSON halaman `/front`.
