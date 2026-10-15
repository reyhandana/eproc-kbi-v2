# Changelog: master-item

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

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
