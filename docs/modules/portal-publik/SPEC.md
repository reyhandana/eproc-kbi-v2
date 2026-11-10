# SPEC: portal-publik

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | Mockup `docs/requirement/i-procurement-public-vue3.html` |

## Tujuan Modul

Menyajikan portal informasi pengadaan untuk pengunjung yang belum login, di `https://{domain}/front`. Tampilan mengikuti mockup HTML. Data katalog diambil lewat satu dispatcher publik supaya aplikasi lain dan klien mobile memakai URL yang sama, tanpa menyalin query ke masing-masing halaman.

Pengadaan, pengumuman, daftar hitam, dan angka beranda dibaca dari database lewat method `public` modul ini. Hanya baris yang sudah diumumkan atau sedang berlaku. **Katalog pengadaan publik hanya metode terbuka** (selaras `isMetodeTerbuka` / modul `paket-pekerjaan`): metode baku **Tender**, bukan tender terbatas, pengadaan langsung, atau penunjukan langsung. Kebijakan dan syarat belum punya tabel isi, jadi teksnya tetap di modul.

## Flow

1. Pengunjung membuka `/front` atau salah satu segmen di bawahnya. Router Vue tidak meminta login.
2. Halaman memanggil `GET /api/p/portal-publik/{option}/{action}` sesuai segmen.
3. Route pusat memuat `apps/mod/portal-publik/portal-publik.ts` dan memanggil `public()`. `handle()` tidak pernah dipanggil dari jalur ini.
4. Method `public` hanya menjalankan action yang ada di peta tetap. Nama di URL tidak dipakai sebagai nama fungsi.
5. Respons JSON polos (tidak mengikuti `FW_ENCRYPT`) dengan amplop sukses FW-Integra.

### Status / state

Tidak ada status dokumen. Halaman daftar, kebijakan, syarat, daftar akun, dan masuk adalah tampilan. Registrasi dan masuk pada mockup belum mengirim kredensial ke server.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | `data_list` internal (meta). Halaman `/front` tidak memakai grup ini. |
| pengunjung | Tanpa akun. Hanya action `public` di bawah. |

## Requirement yang Dicakup

- Mockup portal i-Procurement: beranda, daftar pengadaan, pengumuman, kebijakan, daftar hitam, syarat, registrasi, masuk.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `paket_pengumuman.pengumuman_dilihat` | Naik 1 pada `pengadaan/get` (detail dibuka). Daftar dan beranda tidak menambah. |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `tenant_config` | tenant | Menentukan satu tenant portal bila `FW_PUBLIC_REGISTRATION_TENANT_ID` kosong. Lebih dari satu tenant → katalog kosong. |
| `paket`, `paket_pengumuman`, `md_metode`, `md_jenis_pengadaan` | paket | Hanya `pengumuman_status = diterbitkan`, belum ditarik, dan metode terbuka (tender/lelang terbuka). |
| `berita`, `berita_audiens`, `berita_kategori` | berita | Hanya sasaran `publik`, status `terbit`, di dalam jadwal tayang. Bila tabel belum ada, cadangan `fw_berita` (`jenis = pengumuman`, `status = published`). |
| `vendor`, `vendor_blacklist` | vendor | Hitungan vendor `active`. Daftar hitam `active` yang periodenya mencakup hari ini. |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| paket, vendor, berita | baca | Query Knex di handler modul ini. Bukan impor handler modul lain. |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Jalur ini bukan action RBAC. Klien mana pun (Vue, aplikasi lain, mobile) memanggil HTTP yang sama.

Basis: `GET /api/p/portal-publik/{option}/{action}`

Header `Authorization` dan `X-Session-Id` diabaikan. Tidak perlu header rahasia. Tidak perlu `_t` / `_r` (boleh dikirim, tidak dipakai sebagai izin).

Respons sukses:

```json
{ "success": true, "message": "ok", "result": {}, "_req_id": null, "_ts": 0 }
```

Galat: `ERR_MODULE_404`, `ERR_ACTION_404`, `ERR_VALIDATE_422`, atau `ERR_RATE_429` bila terlalu sering. Batas default 60 permintaan per menit per IP (`FW_PUBLIC_PORTAL_RATE_MAX`).

