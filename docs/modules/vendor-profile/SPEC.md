# SPEC: vendor-profile

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Profil penyedia yang login: identitas, **Legalitas** (jenis dari katalog kelengkapan: NIB, Akta, Izin, dan seterusnya), **Laporan** (Pajak · Keuangan), PIC, alamat, pembayaran, pengalaman, dan ajukan verifikasi. Nilai identitas yang berubah menampilkan teks kecil **Diubah** (masih draf) atau **Dalam Peninjauan** (sudah diajukan). Dokumen yang dikembalikan petugas menampilkan **Diminta Revisi** beserta catatannya. Di bawah judul kartu Legalitas dan Laporan tercantum daftar berkas yang perlu direvisi. Centang sidebar dan tab bagian itu menjadi tanda peringatan selama masih ada berkas yang diminta revisi. Tiap versi dokumen menampilkan status tinjauan dan riwayat keputusan.

## Flow

1. `profil.get` memuat bundel own-data (`penyediaProfil`). Bila akun belum terhubung ke penyedia → `belum_terhubung`.
2. Sidebar langkah: Ringkasan → Identitas → **Legalitas** (tab NIB · Akta · Izin lainnya · Manajerial) → **Laporan** (tab Pajak · Keuangan) → PIC → Alamat → Pembayaran → Pengalaman.
3. Satu tombol **Ubah Data** membuka `vendor-profile-edit` dengan `initial_tab` sesuai langkah sidebar dan tab dalam yang sedang terbuka, termasuk **NIB** dan **Akta**. Tab Legalitas **Akta** menampilkan konfirmasi saat tombol itu diklik, sebelum form dibuka pada tab Akta. Di dalam form, tambah atau ubah baris Akta tidak meminta konfirmasi lagi. Form yang sudah terbuka dipindah ke tab itu, bukan tab baru. Di Ringkasan tombol itu tidak tampil selama data boleh diubah penuh; pintasan **Lengkapi** tetap ada pada bagian yang belum lengkap. Saat status Proses Verifikasi dan ada dokumen `revision_required`, tombol **Ubah Data** tetap tampil di semua langkah dan membuka tab berkas revisi yang pertama. Data lain tetap tidak diubah.
4. Ajukan verifikasi memakai `profil.submit`. Akun penyedia tidak perlu penempatan jabatan. Tiket bantuan memakai `profil.tiket_create`.

### Status / state

Status penyedia tetap di tabel `vendor` (`draft`, `pending`, `active`, `rejected`). Pengajuan hanya dari status yang diizinkan layanan.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya profil sendiri |

## Requirement yang Dicakup

- Lihat dan lengkapi profil + dokumen kualifikasi; ajukan verifikasi.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor`, `vendor_verifikasi`, `vendor_tiket` | Ajukan verifikasi dan tiket, lewat layanan bersama |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `vendor` dan anak (dokumen, pengurus, alamat, bank, pengalaman, user) | vendor | Tampilan profil + kelengkapan |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-profile-edit` | form | `useVendorProfileEdit`, event `fw:vendor-profile-saved` |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka profil | `developer`, `vendor` | 0 |
| `profil_get` | `profil` | `get` | Muat profil sendiri | `developer`, `vendor` | 0 |
| `profil_submit` | `profil` | `submit` | Ajukan verifikasi | `developer`, `vendor` | 1 |
| `profil_tiket_create` | `profil` | `tiket_create` | Tiket bantuan | `developer`, `vendor` | 1 |
| `vendor_update` | `vendor` | `update` | Simpan data vendor (sisa endpoint; UI memakai `vendor-profile-edit`) | `developer`, `vendor` | 1 |
| `vendor_dokumen_insert` / `update` | `vendor_dokumen` | insert, update | Simpan dokumen (sisa endpoint; UI memakai `vendor-profile-edit`) | `developer`, `vendor` | 1 |
| `vendor_file_upload` | `vendor` | `file_upload` | Unggah berkas (sisa endpoint; UI memakai `vendor-profile-edit`) | `developer`, `vendor` | 1 |
| `vendor_kbli_picklist` | `vendor` | `kbli_picklist` | Cari KBLI (sisa endpoint; UI memakai `vendor-profile-edit`) | `developer`, `vendor` | 0 |

## Event / Notifikasi

Pengajuan verifikasi mengikuti notifikasi yang sudah ada di `vendorSubmit`.

## Dependensi Helper `_shared`

- `eprocVendorService` (`penyediaProfil`, `vendorSubmit`, `vendorTiketCreate`)

## Bukan Tanggung Jawab Modul Ini

- Menyetujui verifikasi (`vendor-approval`).
- Modul terpisah `vendor-kualifikasi*` — digabung ke langkah Legalitas (skrip `315`).
