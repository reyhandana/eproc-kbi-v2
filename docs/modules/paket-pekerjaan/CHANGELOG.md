# Changelog: paket-pekerjaan

## 2026-11-10 — penghitung dilihat detail

### Added
- Membuka detail pengumuman (`pengumuman_get`) menambah `pengumuman_dilihat`. Daftar dan wizard Apply tidak menambah.

## 2026-11-10 — daftar ulang periode pendaftaran

### Changed
- Apply memakai periode pendaftaran, bukan periode tayang pengumuman.
- Tender butuh pengumuman terbit dan KBLI. Metode lain butuh undangan email terkirim; publikasi hanya wajib bila saklar dinyalakan.
- Penyedia yang diundang melihat paket meski pengumuman belum diterbitkan.

### Added
- Daftar pengumuman menampilkan tender terbuka (KBLI) **dan** pengadaan lain yang mengundang penyedia.
- Badge **Undangan** pada baris/detail paket yang sumber keikutsertaannya `undangan`.
- Filter jenis (Semua / Tender / Undangan) dan kartu ringkasan Undangan.

### Changed
- Kolom **Pengumuman** daftar: judul di atas, baris bawah **kode proc** (`paket_kode` · nomor pengumuman); pencarian keyword ikut `paket_kode`.
- Hero detail pengumuman selaras (kode proc di bawah judul, metode tanpa duplikasi judul paket).
- `pengumuman.get` menolak paket yang tidak layak dilihat (bukan tender terbuka cocok KBLI dan bukan undangan).
- `sudah_apply` di daftar hanya bila ada Apply, bukan sekadar baris undangan panitia.
- Apply: pakta integritas via **PDF generate** + unggah **tandatangan basah** (bukan checkbox); skrip DB `484_paket_apply_pakta_dokumen.sql`.

## 2026-10-30

### Changed

- Apply menerima dokumen profil yang masih menunggu tinjauan. Dokumen yang ditolak atau perlu revisi tidak bisa dilampirkan.

## 2026-10-28 — drop `tenant_id` pada `paket*`

### Changed
- Query pengumuman/apply memakai `paket.instansi_id`; insert `paket_apply` / `paket_apply_dokumen` tanpa `tenant_id`. `tender_undangan` dan `vendor` tetap bertenant.

## 2026-10-28 — header daftar

### Changed

- Tombol ringkasan dan muat ulang sejajar judul halaman (`pl-head`), selaras modul list standar.

## 2026-10-28 — tenant portal penyedia

### Changed
- Scope data penyedia memakai `vendor_user` (`resolveVendorActor` / `resolveVendorTenantId`), bukan `user_jabatan_id` atau meta sesi.

## 2026-10-25 — portal penyedia

### Changed
- Layar ini hanya pengumuman. Paket Saya pindah ke `paket-saya`. Apply pindah ke tab `paket-pekerjaan-edit`. Detail pengumuman pindah ke `paket-pekerjaan-view`.
- Service, aturan, dan tahap pindah ke `apps/mod/_shared/eprocPaketPekerjaan` agar modul portal memakai layanan yang sama tanpa impor lintas modul.
- Panel tahap penyedia (Bidding, Masa Sanggah, dan host kertas kerja) hidup di `procurement-process-vendor`.

## 2026-10-23 — kertas kerja penyedia

### Changed
- Tombol **Ikuti Tahapan** (daftar) dan **Kertas Kerja** (detail) membuka tab `procurement-process-vendor` lewat `useProcurementProcessVendor`.
- Nama tahap penyedia `penawaran_harga` ditampilkan sebagai **Bidding** (sebelumnya Pemasukan SPH).

## 2026-10-22

### Changed
- Menu dipindah dari section Procurement ke section sendiri "Vendor" (kode 015, di bawah Inventory) — skrip `254_menu_paket-pekerjaan_section_vendor.sql`. Hak akses tidak berubah.

## 2026-10-12 (2)

### Fixed
- Aksi gerbang `tahap_get` dan `tahap_act` didaftarkan (skrip `169_register_aksi_gerbang_stage_tahap.sql`); dispatcher memeriksa `{option}_{action}` sebelum handler, sehingga panel tahap penyedia ditolak. Hak per tahap (`tahap_{kode}_*`) tetap dicek di handler.

## 2026-10-12

### Added
- Ikuti Tahapan: detail Paket Saya memuat stepper tahapan + panel per tahap. Vendor Stage Registry (`stages/`), aksi `tahap.list|get|act` dengan RBAC `tahap_{kode}_get|act`.
- Tahap interaktif untuk penyedia: Aanwijzing (kehadiran + bukti, tanya jawab), Beauty Contest (kehadiran + bukti), Pemasukan SPH (harga tersegel + dokumen, status pemeriksaan), Masa Sanggah (ajukan + dokumen). Tahap lain lihat-saja (hasil penetapan tanpa nilai, kontrak milik pemenang).
- `_shared/eprocBiddingRules.ts` (aturan harga/jendela ronde, dipakai bersama `bidding`).
- Skrip `166_register_paket_pekerjaan_tahap.sql` (aksi tahap untuk developer + vendor).

## 2026-10-09

### Added
- Modul baru untuk penyedia: tab Pengumuman (paket tender terbuka yang diumumkan, filter KBLI), wizard Apply (persyaratan, pakta integritas), dan Paket Saya.
- Tabel `paket_apply` dan `paket_apply_dokumen`, registrasi modul + RBAC (skrip `165_create_paket_pekerjaan.sql`).
- `_shared/eprocTenderEligibility.ts` (kelayakan metode/KBLI/status paket) dipakai bersama `tender`.

### Changed
- `isMetodeTerbuka` kini juga mengenali metode baku "Tender" (kode/nama persis `tender`) sebagai terbuka; "langsung" selalu tidak terbuka (berdampak ke modul `tender`).

### Fixed
- (kosong)

### Removed
- (kosong)
