# Design: Pisah modul Master Data + rename tabel `md_*`

| Field | Nilai |
|-------|-------|
| Status | **Implemented** — plan: `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Tanggal | 2026-09-07 |
| Acuan UI | Modul `master-*` di SI-PUKA (`d:\www\sipuka`) + `AppTable` |
| Plan terkait | `docs/plans/03-master-data.md` (akan dipecah / diganti setelah implementasi) |
| Modul lama | `master-data` — dinonaktifkan & dihapus dari kode |

## 1. Tujuan

Memecah monolit `master-data` (satu modul ber-tab) menjadi **enam modul FW terisolasi**, menempatkannya di kelompok menu top-level **Master Data** (pola sipuka), menyelaraskan layout list/CRUD dengan master sipuka (termasuk sync `AppTable`), dan **merename tabel domain** ke prefiks `md_` agar kepemilikan data jelas per modul.

Kolom bisnis **tetap pola lama** (`metode_id`, `metode_kode`, `tahap_nama`, …).

## 2. Keputusan yang sudah disepakati

| Topik | Keputusan |
|-------|-----------|
| Cakupan modul | Opsi A — 6 modul sesuai tab UI saat ini |
| Modul lama | Hapus/nonaktifkan `master-data` (bukan hub KPI) |
| Menu | Top-level `fw_modules.menu = 'Master Data'` (seperti sipuka) |
| Pendekatan kode | Shell UI bersama ala `RefMasterPage` + config/handler per modul |
| Tabel | Rename fisik ke `md_*` (bukan hanya kepemilikan dokumen) |
| Kolom | Tetap nama lama |

## 3. Inventaris modul baru

| `module_id` | `fw_modules.module` | Nama menu | Tabel milik (setelah rename) | Child / catatan |
|-------------|---------------------|-----------|------------------------------|-----------------|
| `master-data-metode` | `MasterDataMetode` | Metode | `md_metode`, `md_dokumen_metode` | CRUD dokumen di layar induk |
| `master-data-tahap` | `MasterDataTahap` | Tahap | `md_tahap`, `md_kriteria_evaluasi` | CRUD kriteria di layar induk |
| `master-data-pemetaan` | `MasterDataPemetaan` | Pemetaan | `md_metode_tahap` | Picklist metode/tahap di handler sendiri |
| `master-data-jenis-pengadaan` | `MasterDataJenisPengadaan` | Jenis Pengadaan | `md_jenis_pengadaan` | — |
| `master-data-kbli` | `MasterDataKbli` | KBLI | `md_kbli` | Hierarki induk opsional |
| `master-data-profil-evaluasi` | `MasterDataProfilEvaluasi` | Profil Evaluasi | `md_evaluasi_metode`, `md_evaluasi_metode_komponen`, `md_evaluasi_formula`, `md_bidding_tipe_ronde` | Formula & tipe ronde katalog (formula read-only UI seperti sekarang) |

### Menu & RBAC

- `menu = 'Master Data'`
- `onmenu = 1`, `onview = 'tabpanel'`
- `sort_order` berurutan (mis. 120–125) agar urutan sidebar stabil
- Ikon: Tabler/PrimeIcons per modul (mis. metode `ti ti-sitemap`, tahap `ti ti-list`, …)
- Group assign: `developer` (semua action) + `admin-master-data` + `admin-sistem`
- Modul lama `master-data`: `active = 0`, `onmenu = 0` (skrip migrasi); folder `apps/mod/master-data/` dihapus setelah kode baru siap

### Action (pola)

Setiap modul punya minimal `data_list`. Mutasi memakai option/action yang setara perilaku lama, dipindah ke `module_id` baru, contoh:

- Metode: `metode_list|insert|update|delete`, `dokumen_metode_*`
- Tahap: `tahap_*`, `kriteria_evaluasi_*`
- Pemetaan: `metode_tahap_*` (+ picklist lokal bila perlu)
- Jenis: `jenis_pengadaan_*`
- KBLI: `kbli_*`
- Profil: `evaluasi_metode_*`, `evaluasi_metode_komponen_*`, `evaluasi_formula_list`, `evaluasi_metode_set_default`, `bidding_tipe_ronde_list` (bila sudah ada di monolit)

Nama action boleh disederhanakan ke `data_*` **hanya** jika SPEC per modul menyatakannya secara eksplisit; default implementasi = **port action lama** agar perilaku & audit log tetap dikenali.

## 4. Peta rename tabel

| Nama lama | Nama baru |
|-----------|-----------|
| `metode` | `md_metode` |
| `dokumen_metode` | `md_dokumen_metode` |
| `tahap` | `md_tahap` |
| `kriteria_evaluasi` | `md_kriteria_evaluasi` |
| `metode_tahap` | `md_metode_tahap` |
| `jenis_pengadaan` | `md_jenis_pengadaan` |
| `kbli` | `md_kbli` |
| `evaluasi_metode` | `md_evaluasi_metode` |
| `evaluasi_metode_komponen` | `md_evaluasi_metode_komponen` |
| `evaluasi_formula` | `md_evaluasi_formula` |
| `bidding_tipe_ronde` | `md_bidding_tipe_ronde` |

**Tidak diganti:** nama kolom, nilai PK UUID, isi seed, tipe data.

### Migrasi SQL (skrip baru, nomor ≥ 076)

Urutan disarankan dalam satu atau beberapa file berprefiks nomor:

1. **Rename tabel** idempoten (`ALTER TABLE … RENAME TO` hanya jika nama lama masih ada / nama baru belum ada).
2. **Constraint / index** yang namanya mengandung nama tabel lama — rename opsional (Postgres tidak selalu auto-rename constraint); pastikan FK antar-tabel `md_*` dan FK dari transaksi tetap valid.
3. **Registrasi 6 modul** + `fw_actions` + `fw_group_has_*`.
4. **Nonaktifkan** `master-data`.
5. Update seed/skrip lanjutan yang masih hardcode nama tabel lama (atau dokumentasikan bahwa 030 historis tetap sebagai CREATE nama lama + 076 yang merename di lingkungan yang sudah apply 030).

Lingkungan fresh: boleh (a) ubah 030 agar langsung `CREATE md_*` **atau** (b) biarkan 030 historis + skrip rename — pilih **(b)** agar histori skrip tidak ditulis ulang; fresh install menjalankan 030 lalu skrip rename. Alternatif dokumentasikan di README skrip: “untuk DB baru, jalankan 076 setelah 030”.

**Eksekusi mutasi DB:** manual oleh user / setelah konfirmasi eksplisit (rule SQL proyek).

### Dampak konsumen tabel

Semua Knex/`hasTable` yang merujuk nama lama harus diganti, minimal:

- `apps/mod/master-data/**` → diganti modul baru
- `apps/mod/paket/**`, `apps/mod/usulan/**`, `apps/mod/evaluasi/**`, `apps/mod/bidding/**`, `apps/mod/laporan/**`, `apps/mod/vendor/**` (bila ada)
- `apps/mod/_shared/**` (bila ada helper eproc yang hardcode nama tabel)
- Skrip seed (mis. `075_seed_*.sql`), plan/SPEC yang menyebut nama tabel
- Cek FK di DDL `040`/`042`/`047`/`049` — skrip CREATE historis tidak diubah; runtime mengandalkan rename + referensi kode ke `md_*`

Modul tetangga **tetap membaca tabel domain lewat Knex di handler sendiri** (bukan `module('master-data-…')` dari Vue).

## 5. Arsitektur UI

### AppTable (sipuka → eproc)

Eproc sudah punya `AppTable*` global, tetapi **hash berbeda** dari sipuka. Implementasi:

- Sync/overwrite `AppTable.vue` (+ companion yang diperlukan: `AppTableColumnSlot`, toolbar/footer bila berbeda) dari sipuka.
- Salin composable yang belum ada di eproc, khususnya `useAppTableFillHeight.js` (dan dependensi yang dirujuk AppTable sipuka).
- Pastikan registrasi di `app.js` tetap valid.
- Catatan rule FW: `AppTable` = legacy untuk modul baru generik; **untuk batch master-data ini**, user meminta layout persis sipuka — desain ini mengalahkan preferensi `DataTable` murni `dev-ref-customer` untuk keenam modul tersebut.

### Shell halaman

Pola sipuka `RefMasterPage` + katalog config:

- Buat helper/shell di `apps/mod/_shared/` **hanya jika dipakai ≥2 modul** (kontrak `_shared`), mis. `EprocMasterPage.vue` + util kecil — **tanpa** mengimpor folder fitur antar-modul.
- Atau duplikasi tipis layout di setiap modul bila child CRUD membuat shell generik terlalu kompleks; tetap samakan visual (Card, search, AppTable, dialog).
- Child CRUD (dokumen, kriteria, komponen profil): dialog/panel di modul induk (port dari `CatalogPane` / `ProfilEvaluasiPane` / `PemetaanPane`).

### Isolasi

- Vue: `useApi().module(MODULE_ID, …)` hanya `module_id` folder itu.
- Picklist lintas `md_*`: action di handler modul yang membutuhkan + query Knex ke tabel tetangga.
- Tidak ada impor `apps/mod/{A}` → `apps/mod/{B}`.

## 6. Dokumentasi modul (wajib)

Untuk setiap `module_id` baru:

- `docs/modules/{module_id}/SPEC.md`
- `docs/modules/{module_id}/CHANGELOG.md`

SPEC `docs/modules/master-data/` ditandai **Obsolete / diganti oleh 6 modul** (jangan biarkan seolah masih hidup).

Update ringkas:

- `docs/plans/00-overview.md` / `03-master-data.md` — arah pecah modul + `md_*`
- Skill/domain notes bila menyebut `module_id` `master-data` sebagai contoh tunggal

## 7. Alur data & error

- Tenant: tetap lewat `eprocTenant` / pola `getTenantRow` yang ada; katalog global (`md_tahap`, `md_evaluasi_formula`, `md_bidding_tipe_ronde`) tanpa filter tenant seperti sekarang.
- Validasi bobot komponen skor = 100, profil default, dll. **diport** ke `master-data-profil-evaluasi` (dan FK default di metode/jenis).
- Error user-facing: `errValidate` / `FW_MSG` / `formatUserFacingError` + `AppPageAlert` — tanpa nama tabel mentah di UI.
- Audit: `eprocAudit` dengan nama entitas/tabel baru `md_*` bila field audit menyimpan nama tabel.

## 8. Verifikasi

- `npm run server:build`
- `npm run verify:module-isolation` / `npm run lint:modules`
- Smoke UI: buka keenam menu di sidebar “Master Data”; CRUD satu baris per modul; child dokumen/kriteria; pemetaan; set default profil.
- Setelah SQL rename: pastikan `paket`/`usulan` list & form masih resolve metode/jenis/KBLI.

## 9. Di luar scope

- Mengubah rumus evaluasi / orchestrator tahap di `paket`/`evaluasi` selain ganti nama tabel.
- Modul menu terpisah untuk `dokumen_metode`, `kriteria_evaluasi`, formula, atau tipe ronde.
- Rename kolom ke prefiks `md_`.
- Menulis ulang histori skrip `030` (kecuali diputuskan terpisah nanti untuk fresh-install tunggal).

## 10. Urutan implementasi (ringkas — detail di plan)

1. Sync `AppTable` (+ composable) dari sipuka.
2. Skrip SQL rename `md_*` + registrasi 6 modul + nonaktifkan `master-data`.
3. Tulis SPEC/CHANGELOG 6 modul; tandai obsolete SPEC lama.
4. Scaffold 6 folder `apps/mod/master-data-*` (handler port + Vue shell).
5. Update konsumen Knex di modul lain ke `md_*`.
6. Hapus `apps/mod/master-data/`.
7. Build + verifikasi isolasi + smoke.

---

## Self-review (2026-09-07)

- [x] Tidak ada TBD terbuka untuk keputusan inti (modul, menu, rename, kolom).
- [x] Konsisten: 6 modul ↔ peta tabel ↔ child ownership.
- [x] Scope satu plan implementasi (boleh bertask); tidak memecah produk terpisah.
- [x] Ambiguitas diselesaikan: kolom tetap; `bidding_tipe_ronde` ikut `md_` di bawah profil evaluasi; action default = port nama lama.
