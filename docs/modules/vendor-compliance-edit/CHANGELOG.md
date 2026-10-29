# Changelog: vendor-compliance-edit

## 2026-10-30

### Changed

- Halaman scroll utuh (footer aksi ikut gulir, tidak menempel bawah).
- Kartu **Identitas penyedia** terpisah di atas area dokumen; daftar jenis hanya di kolom kiri.
- Kartu identitas **satu kolom**; field yang berubah ditampilkan `nilai lama → nilai baru` (sumber: audit pembaruan profil vendor).
- Section identitas punya aksi sendiri **Tandai lengkap** (pil Lengkap setelah disimpan; terbuka lagi bila nilai identitas berubah) — **hanya** `review_mode = onboarding`.
- Mode **perbaikan data** (`kelengkapan`): tanpa kartu identitas dan tanpa langkah aktivasi; cukup setuju/revisi/tolak per dokumen.
- Banner peringatan ambang kelengkapan (daftar item kritis belum disetujui) dihapus dari layar tinjauan.
- Pratinjau berkas memakai `AppFilePreview` (paket file-preview): memilih jenis di kiri langsung menampilkan berkas di kanan.

### Added

- Panel tinjauan per versi dokumen dan langkah status penyedia.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
