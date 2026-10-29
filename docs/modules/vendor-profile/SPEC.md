# SPEC: vendor-profile

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Profil penyedia yang login: identitas, **Legalitas** (jenis dari katalog kelengkapan: NIB, Akta, Izin, dan seterusnya), **Laporan** (Pajak · Keuangan), PIC, alamat, pembayaran, pengalaman, dan ajukan verifikasi. Tiap versi dokumen menampilkan status tinjauan dan riwayat keputusan.

## Flow

1. `profil.get` memuat bundel own-data (`penyediaProfil`). Bila akun belum terhubung ke penyedia → `belum_terhubung`.
2. Sidebar langkah: Ringkasan → Identitas → **Legalitas** (tab NIB · Akta · Izin lainnya · Manajerial) → **Laporan** (tab Pajak · Keuangan) → PIC → Alamat → Pembayaran → Pengalaman.
3. Tombol **Ubah** / **Lengkapi** membuka `vendor-profile-edit` pada tab yang sama (Identitas, Akta, Izin, Manajerial, Pajak, Keuangan, PIC, Alamat, Pembayaran, Pengalaman). **NIB** memakai dialog lokal `NibEditDialog` (AppFormDialog + pratinjau PDF/KBLI), pola UX sama dialog form vendor-edit.
4. Ajukan verifikasi memakai `profil.submit`. Tiket bantuan memakai `profil.tiket_create`.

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
| `vendor_update` | `vendor` | `update` | Simpan KBLI (dialog NIB) | `developer`, `vendor` | 1 |
| `vendor_dokumen_insert` / `update` | `vendor_dokumen` | insert, update | NIB di dialog | `developer`, `vendor` | 1 |
| `vendor_file_upload` | `vendor` | `file_upload` | Unggah berkas NIB | `developer`, `vendor` | 1 |
| `vendor_kbli_picklist` | `vendor` | `kbli_picklist` | Cari KBLI | `developer`, `vendor` | 0 |

## Event / Notifikasi

Pengajuan verifikasi mengikuti notifikasi yang sudah ada di `vendorSubmit`.

## Dependensi Helper `_shared`

- `eprocVendorService` (`penyediaProfil`, `vendorSubmit`, `vendorTiketCreate`)

## Bukan Tanggung Jawab Modul Ini

- Menyetujui verifikasi (`vendor-approval`).
- Modul terpisah `vendor-kualifikasi*` — digabung ke langkah Legalitas (skrip `315`).
