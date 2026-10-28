# SPEC: request-monitoring

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (pantau PR lintas unit) |
| Requirement | FSD-3.3 — monitoring status Purchase Request |

## Tujuan Modul

**Menu:** section **Requisition** (`009;Requisition`), setelah Approval PR.

**Monitoring PR (`request-monitoring`)** adalah daftar baca-saja untuk tim pengadaan. Modul menampilkan Purchase Request yang **sedang berjalan** dari **seluruh unit pengusul pada `instansi_id` yang sama** dengan penempatan jabatan pengguna (lintas user/unit), supaya pengadaan dapat memantau progres tanpa membuka form unit.

Bukan daftar milik unit (`request`), bukan antrian persetujuan (`request-approval`), dan bukan antrian pembentukan paket (`request-inbox`).

## Flow

1. Pengguna membuka modul → `monitor_list` (paginasi, filter, urut server).
2. Hanya PR berstatus `dikirim`, `pending`, atau `disetujui`.
3. Filter: tahun, **unit / organisasi pengusul**, status (di antara ketiga status berjalan), kata kunci.
4. Kartu ringkasan mengikuti filter kecuali filter status.
5. Klik judul atau ikon mata membuka profil baca di `request-view`. Tombol kembali di profil itu mengembalikan ke modul ini.
6. Tidak ada tambah, ubah, ajukan, atau hapus.

### Status yang tampil

| Kode | Arti di layar |
|------|----------------|
| `dikirim` | Sudah dikirim, belum masuk antrean persetujuan |
| `pending` | Proses persetujuan |
| `disetujui` | Disetujui, masih dipantau pengadaan |

Di luar daftar: `draft` dan `dikembalikan` (masih di unit), `ditolak` (selesai ditolak).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Baca daftar + buka profil |
| `executive` | Baca |
| `admin-sistem` | Baca |

`unit-pemohon` tidak mendapat modul ini: query mencakup seluruh unit pada instansi actor (bukan scope jabatan/unit pribadi).

## Requirement yang Dicakup

- FSD-3.3 — monitoring status Purchase Request untuk pengadaan

## Tabel DB

### Ditulis

Tidak ada. Daftar tidak menyinkronkan status persetujuan (tidak menulis).

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `request` | `request` | Nomor, judul, status, nilai, tanggal |
| `organisasi` | struktur | Nama unit pengusul + filter; scope daftar lewat `organisasi.instansi_id` |
| `md_jenis_pengadaan`, `md_metode` | master | Label kategori dan metode |
| `fw_users` | framework | Nama pemohon |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` / `request-view` | baca; buka profil | Knex di handler ini; UI `useRequestView` |
| `request-approval` | tetangga menu | Tidak saling panggil API |
| `request-inbox` | tetangga (Pre Procurement) | Inbox hanya PR `disetujui` yang siap dibentuk paket |
| `dashboard-permintaan` | tetangga (Dashboard) | Chart KPI; modul ini daftar operasional di Requisition |

Tidak boleh: impor handler modul lain; `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | seluruh aktor di atas | 0 |
| `monitor_list` | `monitor` | `list` | Daftar PR berjalan + ringkasan | seluruh aktor di atas | 0 |

Pengurutan dibatasi ke `nomor`, `judul`, `unit`, `jenis`, `tanggal`, `hps`, `status`.

## Event / Notifikasi

Tidak ada. Semua action `log=0`.

## Dependensi Helper `_shared`

`eprocTenant`, `eprocStruktur`, `eprocMdHelpers` (`MD_TABLE`), `fwModuleHelpers`, `fwUserFacingErrors`

Aturan status berjalan, filter, dan urutan ada di `helpers.ts` modul ini (satu pemilik).

## Bukan Tanggung Jawab Modul Ini

- CRUD atau ajukan PR (`request`, `request-edit`)
- Keputusan persetujuan (`request-approval`)
- Tandai siap / buat paket (`request-inbox`, `procurement-request-edit`)
- Chart dashboard (`dashboard-permintaan`)
