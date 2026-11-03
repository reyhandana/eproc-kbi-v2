# Changelog: vendor-profile-edit

## 2026-11-03 — pratinjau berkas lewat dialog

### Changed
- Semua aksi lihat berkas (NIB, KTP, baris izin/akta, logo/foto, dialog baris) membuka `AppFilePreview` di dialog (lebar ~58rem, tanpa header modal berwarna; footer Tutup), bukan tab baru.

## 2026-11-03 — berkas NIB & KTP: tampil, hapus sementara, unggah on-demand

### Changed
- Tab NIB dan KTP menampilkan berkas yang sudah ada dengan lihat dan hapus sementara. Zona unggah hanya muncul setelah hapus atau bila belum ada berkas. Batal mengembalikan berkas tanpa menghapus di server. Tombol Pilih berkas diganti klik/seret pada dropzone.

## 2026-11-02 — perbaikan saat proses verifikasi

### Added
- Bila status Proses Verifikasi dan ada dokumen yang diminta revisi, form hanya membuka berkas itu. Tab dan daftar kelengkapan menandai bagian yang perlu revisi. Simpan tidak mengubah status. Ajukan Verifikasi mengirim perbaikan itu kembali untuk ditinjau.

## 2026-11-02 — catatan revisi di dokumen

### Changed
- Status berkas yang dikembalikan petugas berbunyi Diminta Revisi. Catatan petugas tampil di tab NIB, KTP, dan tabel dokumen.

## 2026-11-02 — draf tetap mengaktifkan ajukan

### Changed
- Ajukan Verifikasi tetap aktif bila masih ada berkas draf atau revisi yang belum diajukan, termasuk setelah Batal lalu form dibuka lagi.
- Batal menanyakan konfirmasi bila ada isian atau unggahan sesi yang belum disimpan. Data baru sesi itu dihapus bila pengguna memilih reset.

## 2026-11-02 — izin wajib minimal satu

### Changed
- Izin usaha dihitung sebagai kelengkapan wajib. Satu izin mengisi slot, tetapi setiap penambahan yang belum disetujui menahan verifikasi.

## 2026-11-02 — izin mengaktifkan ajukan

### Changed
- Penambahan atau pengurangan izin yang sudah tersimpan mengaktifkan Ajukan Verifikasi, sama seperti akta dan pengurus.

## 2026-11-02 — tambah izin tanpa konfirmasi versi

### Changed
- Tambah atau ubah izin, NIB, KTP, pajak, keuangan, dan pengurus tidak lagi menampilkan konfirmasi sebelum formulir terbuka. Status tetap berubah hanya lewat Ajukan Verifikasi.

## 2026-11-02 — ajukan hanya bila data penting berubah

### Changed
- Ajukan Verifikasi nonaktif bila nama, NPWP, tipe, PKP, KBLI, NIB, KTP, izin, akta, atau pengurus tidak berubah sejak formulir dibuka.
- Tombol Batal berada satu grup dengan Simpan Draft, Simpan & Lanjutkan, dan Ajukan Verifikasi.

## 2026-11-02 — status hanya lewat ajukan

### Changed
- Simpan Draft dan Simpan & Lanjutkan tidak lagi menurunkan penyedia aktif ke Proses Verifikasi, termasuk saat identitas wajib atau pengurus berubah.
- Status Proses Verifikasi hanya berubah lewat tombol Ajukan Verifikasi.

## 2026-11-01 — konfirmasi ajukan verifikasi

### Changed
- Tombol penyedia kembali **Ajukan Verifikasi** (bukan Simpan). Aktif bila kelengkapan lengkap dan tidak ada isian belum disimpan.
- Sebelum mengirim pengajuan, dialog konfirmasi menampilkan daftar data yang berubah sejak formulir dibuka.

## 2026-11-01 — draf, lanjutkan, dan ajukan

