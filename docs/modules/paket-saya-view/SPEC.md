# SPEC: paket-saya-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Detail keikutsertaan satu paket: sumber, persyaratan terkirim, pakta, status. Tanpa stepper tahap. Kertas kerja ada di `procurement-process-vendor`.

## Flow

1. Dibuka dengan `paket_id` (dan identitas undangan bila ada).
2. `saya.get` memuat detail own-data tanpa HPS.
3. Tombol Kertas Kerja membuka `procurement-process-vendor`.

### Status / state

Hanya baca.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya keikutsertaan sendiri |

## Requirement yang Dicakup

- Detail Paket Saya tanpa panel tahap.

## Tabel DB

### Ditulis

Tidak menulis.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `tender_undangan`, `paket_apply`, `paket_apply_dokumen`, `paket` | pengadaan | Isi keikutsertaan |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-saya` | dibuka dari | composable |
| `procurement-process-vendor` | kertas kerja | composable |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka detail | `developer`, `vendor` | 0 |
| `saya_get` | `saya` | `get` | Detail keikutsertaan | `developer`, `vendor` | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `apps/mod/_shared/eprocPaketPekerjaan` (service, helpers, tahap) dan `eprocVendorHelpers.resolveVendorId`.

## Bukan Tanggung Jawab Modul Ini

- Menjalankan aksi tahap.
