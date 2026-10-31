# SPEC: vendor-profile-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Pola `request-view` (rule 28) |
| Requirement | FSD-9.1–9.5 |

## Tujuan Modul

Tab profil satu penyedia yang dibuka dari **Manajemen Vendor** (`vendor`). Daftar tetap di modul `vendor`. Layar ini memuat identitas, legalitas, manajerial, pembayaran, pengalaman, PIC, verifikasi, kinerja, tiket, dan aktivitas.

## Flow

1. Dari daftar `vendor`, klik nama atau ikon mata memanggil `useVendorProfileView` → tab `vendor-profile-view` (multi-instance) dengan `vendor_id`.
2. `vendor_get` memuat bundel profil. Halaman mengikuti pola `request-view`: judul dan aksi di header, kartu identitas, kartu angka, lalu tab **Ringkasan**, **Legalitas**, **Usaha**, dan **Riwayat**. Tab **Legalitas**: NIB satu blok (`dl`) + tabel KBLI (`kbli_rows`); tabel izin dan akta di kiri (50%) dengan **Last update**; pratinjau berkas di kanan (50%) lewat `AppFilePreview`.
3. Tombol **Kembali** menutup tab dan mengaktifkan modul sumber (`from_module_id`, default `vendor`).
4. **Ubah** membuka `vendor-profile-edit`. **Review Kepatuhan** membuka `vendor-compliance-edit` dan disembunyikan bila penyedia sudah aktif. **Daftar hitam** membuka `vendor-blacklist`.
5. Ajukan, hapus draf, verifikasi sederhana, nilai kinerja, dan tiket dijalankan di modul ini. Setelah mutasi, event `fw:vendor-saved` membuat daftar memuat ulang.
6. Akun grup `vendor` tanpa hak daftar yang membuka menu Manajemen Vendor diarahkan ke profil sendiri (`can_back: false`).

### Status / state

Tetap `vendor_status`: `draft` → `pending` → `active` | `rejected`, plus `blacklisted` | `deactivated`. Tombol mengikuti matriks `vendorStatus.js` dan model verifikasi pada bundel `vendor_get`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| Grup yang punya modul `vendor` | Modul ini ikut terbuka |
| Action | Disalin dari action yang sama di modul `vendor` |

## Requirement yang Dicakup

- FSD-9.1–9.5 — lihat profil, verifikasi, blacklist, skor, helpdesk.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor` dan anak verifikasi / skor / tiket / blacklist | Lewat layanan yang sama dengan modul `vendor` |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `vendor` dan anak (dokumen, pengurus, alamat, bank, pengalaman, user, riwayat) | vendor | Tampilan profil |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor` | dibuka dari daftar | `useVendorProfileView`; event `fw:vendor-saved` |
| `vendor-profile-edit` | form ubah | `useVendorEdit` |
| `vendor-compliance-edit` | tinjauan kelengkapan | `useVendorComplianceEdit` |
| `vendor-blacklist` | catat sanksi | `useVendorBlacklist` |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka profil | sama seperti `vendor` | 0 |
| `vendor_get` | `vendor` | `get` | Detail penyedia | sama seperti `vendor` | 0 |
| `vendor_submit` | `vendor` | `submit` | Ajukan verifikasi | sama seperti `vendor` | 1 |
| `vendor_delete` | `vendor` | `delete` | Hapus draf | sama seperti `vendor` | 1 |
| `vendor_verify` | `vendor` | `verify` | Verifikasi sederhana | sama seperti `vendor` | 1 |
| `vendor_compliance_verify` | `vendor` | `compliance_verify` | Hak tombol kepatuhan | sama seperti `vendor` | 1 |
| `vendor_blacklist` | `vendor` | `blacklist` | Hak daftar hitam | sama seperti `vendor` | 1 |
| `vendor_skor_submit` | `vendor_skor` | `submit` | Nilai kinerja | sama seperti `vendor` | 1 |
| `vendor_tiket_create` | `vendor_tiket` | `create` | Buat tiket | sama seperti `vendor` | 1 |
| `vendor_tiket_resolve` | `vendor_tiket` | `resolve` | Selesaikan tiket | sama seperti `vendor` | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Mutasi dari profil | `fw:vendor-saved` | Daftar `vendor` memuat ulang |
| Verifikasi / tiket / skor | `fw-notifikasi` lewat layanan bersama | PIC / tim internal |

## Dependensi Helper `_shared`

- `eprocVendorService` (`vendorGet`, submit, delete, verify, compliance, blacklist, skor, tiket)
- `VendorDokumenRiwayat.vue`, `eprocVendorDokumenUi.js`
- `eprocDetailRules.ts` (inisial avatar)

## Bukan Tanggung Jawab Modul Ini

- Daftar, filter, dan pemberitahuan massal — modul `vendor`
- Form ubah panjang — `vendor-profile-edit`
- Portal profil sendiri (sidebar langkah) — `vendor-profile`
- Antrian onboarding — `vendor-approval`
- Layar daftar hitam — `vendor-blacklist`
