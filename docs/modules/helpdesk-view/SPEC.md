# SPEC: helpdesk-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | FSD-9.5 |

## Tujuan Modul

Halaman satu tiket: percakapan, pratinjau lampiran, dan tindak lanjut. Tim pengadaan membalas serta mengubah status. Penyedia membalas saat gilirannya dan dapat membuka kembali tiket yang selesai atau ditutup.

## Flow

1. Isi awal tiket tampil sebagai pesan pertama.
2. Balasan CKEditor menggeser giliran. Pengadaan yang membalas menaruh status `menunggu_vendor`. Penyedia yang membalas menaruh status `menunggu_pengadaan`.
3. Proses lanjutan pengadaan: tandai diproses, selesai, tutup, atau buka kembali. Catatan singkat ikut masuk percakapan.
4. Selesai dan ditutup dapat dibuka kembali menjadi `terbuka`, lalu percakapan dapat berputar lagi.
5. PDF dan gambar dipratinjau di panel dokumen. Jenis lain dibuka lewat tautan berkas.

### Status / state

`terbuka → diproses`

`terbuka|diproses|menunggu_pengadaan|menunggu_vendor` + balasan pengadaan → `menunggu_vendor`

`menunggu_vendor` + balasan penyedia → `menunggu_pengadaan`

Status berjalan → `selesai` atau `ditutup`

`selesai|ditutup` → `terbuka`

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh sebagai pengadaan |
| `admin-sistem`, `tim-pengadaan`, `admin-master-data` | Balasan dan ubah status |
| `vendor` | Baca tiket sendiri, balas saat giliran, buka kembali |

Aksi yang tidak sesuai giliran ditolak di server meskipun izin modul ada.

## Requirement yang Dicakup

- FSD-9.5 — tindak lanjut internal dan percakapan sampai selesai.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `helpdesk_tiket` | Status dan waktu selesai |
| `helpdesk_balasan` | Isi percakapan dan jejak status |
| `helpdesk_lampiran` | Berkas pada balasan |
| `audit_log` | Aktivitas terakhir |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor` | vendor | Nama penyedia dan batas milik |
| `paket` | paket | Label pengadaan |
| `fw_users` | framework | Nama pengirim |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `helpdesk`, `helpdesk-vendor` | dibuka dari daftar | Tab `helpdesk-view` |
| `helpdesk-edit` | tombol Ubah | Hanya bila isi masih boleh diubah |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Membuka detail | pengadaan + `vendor` + `developer` | 0 |
| `tiket_get` | `tiket` | `get` | Satu tiket | sama | 0 |
| `balasan_insert` | `balasan` | `insert` | Kirim balasan | sama | 1 |
| `status_update` | `status` | `update` | Proses, selesai, tutup, buka kembali | sama; penyedia hanya buka kembali | 1 |
| `lampiran_upload` | `lampiran` | `upload` | Lampiran balasan | sama | 1 |

Grup pengadaan: `developer`, `admin-sistem`, `tim-pengadaan`, `admin-master-data`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Balasan atau status | `fw:helpdesk-saved` | Daftar terkait memuat ulang |
| Jejak | `audit_log` | Panel aktivitas |

## Dependensi Helper `_shared`

- `eprocHelpdeskService`, `eprocHelpdeskHelpers`, `fwHtmlSanitize`, `helpdeskFileStorage`

## Bukan Tanggung Jawab Modul Ini

- Form ajuan (`helpdesk-edit`).
- Rekap laporan helpdesk lama pada `vendor_tiket`.
