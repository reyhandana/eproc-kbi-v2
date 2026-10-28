# SPEC: inbox

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | Kotak masuk berita untuk pengguna internal dan vendor |

## Tujuan Modul

Tempat berita dan pengumuman yang sudah terbit masuk untuk pemakai yang sedang login. Isinya tulisan publik maupun tulisan yang ditujukan kepada unit, vendor, kategori vendor, atau peserta pengadaan mereka. Draf dan arsip tidak masuk.

## Flow

1. Pengguna atau vendor membuka menu Kotak Masuk di grup Komunikasi.
2. Daftar memuat tulisan terbit yang masih dalam jadwal tayang dan cocok dengan lensa pembaca dari **`user_id` login** (semua unit aktif + vendor terhubung). Tidak memakai `instansi_id` / `user_jabatan_id` di payload.
3. Saringan memisahkan semua, publik, untuk Anda, serta belum atau sudah dibaca.
4. Membuka judul menandai tulisan sudah dibaca lalu membuka tab `berita-view`.
5. Tombol tandai sudah dibaca menandai seluruh yang belum dibaca pada saringan jenis, kata kunci, dan cakupan yang sedang aktif.

### Status / state

Belum dibaca → sudah dibaca. Jejak disimpan per pemakai. Menghapus tulisan menghapus jejaknya.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer`, `admin-sistem`, `tim-pengadaan` | Kotak masuk pribadi. Daftar pengelola tetap di `berita`. |
| `unit-pemohon`, `approver`, `tim-pemeriksa`, `legal`, `pemeriksa-bast`, `executive`, `vendor`, `admin-master-data` | Kotak masuk. Menu daftar `berita` dicabut dari grup ini. |

## Requirement yang Dicakup

- Berita publik dan berita yang ditujukan kepada pemakai tampil di satu kotak.
- Status baca per pengguna, tanpa mengubah isi tulisan.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `berita_baca` | Jejak sudah dibaca per pengguna. |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `berita`, `berita_audiens`, `berita_kategori` | `berita` | Daftar tulisan yang boleh dibaca. |
| `fw_users` | framework | Nama penulis. |
| `organisasi`, `user_jabatan` | organisasi | Lensa unit dari `user_id` (semua penempatan aktif). |
| `vendor`, `paket`, `paket_vendor` | vendor / paket | Lensa vendor. |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `berita` | baca tabel bersama | Knex di handler ini lewat `eprocBeritaService`. Bukan `module('berita')`. |
| `berita-view` | buka tab | `useBeritaView` di shell web |
| `berita-entry` | sumber tulisan | Menyimpan sasaran. Kotak masuk hanya membaca yang terbit. |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar kotak masuk + ringkasan | semua aktor di atas | 0 |
| `inbox_baca` | `inbox` | `baca` | Tandai satu tulisan sudah dibaca | semua aktor di atas | 0 |
| `inbox_baca_semua` | `inbox` | `baca_semua` | Tandai saringan aktif sudah dibaca | semua aktor di atas | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| `fw:berita-saved` | event window | Daftar ini memuat ulang |

## Dependensi Helper `_shared`

- `eprocBeritaService` (`loadReaderLens`, `applyReaderScope`, `loadAudiensMap`)
- `eprocBeritaHelpers` (`classifyInboxSumber`, saringan cakupan dan baca)

## Bukan Tanggung Jawab Modul Ini

- Menulis, menerbitkan, mengarsipkan, atau menghapus berita.
- Mengelola kategori.
- Halaman pengunjung `/front`.
- Menampilkan draf kepada pengelola (itu modul `berita`).
