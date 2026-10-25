# SPEC: berita-entry

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | Form tulis berita dan pengumuman |

## Tujuan Modul

Tab form untuk menulis atau mengubah satu berita. Isi memakai CKEditor 5. Sampul diunggah sebagai gambar. Sasaran pembaca bisa digabung: halaman publik, semua unit atau unit tertentu beserta unit di bawahnya, semua vendor, vendor berkategori tertentu, vendor yang sedang ikut pengadaan aktif, atau vendor pada satu atau beberapa pengadaan.

## Flow

1. Daftar membuka tab ini lewat `useBeritaEntry` (`mode` create atau edit, `berita_id`, `from_module_id`).
2. Pilihan kategori, unit, dan pengadaan dimuat dari `picklist_form`.
3. Simpan draf hanya mewajibkan judul dan tetap di form.
4. Simpan & lanjutkan mewajibkan jenis, kategori, isi, dan minimal satu sasaran, menyimpan status `terbit`, menutup tab, lalu membuka `berita-view`.
5. Sampul baru diunggah setelah tulisan punya id.

### Status / state

Simpan draf → `draf`. Simpan & lanjutkan → `terbit`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer`, `admin-sistem`, `tim-pengadaan` | Semua action form. |

## Requirement yang Dicakup

- Editor kaya CKEditor 5 (lisensi GPL).
- Unggah sampul PNG, JPG, atau WEBP, paling besar 5 MB.
- Sasaran pembaca digabung (OR), paling banyak 40 baris.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `berita` | Tambah dan ubah tulisan, nomor `BRT-{tahun}-{urut}`, slug. |
| `berita_audiens` | Mengganti seluruh sasaran setiap simpan. |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `berita_kategori` | `berita` | Kategori aktif. |
| `organisasi` | organisasi | Pilihan unit. |
| `vendor` | vendor | Nilai kategori vendor yang ada. |
| `paket` | paket | Pengadaan yang bukan draf, ditolak, atau dibatalkan. |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `berita` | dibuka dari daftar | Payload tab, event `fw:berita-saved` |
| `berita-view` | dibuka setelah lanjut | `useBeritaView` |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Meta form siap | pengelola | 0 |
| `berita_get` | `berita` | `get` | Muat tulisan untuk diubah | pengelola | 0 |
| `berita_insert` | `berita` | `insert` | Tulisan baru | pengelola | 1 |
| `berita_update` | `berita` | `update` | Ubah tulisan | pengelola | 1 |
| `berita_sampul_upload` | `berita` | `sampul_upload` | Simpan berkas sampul | pengelola | 1 |
| `picklist_form` | `picklist` | `form` | Kategori, unit, kategori vendor, pengadaan | pengelola | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| `fw:berita-saved` | event window | Daftar `berita`. `detail.open_detail` membuka baca. |

## Dependensi Helper `_shared`

- `eprocBeritaService`, `eprocBeritaHelpers`, `beritaCoverStorage`, `fwHtmlSanitize`

## Bukan Tanggung Jawab Modul Ini

- Daftar dan kategori.
- Arsip dari halaman baca.
- Halaman pengunjung.