### Changed
- Simpan Draft menyimpan tanpa validasi kelengkapan. Nomor NIB yang terisi tetapi bukan 13 digit tetap ditolak, begitu juga KTP yang bukan 16 digit.
- Simpan & Lanjutkan memvalidasi tab aktif, menyimpan, lalu pindah tab. Pengajuan tidak terkirim.
- Ajukan Verifikasi baru dapat diklik setelah ada perubahan yang sudah disimpan, dan nonaktif lagi bila masih ada isian yang belum disimpan.

## 2026-10-31 — pengajuan hanya dari tombol selesai

### Changed
- Simpan & Lanjutkan tidak mengirim pengajuan. Pengajuan hanya lewat Ajukan Verifikasi, dan tombol itu muncul di tab mana pun begitu kelengkapan lengkap.
- Penyedia yang sudah masuk proses melihat Simpan, bukan Ajukan Verifikasi.

## 2026-10-31 — identitas wajib menurunkan status

### Fixed
- Perubahan nama (dan identitas wajib lain) oleh akun penyedia pada data yang masih aktif mengubah status menjadi Proses Verifikasi.
- Akun penyedia yang juga punya hak simpan staf tetap menurunkan status. Sebelumnya form memakai jalur staf sehingga status tetap aktif.

## 2026-10-31 — foto dan logo

### Changed
- Kartu Foto/Logo tidak lagi menampilkan isian tautan, tombol Unggah, atau tombol Hapus. Zona seret hanya muncul bila gambar masih kosong; gambar yang ada ditampilkan sebagai thumbnail dengan tanda silang untuk menghapus.
- Gambar dipotong persegi (rasio 1:1) lewat cropperjs sebelum diunggah. PNG tetap PNG; jenis lain disimpan sebagai JPEG.

## 2026-10-31 — form perorangan

### Changed
- Tipe perorangan menyembunyikan centang kantor pusat, alamat gudang, dan isian gedung. Kartu alamat menjadi satu domisili.
- Unggahan `vendor_logo_url` berlabel Foto (potret) bila tipe perorangan, dan Logo bila badan usaha.
- Tab KTP menyimpan satu formulir (nomor 16 digit dan berkas), bukan tombol Tambah KTP.
- Tab PIC dan slot kelengkapan PIC hanya untuk badan usaha. Perorangan tidak memilikinya.
- Galat validasi simpan (misalnya email wajib) tampil sebagai toast, bukan banner di atas tab.
- Keterangan tabel kosong memakai ikon kotak.
- Tombol Selesai hanya muncul bila kelengkapan informasi sudah lengkap. Dari akun vendor, selesai langsung mengajukan peninjauan.
- Simpan draf tidak lagi langsung mengirim berkas ke peninjauan. Status **Dalam Peninjauan** baru setelah pengajuan.

## 2026-10-31 — mesin kelengkapan bersama

### Changed
- Panel kelengkapan memakai rumus onboarding yang sama dengan pengajuan dan aktivasi: persen data dan persen terverifikasi.
- Draf hanya menuntut nama. NPWP yang diisi harus 15 digit. Pindah tab tidak ditahan oleh unit yang belum lengkap.
- Pajak dan keuangan badan dihitung per bulan `YYYY-MM` (maksimal 3), bukan per berkas.
- Tab KTP untuk penyedia perorangan.

## 2026-10-31 — kontak wajib

### Changed
- Email dan telepon wajib diisi (validasi form, simpan identitas di API, dan pengajuan verifikasi).

## 2026-10-30 — tanpa cek jabatan

### Fixed
- Akun penyedia tidak lagi ditolak karena belum punya penempatan jabatan. Instansi form memakai data penyedia (`vendor.instansi_id`), bukan `user_jabatan_id`.

## 2026-10-30 — tab dari profil

### Changed
- `initial_tab` diterapkan lagi bila profil mengirim `nav_at` baru, sehingga form yang sudah terbuka pindah ke tab yang diminta (misalnya Akta).
- Tab Akta tidak lagi meminta konfirmasi saat menambah atau mengubah baris. Konfirmasi ada di tombol **Ubah Data** pada profil.

## 2026-10-30 — ganti vendor-edit