| Action | Query | `result` |
|--------|-------|----------|
| `beranda` / `get` | — | `stats` (`total`, `aktif`, `vendor_terdaftar`, `pengumuman_tayang`), `featured`, `procurements` (3), `announcements` (2) |
| `pengadaan` / `list` | `q`, `status` (`Dibuka` / `Akan Datang` / `Ditutup`), `page`, `limit` (maks. 50, halaman maks. 200) | `items`, `total`, `page`, `limit` (`methods` kosong; tidak ada filter metode di UI) |
| `pengadaan` / `get` | `kode` = nomor pengumuman atau kode paket, maks. 80 karakter | satu paket: `id`, `title`, `number`, `method`, `category`, `status`, `deadline`, `description`. Setiap sukses menambah `pengumuman_dilihat`. |
| `pengumuman` / `list` | `page`, `limit` | `items`, `total`, `page`, `limit`, `categories` |
| `pengumuman` / `get` | `id` slug tulisan (minimal 4 karakter) atau bilangan bulat untuk data lama | satu pengumuman: `id`, `date`, `category`, `title`, `summary`, `body`, `cover` |
| `blacklist` / `list` | `q`, `page`, `limit` | `items` (`name`, `ref` = kode vendor, `reason`, `period`), `total`, `page`, `limit` |
| `kebijakan` / `get` | — | `title`, `intro`, `notice`, `sections[]` — teks modul, bukan tabel |
| `syarat` / `get` | — | bentuk sama dengan kebijakan |

Yang tidak pernah dikirim: nilai perkiraan, NPWP, rekening, id pengguna, id tenant, draf, pengumuman ditarik, berita draf/arsip, dan isi HTML mentah (tag dibuang). Bila tenant tidak tunggal dan env tenant kosong, daftar bisnis kosong; bukan gabungan semua tenant.

`POST` pada path yang sama diterima dan membaca body JSON, tetapi katalog ini hanya memakai GET.

Contoh:

```bash
curl -sS 'https://domain-anda/api/p/portal-publik/pengadaan/list?status=Dibuka'
curl -sS --get 'https://domain-anda/api/p/portal-publik/pengadaan/get' --data-urlencode 'kode=PRC/2026/0108'
```

Modul lain yang ingin membuka action publik mendaftarkan method `public` pada `{module_id}.ts`. Route Fastify tidak ditambah. Method `handle` tetap untuk `/api/m/...` dengan JWT.

## Daftar option/action

### Internal (`POST /api/m/portal-publik/...`, wajib login)

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Meta, `public_path: /front` | `developer` | 0 |

### Publik (`GET /api/p/portal-publik/...`, tanpa login)

| option | action | Dipakai halaman |
|--------|--------|-----------------|
| `beranda` | `get` | `/front` |
| `pengadaan` | `list`, `get` | `/front/pengadaan` |
| `pengumuman` | `list`, `get` | `/front/pengumuman` |
| `blacklist` | `list` | `/front/blacklist` |
| `kebijakan` | `get` | `/front/kebijakan` |
| `syarat` | `get` | `/front/syarat` |

`/front/daftar` tidak memanggil API. Formulir masih validasi di halaman. Registrasi memilih **Badan Usaha** (nama, jenis, NPWP perusahaan) atau **Perorangan** (data pribadi saja). Tombol Masuk membuka halaman login aplikasi di `/login`. Tidak ada formulir masuk di portal.

## Halaman

| URL | Isi |
|-----|-----|
| `/front` | Beranda |
| `/front/pengadaan` | Daftar pengadaan |
| `/front/pengumuman` | Pengumuman |
| `/front/kebijakan` | Kebijakan vendor |
| `/front/blacklist` | Daftar hitam |
| `/front/syarat` | Syarat dan ketentuan |
| `/front/daftar` | Registrasi (belum ke server) |
| `/front/masuk` | Dialihkan ke `/login` |

`USE_PUBLIC_PAGE` di `.env` root (atau `apps/api/.env`): `true` membuat kunjungan ke `/` selalu membuka portal ini, termasuk bila sesi sudah ada. Pengecekan sesi dilakukan di `/login` — sesi ada masuk aplikasi, sesi tidak ada menampilkan formulir. `false` membuat `/` memeriksa sesi: ada sesi masuk aplikasi, belum ada ke `/login`. Restart Vite setelah mengubahnya.

Tampilan: `apps/web/resources/js/pages/FrontPortalPage.vue`. Layout dan CSS mockup dipertahankan di dalam `.front-portal` supaya tidak mengubah aplikasi yang sudah login.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `fwUserFacingErrors.errValidate` untuk data yang tidak ditemukan.
- `fwModuleHelpers.applyKeywordIlike` untuk kata kunci (parameter terikat, bukan SQL yang digabung).

## Bukan Tanggung Jawab Modul Ini

- Login aplikasi (`/login`) dan registrasi vendor (`POST /api/auth/register-vendor`).
- Menulis paket, pengumuman, atau daftar hitam.
- Membuka `handle()` modul lain lewat jalur `/api/p`.
