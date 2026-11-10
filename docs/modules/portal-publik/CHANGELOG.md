# Changelog: portal-publik

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-11-10

### Added

- `pengadaan/get` menambah penghitung tayang (`paket_pengumuman.pengumuman_dilihat`) sekali tiap detail dibuka. Daftar tidak dihitung.

## 2026-10-29

### Changed

- Halaman `/front`: kontak topbar dan footer — email `info@integraindonesia.co.id`, telp `0274-5304851`, alamat Cokro Square Yogyakarta (Integra Indonesia).
- Footer: teks disclaimer «UI prototype — data ilustratif» dihapus.

## 2026-10-28

### Changed

- Katalog pengadaan publik (`pengadaan/list`, beranda) hanya menampilkan **metode terbuka** (Tender), selaras `isMetodeTerbuka` — tender terbatas, pengadaan langsung, dan penunjukan langsung tidak dipublikasikan di `/front`.
- Halaman Daftar Pengadaan: filter **Metode** dihapus; teks bantuan menyebut tender terbuka yang sudah diumumkan.

## 2026-10-25

### Added

- Halaman pengunjung `/front` dari mockup `docs/requirement/i-procurement-public-vue3.html`.
- Dispatcher publik `GET|POST /api/p/{module_id}/{option}/{action}` yang memanggil method `public` modul.
- Katalog baca: beranda, pengadaan, pengumuman, daftar hitam, kebijakan, dan syarat.
- Registrasi `docs/database/script/329_insert_portal-publik_module.sql` (`onmenu=0`, action `data_list` untuk grup `developer`).

### Changed

- Katalog `/front` membaca database: pengadaan yang sudah diumumkan, berita tayang, daftar hitam berlaku, dan hitungan vendor aktif. Draf dan kolom internal tidak ikut.
- Pengumuman halaman depan memakai tabel `berita` yang sasarannya publik dan statusnya terbit. `id` publik adalah slug. Tabel framework lama hanya dipakai bila tabel baru belum ada.
- Formulir `/front/daftar` memilih tipe Badan Usaha atau Perorangan. Isian perusahaan hanya untuk Badan Usaha.
- Tombol Masuk di portal membuka halaman login aplikasi (`/login`). `/front/masuk` ikut dialihkan ke sana.
- `USE_PUBLIC_PAGE=true` membuat URL `/` selalu membuka portal publik. Sesi diperiksa di `/login`. `false` tetap: ada sesi masuk aplikasi, belum ada ke `/login`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