### Changed
- Form staf dan penyedia satu modul. Aksi `vendor_*` masuk alur tinjauan. Aksi `staff_*` (grup `tim-pengadaan` dan admin) menyimpan langsung; versi serta riwayat tetap ada.
- **Simpan & Lanjutkan** = wizard: validasi tab aktif, simpan identitas/alamat bila perlu, maju ke tab berikutnya; tab terakhir (**Selesai**) menyimpan, menutup form, dan membuka `vendor-profile`.
- Checklist **Kelengkapan Informasi** mengikuti urutan strip tab (Identitas → NIB → … → Pengalaman).
- Boot form: `vendor_id` dari payload atau `data_list.own_vendor_id` (penyedia buka modul tanpa payload). Staf **Tambah** memakai `vendor_insert` pada simpan pertama bila belum ada id.
- Tab NIB: form isian langsung; unggah berkas lewat **FileUpload** PrimeVue; simpan lewat **Simpan Draft** / **Simpan & Lanjutkan** (tanpa tombol Simpan NIB terpisah). Tabel KBLI di bawahnya.
- Tab **Akta**: jenis katalog **Pengesahan/Penerimaan AHU** (`AKTA_AHU`, skrip `465_…`); kelengkapan tab Akta mengecek per jenis yang **wajib onboarding** di master-kelengkapan (AHU default opsional).
- Tab **Keuangan**: jenis **Laporan Keuangan Audited** dan **Non-Audited** (skrip `466_…`). Persyaratan `REQ_LK` terpenuhi oleh salah satu; `REQ_LK_AUDIT` hanya oleh audited.
- Tab **Pajak** dan **Keuangan** dihitung per laporan (0/3 … 3/3). Lengkap pada minimal 3. Kemutakhiran periode tidak dinilai di sini.
- Tab **Akta** tetap 1 selama pengesahan tidak diwajibkan. Bila pengesahan/AHU wajib onboarding, hitungannya 2: satu akta dan satu pengesahan.
- Pemanggil `vendor-edit` membuka modul ini. Registrasi `vendor-edit` dicabut skrip `464`.
- Kartu logo tanpa isian KOP surat. Logo yang sudah ada bisa dihapus lewat tombol Hapus, lalu disimpan.
- Isian alamat NPWP dihapus dari form dan tampilan profil. Simpan tab Identitas tidak lagi menolak karena alamat kantor belum diisi; alamat tetap di tab Alamat.

## 2026-10-30

### Changed

- Tambah dokumen memilih jenis dari katalog kelengkapan. Jenis yang sudah ada dan tidak berulang diubah lewat data yang ada, sehingga tersimpan sebagai versi baru.
- Penyedia aktif yang mengubah dokumen tetap aktif. Versi baru menunggu tinjauan.

## 2026-10-29 — padding shell form

### Fixed
- Header, badan, dan footer memakai padding horizontal `--fw-content-padding` lewat `eprocTransactionEditShell.css` (selaras `vendor-edit` / rule 31).
- Footer form membungkus tombol bila lebar pane tidak cukup.
- `initial_tab` dari payload dipantau dengan `watch` agar buka ulang dari profil pindah ke tab yang diminta.

## 2026-10-28 — perbaikan import CSS

### Fixed
- `vendor-profile-edit.vue` mengimpor `vendor-profile-edit.css` (bukan `vendor-edit.css` dari modul admin) agar Vite build resolve.
- `components/vendorStatus.js` lokal untuk `RefStatusTag` (salinan modul `vendor-edit`, isolasi modul).

## 2026-10-25 — Dokumen Kelengkapan

### Added
- Tab NIB, Akta, Izin lainnya, Manajerial, Pajak, Keuangan.
- Action RBAC `vendor_dokumen_*`, `vendor_pengurus_*`, `vendor_kbli_picklist` lewat skrip `315`.
- Kategori dokumen `pajak` / `keuangan` (skrip `316`).

### Changed
- Urutan tab: identitas → dokumen → laporan pajak/keuangan → PIC → alamat → pembayaran → pengalaman.

## 2026-10-25 — v0.1

### Added

- Form profil (lima bagian non-dokumen) dan tes aturan kelengkapan. Registrasi `304_insert_vendor-profile-edit_module.sql`.
