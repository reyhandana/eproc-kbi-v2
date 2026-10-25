# SPEC: paket-saya

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Daftar paket yang diikuti atau diundang kepada penyedia yang login. Menu `015;Vendor`, urutan setelah kualifikasi.

## Flow

1. `saya.list` mengembalikan undangan milik vendor sendiri.
2. Judul membuka `paket-saya-view`. Ikuti Tahapan membuka `procurement-process-vendor`.

### Status / state

Status baris diturunkan dari status paket dan penetapan (`mengikuti`, `menang`, `tidak_lolos`, `selesai`, `dibatalkan`).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya paket sendiri |

## Requirement yang Dicakup

- Daftar keikutsertaan penyedia, terpisah dari pengumuman.

## Tabel DB

### Ditulis

Tidak menulis.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `tender_undangan`, `paket`, `paket_apply` | pengadaan | Daftar yang diikuti |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-saya-view` | detail | composable |
| `procurement-process-vendor` | kertas kerja | composable |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses daftar | `developer`, `vendor` | 0 |
| `saya_list` | `saya` | `list` | Daftar paket diikuti | `developer`, `vendor` | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `apps/mod/_shared/eprocPaketPekerjaan` (service, helpers, tahap) dan `eprocVendorHelpers.resolveVendorId`.

## Bukan Tanggung Jawab Modul Ini

- Pengumuman, Apply, dan panel tahap.
