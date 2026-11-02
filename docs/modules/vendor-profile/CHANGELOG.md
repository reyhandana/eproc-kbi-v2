# Changelog: vendor-profile

## 2026-11-02

### Changed

- Saat Proses Verifikasi, tombol **Ubah Data** muncul bila ada dokumen yang diminta revisi. Tombol itu membuka tab berkas yang perlu diperbaiki. Data lain tetap terkunci. Pemberitahuan di hero menjelaskan bahwa berkas itu boleh diperbaiki lalu diajukan kembali.
- Dokumen yang diminta revisi menampilkan lencana **Diminta Revisi** dan catatan petugas, pada NIB maupun tabel akta, izin, pajak, dan keuangan.
- Di bawah judul kartu Legalitas dan Laporan tercantum daftar dokumen yang perlu direvisi. Centang langkah dan tab berubah menjadi tanda peringatan bila bagian itu masih punya berkas yang diminta revisi.

## 2026-10-31

### Fixed

- Ajukan verifikasi tidak lagi ditolak karena akun penyedia tidak memiliki penempatan jabatan.

### Changed

- Nilai yang berubah (misalnya nama) menampilkan teks kecil **Diubah** setelah simpan draf, dan **Dalam Peninjauan** setelah diajukan. Perubahan lewat akun staf ikut ditandai sampai ada persetujuan baru.
- Versi dokumen yang masih draf memakai keterangan yang sama; peninjauan baru dimulai saat pengajuan, bukan saat simpan draf.
- Perbaikan: tanda **Dalam Peninjauan** identitas hilang setelah persetujuan kepatuhan (`audit finalize` aktif), termasuk jejak audit lama yang hanya menyimpan status.
- Persen **kelengkapan data** di ringkasan profil memuat **Pembayaran** dan **Pengalaman** (katalog `vendor_requirement_type.profile_min_count`, skrip `479`); syarat ajuan verifikasi dan ambang kepatuhan tetap tanpa keduanya. Checklist sidebar dan ringkasan menampilkan centang hijau bila rekening atau pengalaman sudah terisi.
- Minimum **pajak** dan **keuangan** (3 bulan berbeda) juga dari `profile_min_count` (skrip `480`), bukan angka tetap di kode. Dua berkas pada bulan yang sama tetap satu slot.
- Langkah PIC tidak tampil untuk penyedia perorangan.
- Keterangan tabel kosong memakai ikon kotak.

## 2026-10-30

### Changed

- **Ubah Data** selalu membuka `vendor-profile-edit` dengan `initial_tab` bagian yang sedang terbuka, termasuk NIB. Dialog `NibEditDialog` dihapus.
- Dari Legalitas → Akta, **Ubah Data** meminta konfirmasi lalu membuka (atau memindahkan) form pada tab Akta. Di dalam form, ubah baris Akta tidak menampilkan konfirmasi lagi.
- Ikon gedung di kartu nama diganti avatar (logo penyedia, atau inisial bila logo belum ada).
- Tombol Ubah per bagian digabung menjadi satu **Ubah Data** di kartu nama. Target mengikuti langkah sidebar dan tab Legalitas/Laporan yang sedang terbuka. Di Ringkasan tombol disembunyikan.
- Status tiap dokumen mengikuti tinjauan versi. Panel riwayat menampilkan siapa memutuskan, kapan, dan catatannya.
- Status NIB menampilkan status dokumen, bukan status penyedia.

## 2026-10-29 — Padding sidebar profil

### Changed
- Kartu navigasi kiri: padding horizontal disesuaikan (0,75rem, antara default kartu dan versi terlalu sempit).

## 2026-10-29 — Tab pill profil

### Changed
- Tab Legalitas/Laporan memakai gaya pill; navigasi langkah kiri tetap gaya sebelumnya.

## 2026-10-29 — Sidebar langkah sticky

### Changed
- Kartu navigasi langkah kiri (`pd-sidebar`) sticky saat scroll; non-sticky di layar sempit.

## 2026-10-29 — Tab Identitas striped

### Changed
- Daftar identitas: jarak baris lebih longgar, baris bergaris (striped) tanpa border kartu, ikon kecil di label tanpa tile.

## 2026-10-29 — Kotak kosong alamat/PIC

### Changed
- Alamat Kantor/Gudang dan daftar PIC kosong memakai slot berbingkai (`pd-empty-slot`) alih-alih teks tanpa kontainer.

## 2026-10-29 — Ubah → tab form (NIB tetap dialog)

### Changed
- Tombol Ubah/Lengkapi membuka `vendor-profile-edit` pada tab yang sesuai.
- **NIB** tetap dialog lokal `NibEditDialog` (AppFormDialog + pratinjau PDF/KBLI), bukan tab form penuh.
- Tombol **Ubah Data** di hero dihapus; ubah per bagian lewat tombol di panel langkah.
- Info status (sedang diverifikasi, draft, koreksi) masuk ke dalam card hero dengan lampu indikator dan font lebih kecil (tanpa kotak).
- Ringkasan KPI di hero dihapus; badge status di samping nama penyedia.

## 2026-10-28 — padding halaman

### Changed

- Satu kontainer gulir `.pl-page`; padding mengikuti `--fw-content-padding` (rule 31). `PenyediaProfil` tidak lagi memakai `.pl-page` bersarang.

## 2026-10-28 — tenant portal penyedia

### Changed
- Profil memakai tenant dari `vendor_user` → `vendor.tenant_id`, bukan meta sesi.

## 2026-10-25 — Dokumen Kelengkapan (kualifikasi)

### Added
- Langkah sidebar no. 3 **Legalitas** dengan tab **NIB**, **Akta**, **Izin lainnya**, **Manajerial** (menggantikan modul `vendor-kualifikasi*`).
- Langkah sidebar no. 4 **Laporan** dengan tab **Pajak** · **Keuangan** (kategori `vendor_dokumen` `pajak`/`keuangan`; skrip `316`).

### Changed
- Ubah/Lengkapi dokumen/laporan membuka `vendor-profile-edit` pada tab terkait. Skrip `315_vendor_profile_dokumen_retire_kualifikasi.sql`.
- Tab **NIB**: panel baca (nomor, terbit, status verifikasi, berkas) + tabel Kegiatan Usaha (KBLI) dari master.
- **Edit NIB** memakai dialog lokal + pratinjau PDF di kanan (`NibEditDialog`; aksi skrip `317`), bukan modul form baru.

## 2026-10-25 — akun belum terhubung

### Fixed
- Bila akun login belum punya data penyedia, layar menampilkan peringatan jelas (bukan halaman kosong / pesan “isian wajib”).

## 2026-10-25 — v0.1

### Added

- Layar profil perusahaan dan ajukan verifikasi. Registrasi `303_insert_vendor-profile_module.sql`.
