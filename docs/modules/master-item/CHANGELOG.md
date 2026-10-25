# Changelog: master-item

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — subkategori bertingkat

### Changed
- Picklist transaksi menyertakan nomor dan jalur leluhur. `item_tipe=kelompok` untuk induk item baru.
- Item baru dari form transaksi bisa diletakkan di bawah kelompok dan mengikuti jenis pengadaannya.

### Added
- Pohon `md_item`: `parent_item_id`, `item_tipe` (`kelompok` / `item`), `item_urut`. Nomor tampilan `1`, `1.1`, `1.1.1` dihitung dari urutan saudara (skrip `327`).
- Contoh katalog bertingkat (skrip `330`): kelompok dan item di bawah jenis pengadaan yang sudah ada. Item lama dari skrip `186`/`189` digantung ke kelompok yang cocok.
- Form tambah selalu memilih jenis pengadaan dulu (data master jenis). Pohon menampilkan jenis itu sebagai level pertama, tanpa menyimpannya sebagai item.
- Layar pohon: tambah kelompok, tambah item, tambah subkategori. Anak mengikuti jenis pengadaan induk; ubah jenis menurunkan ke seluruh cabang.
- Picklist transaksi hanya mengembalikan item, bukan kelompok.

## 2026-10-23 — jenis pengadaan pada item

### Added
- Kolom `md_item.jenis_pengadaan_id` (FK ke `md_jenis_pengadaan`); skrip `270_md_item_jenis_pengadaan.sql` + backfill.
- Kolom daftar + field Select wajib di form; action `picklist_jenis_pengadaan`.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-10-15 — domainTableExists + query ber-schema

### Fixed
- `domainTableExists` (hasTable + information_schema + `to_regclass`) dan `mdKnexTable` di list/CRUD — hindari `total: 0` bila `md_item` ada di schema `eproc` tapi `hasTable` false.

## 2026-10-15 — selaraskan pola master-jenis-kontrak

### Fixed
- `data.list` pakai `knex.schema.hasTable` + `knex(md_item)` seperti modul master lain (bukan `mdPgTableExists` yang bisa false walau tabel ada).
- List kosong tanpa alert merah bila DDL belum dijalankan; mutasi tetap `assertTable`.

## 2026-10-15 — perbaikan list kosong (schema)

### Fixed
- Cek tabel & query `md_item` memakai `DB_PG_SCHEMA` (`mdPgTableExists`, `mdKnexTable`) — tidak lagi gagal saat `search_path` / `.env` API tidak termuat (`npm run dev:all` dari root).
- Bootstrap API: muat `apps/api/.env` dari path tetap (`apps/api/src/index.ts`).
- Fallback schema dari `search_path` koneksi Knex bila `process.env.DB_PG_SCHEMA` kosong; dotenv API `override: true`.

## 2026-10-15 — seed 20 item contoh

### Added
- Skrip `189_seed_md_item_dummy_20.sql` — 20 barang/jasa real (ATK, IT, furniture, jasa, konsumsi).

## 2026-10-15 — rilis awal

### Added
- Tabel `md_item` (skrip `186`) + seed contoh.
- Modul `master-item`: CRUD paginasi (`EprocMasterPage`), action `data_picklist`.
- Service `eprocMdItemService` (list, picklist, validasi get-by-id).
- Picklist `data_item_picklist` di `request-edit` dan `procurement-request-edit` (skrip `188`).
