# SPEC: vendor-blacklist

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/plans/05-vendor.md` (FSD-9.3, layar terpisah dari manajemen penyedia) |
| Requirement | FSD-9.3, BR-13, PRD 5.1 |

## Tujuan Modul

Modul ini mencatat **daftar hitam penyedia**: sanksi **sementara** (punya tanggal berakhir) atau **permanen** (berlaku sampai dicabut), beserta **alasan** dan **bukti**. Sanksi yang masih berlaku membuat penyedia berstatus hitam dan tidak dapat apply paket. **Cabut** mengakhiri sanksi dan mengembalikan penyedia ke Aktif bila tidak ada sanksi lain yang masih berlaku.

Layar ini adalah pintu operasional daftar hitam. Modul `vendor` hanya membuka tab ini dari detail penyedia.

## Flow

1. Tim pengadaan membuka daftar, menyaring jenis/status, atau mencatat sanksi baru.
2. Form: pilih penyedia aktif, jenis sementara atau permanen, tanggal mulai, tanggal berakhir (wajib bila sementara), alasan, dan unggah bukti.
3. Simpan menulis `vendor_blacklist` (`active`) dan, bila periode sudah mencakup hari ini, mengubah `vendor_status` menjadi `blacklisted`. Satu penyedia hanya boleh punya satu sanksi `active`.
4. Setiap daftar/detail menyelaraskan masa: sementara yang tanggal akhirnya sudah lewat menjadi `expired`. Penyedia hitam tanpa sanksi yang masih mencakup hari ini kembali `active`.
5. Cabut (hanya status berlaku) menyimpan alasan pencabutan, status `revoked`, lalu menyelaraskan status penyedia.

### Status / state

`active` (berlaku) → `expired` (masa sementara habis) | `revoked` (dicabut)

Jenis: `sementara` | `permanen`

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Lihat, catat, unggah bukti, cabut, ekspor |
| `admin-master-data` | Lihat dan ekspor |
| `executive` | Lihat dan ekspor |
| `kepatuhan` | Lihat dan ekspor |

## Requirement yang Dicakup

- FSD-9.3 — Blacklist (mode langsung; approval menyusul)
- BR-13 — Blacklist vendor
- PRD 5.1 — Vendor management

## Tabel DB

### Ditulis (milik bersama modul `vendor`)

| Tabel | Fungsi |
|-------|--------|
| `vendor_blacklist` | Periode, jenis, alasan, bukti, status, alasan cabut |
| `vendor` | `vendor_status` menjadi `blacklisted` atau kembali `active` |
| `vendor_riwayat` | Kejadian `blacklist` dan `blacklist_cabut` |
| `audit_log` | Jejak catat dan cabut |
| `fw_notifikasi` | Pemberitahuan ke PIC penyedia |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor` | `vendor` | Nama, kode, status kelayakan |
| `vendor_user` | `vendor` | PIC untuk notifikasi |
| `fw_users` | framework | Nama pencatat |

Kolom tambahan (skrip 335): `vendor_blacklist_jenis`, bukti (`nama`/`path`/`mime`/`ukuran`), `vendor_blacklist_cabut_alasan`, `vendor_blacklist_cabut_at`, `vendor_blacklist_cabut_by`.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor` | baca/tulis tabel yang sama | Tombol di detail membuka tab modul ini (`useVendorBlacklist`). Bukan `module('vendor')` |
| `paket-pekerjaan` | dibaca | Apply menolak bila ada `vendor_blacklist` aktif yang periodenya mencakup hari ini |
| `portal-publik` | dibaca | Daftar hitam publik dari baris `active` yang masih berlaku |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Modul tetangga membaca tabel `vendor_blacklist` sendiri. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar + ringkasan | `developer`, `tim-pengadaan`, `admin-master-data`, `executive`, `kepatuhan` | 0 |
| `blacklist_get` | `blacklist` | `get` | Satu catatan | sama dengan daftar | 0 |
| `blacklist_export` | `blacklist` | `export` | Ekspor sesuai filter | sama dengan daftar | 0 |
| `blacklist_insert` | `blacklist` | `insert` | Catat sanksi | `developer`, `tim-pengadaan` | 1 |
| `blacklist_revoke` | `blacklist` | `revoke` | Cabut sanksi berlaku | `developer`, `tim-pengadaan` | 1 |
| `blacklist_file_upload` | `blacklist` | `file_upload` | Unggah bukti | `developer`, `tim-pengadaan` | 1 |
| `vendor_picklist` | `vendor` | `picklist` | Pilihan penyedia | `developer`, `tim-pengadaan` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Catat daftar hitam | `fw-notifikasi` + `log=1` | PIC penyedia |
| Cabut daftar hitam | `fw-notifikasi` + `log=1` | PIC penyedia |
| UI penyimpanan | `window` `fw:vendor-blacklist-saved` | Modul `vendor` memuat ulang daftar/detail |

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocAudit`, `eprocNotify`, `fwModuleHelpers`, `fwUserFacingErrors`
- `vendorFileStorage` — validasi dan simpan bukti
- `eprocVendorHelpers` — UUID, tanggal, teks wajib

## Bukan Tanggung Jawab Modul Ini

- Registrasi, verifikasi, dan profil penyedia (`vendor`, `vendor-edit`, `vendor-approval`)
- Mode blacklist ber-approval
- Menolak apply paket — tetap di layanan paket yang membaca tabel ini
- Daftar hitam publik — `portal-publik` membaca tabel yang sama
