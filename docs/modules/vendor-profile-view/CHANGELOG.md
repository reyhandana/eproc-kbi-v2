# Changelog: vendor-profile-view

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-31

### Changed

- Keterangan tabel kosong memakai ikon kotak.
- Tombol **Review Kepatuhan** disembunyikan bila penyedia sudah berstatus aktif. Tombol muncul lagi saat penyedia menunggu tinjauan.
- Kolom status berkas pada NIB, izin, dan akta diganti **Last update** (tanggal panjang dan jam).
- Tab **Legalitas** dibagi dua kolom: tabel NIB, izin, dan akta (50%) dan pratinjau berkas (50%). Ikon mata memilih berkas untuk pratinjau.
- Tabel legalitas dirapikan: informasi terkait digabung per kolom (nomor + penerbit, terbit + diperbarui, jenis + nomor).
- **NIB & KBLI:** NIB ditampilkan sebagai satu blok data (nomor, penerbit, tanggal, aksi pratinjau/riwayat); KBLI dirinci tabel kode + bidang usaha dari `kbli_rows`.
- Panel pratinjau legalitas tanpa subjudul nama jenis dokumen di bawah **Pratinjau** (mis. Akta Perubahan).

## 2026-10-30

### Added

- Tombol **Review Kepatuhan** di header profil untuk akun yang berhak meninjau, termasuk perbaikan data penyedia yang sudah aktif.
- Action baca dan aksi status yang dipakai hero profil; hak disalin dari modul `vendor`.
