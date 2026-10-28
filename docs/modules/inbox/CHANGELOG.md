# Changelog: inbox

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29

### Changed
- Kotak masuk di-scope `user_id` saja: lensa unit/vendor dari akun login, jejak baca tanpa filter instansi actor.
- Tidak memakai `user_jabatan_id` / picker jabatan; `instansi_id` jejak baca diambil dari baris berita.

## 2026-10-28 — padding kolom judul

### Fixed
- Padding kiri kolom Judul di daftar kotak masuk diperlebar agar titik status dan judul tidak menempel tepi kartu.

## 2026-10-28 — tenant portal penyedia

### Changed
- Akun penyedia memakai tenant dari `vendor_user`, bukan meta sesi.

## 2026-10-28 — hapus aktor keu/kepatuhan

### Removed

- Aktor `keu` dan `kepatuhan` dari daftar kotak masuk (grup dihapus, skrip `421`).

## 2026-10-28

### Fixed

- `loadReaderLens` tidak lagi `WHERE user_jabatan.tenant_id` (kolom sudah di-drop); scope lewat `organisasi.tenant_id`.
- UI mengirim `user_jabatan_id`; vendor tetap meta sesi.

## 2026-10-26

### Added

- Modul kotak masuk untuk pengguna internal dan vendor: berita publik dan berita yang ditujukan kepada mereka.
- Jejak sudah dibaca di tabel `berita_baca` (`337_create_berita_baca.sql`).
- Registrasi menu dan RBAC di `338_insert_inbox_module.sql`. Menu daftar `berita` dicabut dari grup pembaca.

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
