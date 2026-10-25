# SPEC: helpdesk

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | FSD-9.5, PRD Helpdesk Vendor |

## Tujuan Modul

Daftar tiket helpdesk untuk tim pengadaan, di menu Komunikasi. Dari sini petugas membuka detail, membalas, dan mengubah status. Penyedia tidak memakai modul ini untuk mengajukan tiket.

## Flow

1. Petugas membuka daftar, menyaring kategori, status, urgensi, atau kata kunci.
2. Kartu ringkasan menghitung antrean pengadaan, giliran penyedia, dan yang sudah selesai. Angka mengikuti saringan selain status.
3. Klik judul membuka `helpdesk-view`.
4. Draf penyedia tidak tampil di daftar ini.

### Status / state

`terbuka → diproses → menunggu_vendor ⇄ menunggu_pengadaan → selesai → ditutup`, dan `selesai|ditutup → terbuka`.

Giliran berpindah lewat balasan: balasan pengadaan mengembalikan tiket ke penyedia, balasan penyedia mengembalikannya ke pengadaan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh |
| `admin-sistem` | Daftar dan tindak lanjut |
| `tim-pengadaan` | Daftar dan tindak lanjut |
| `admin-master-data` | Daftar dan tindak lanjut |

## Requirement yang Dicakup

- FSD-9.5 — Helpdesk Vendor: tindak lanjut internal dan rekap daftar.

## Tabel DB

### Ditulis (milik modul ini)

Tidak ada. Mutasi terjadi di `helpdesk-view`.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `helpdesk_tiket`, `helpdesk_balasan`, `helpdesk_kategori` | helpdesk | Daftar dan ringkasan |
| `vendor` | vendor | Nama penyedia |
| `paket` | paket | Tautan pengadaan |
| `fw_users` | framework | Nama pembuat |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `helpdesk-view` | buka tab | `useHelpdeskView` |
| `helpdesk-vendor` | baca tabel yang sama | Masing-masing handler, bukan panggilan silang |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar tiket | `developer`, `admin-sistem`, `tim-pengadaan`, `admin-master-data` | 0 |
| `tiket_export` | `tiket` | `export` | Ekspor CSV sesuai saringan | sama | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Tiket berubah | `window` `fw:helpdesk-saved` | Daftar ini memuat ulang |
| Jejak | `audit_log` | Ditulis dari view/edit |

Kanal `fw-notifikasi` belum dipakai.

## Dependensi Helper `_shared`

- `eprocHelpdeskService`, `eprocHelpdeskHelpers`

## Bukan Tanggung Jawab Modul Ini

- Pengajuan tiket penyedia (`helpdesk-vendor` + `helpdesk-edit`).
- Percakapan dan ubah status (`helpdesk-view`).
- Dialog tiket lama di Data Penyedia (`vendor_tiket`).
