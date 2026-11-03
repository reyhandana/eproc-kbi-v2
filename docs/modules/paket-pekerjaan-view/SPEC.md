# SPEC: paket-pekerjaan-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Detail satu pengumuman paket untuk penyedia. Dibuka dari daftar `paket-pekerjaan`. `onmenu=0`, `onview=panel`.

## Flow

1. Daftar mengirim `paket_id` lewat `usePaketPekerjaanView`.
2. `pengumuman.get` memuat detail tanpa HPS. Hanya paket yang layak dilihat penyedia: tender terbuka (KBLI) atau undangan panitia.
3. Apply membuka `paket-pekerjaan-edit` (hanya bila Apply diizinkan). Undangan terbatas ditandai badge dan pesan info; tombol Apply disembunyikan.

### Status / state

Tidak mengubah status paket.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Baca pengumuman yang layak dilihat penyedia |

## Requirement yang Dicakup

- Detail pengumuman tender terbuka, plus pengadaan lain yang mengundang penyedia (badge Undangan).

## Tabel DB

### Ditulis

Tidak menulis.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `paket`, `paket_detail`, tahap pengumuman, dokumen publik | pengadaan | Isi pengumuman |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-pekerjaan` | dibuka dari daftar | composable shell |
| `paket-pekerjaan-edit` | Apply | composable shell |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka tab | `developer`, `vendor` | 0 |
| `pengumuman_get` | `pengumuman` | `get` | Detail pengumuman | `developer`, `vendor` | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `apps/mod/_shared/eprocPaketPekerjaan` (service, helpers, tahap) dan `eprocVendorHelpers.resolveVendorId`.

## Bukan Tanggung Jawab Modul Ini

- Apply, Paket Saya, dan aksi tahap.
