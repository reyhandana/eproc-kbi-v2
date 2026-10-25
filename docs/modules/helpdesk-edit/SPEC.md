# SPEC: helpdesk-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | FSD-9.5 |

## Tujuan Modul

Form tab penuh untuk penyedia menulis tiket: kategori, urgensi, tautan pengadaan bila ikut, uraian CKEditor 5, dan lampiran.

## Flow

1. Simpan Draft menyimpan judul minimum dan tetap di form. Kategori boleh kosong.
2. Simpan & Lanjutkan mewajibkan kategori, urgensi, dan uraian, mengubah status menjadi `terbuka`, menutup form, lalu membuka `helpdesk-view`.
3. Isi masih bisa diubah saat `terbuka` dan belum ada balasan pengadaan.
4. Setelah pengadaan membalas, form menolak perubahan. Percakapan lanjut di detail.
5. Pengadaan pada form hanya paket yang penyedia ikuti. Kosong berarti tidak terkait pengadaan.

### Status / state

`draft → terbuka`. Status sesudah itu bukan urusan form ini.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Boleh mengisi bila akun tertaut ke `vendor_user` |
| `vendor` | Mengajukan dan mengubah tiket sendiri |

## Requirement yang Dicakup

- FSD-9.5 — kategori, uraian, tingkat urgensi, lampiran.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `helpdesk_tiket` | Judul, isi, kategori, urgensi, paket, status draf/terbuka |
| `helpdesk_kategori` | Kategori bawaan bila tenant belum punya |
| `helpdesk_lampiran` | Berkas tiket |
| `audit_log` | Jejak draf, ajukan, ubah |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor_user` | vendor | Penyedia login |
| `paket`, `paket_vendor` | paket | Pilihan pengadaan yang diikuti |
| `helpdesk_balasan` | helpdesk | Mengunci ubah setelah balasan pengadaan |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `helpdesk-vendor` | dibuka dari daftar | Tab `helpdesk-edit` |
| `helpdesk-view` | setelah ajukan | `useHelpdeskView` |
| `paket` | baca peserta | `paket_vendor`, bukan panggilan modul paket |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Membuka form | `developer`, `vendor` | 0 |
| `picklist_form` | `picklist` | `form` | Kategori, urgensi, pengadaan | sama | 0 |
| `tiket_get` | `tiket` | `get` | Baca untuk diubah | sama | 0 |
| `tiket_insert` | `tiket` | `insert` | Tiket baru | sama | 1 |
| `tiket_update` | `tiket` | `update` | Ubah tiket | sama | 1 |
| `lampiran_upload` | `lampiran` | `upload` | Unggah berkas | sama | 1 |
| `lampiran_delete` | `lampiran` | `delete` | Hapus berkas tiket | sama | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Simpan | `fw:helpdesk-saved` | Daftar penyedia dan pengadaan |

## Dependensi Helper `_shared`

- `eprocHelpdeskService`, `fwHtmlSanitize`, `helpdeskFileStorage`, `vendorFileStorage`

## Bukan Tanggung Jawab Modul Ini

- Balasan dan perputaran status (`helpdesk-view`).
- Daftar internal (`helpdesk`).
