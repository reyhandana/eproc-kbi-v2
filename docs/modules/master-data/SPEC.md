# SPEC: master-data

| Field | Nilai |
|-------|-------|
| Status | **Obsolete** — modul monolit dihapus 2026-09-08; diganti 6 modul terpisah (lihat bawah) |
| Plan | `docs/plans/03-master-data.md` (historis) |
| Pengganti | Lihat **Modul pengganti** di bawah |
| Requirement | FSD-4.1, FSD-4.2, FSD-5.2, FSD-5.4.1; PRD §2, §5 (master metode/tahap & mesin evaluasi); Tech Spec §4, §6.0–§6.2, §7, §7.3 |

## Modul pengganti (SSOT aktif)

Monolit `apps/mod/master-data/` dihapus. Tabel domain direname ke prefiks `md_*`. Gunakan SPEC modul berikut:

| `module_id` | SPEC |
|-------------|------|
| `master-data-metode` | [`docs/modules/master-data-metode/SPEC.md`](../master-data-metode/SPEC.md) |
| `master-data-tahap` | [`docs/modules/master-data-tahap/SPEC.md`](../master-data-tahap/SPEC.md) |
| `master-data-pemetaan` | [`docs/modules/master-data-pemetaan/SPEC.md`](../master-data-pemetaan/SPEC.md) |
| `master-data-jenis-pengadaan` | [`docs/modules/master-data-jenis-pengadaan/SPEC.md`](../master-data-jenis-pengadaan/SPEC.md) |
| `master-data-kbli` | [`docs/modules/master-data-kbli/SPEC.md`](../master-data-kbli/SPEC.md) |
| `master-data-profil-evaluasi` | [`docs/modules/master-data-profil-evaluasi/SPEC.md`](../master-data-profil-evaluasi/SPEC.md) |

Desain split: `docs/superpowers/specs/2026-09-07-split-master-data-modules-design.md`.

---

## Tujuan Modul (arsip)

Modul ini adalah SSOT konfigurasi mesin metode & tahap eProcurement: Admin Master Data (dan Admin Sistem) mengelola katalog metode pengadaan, tahap, pemetaan metode–tahap, kriteria per tahap, dokumen per metode, jenis pengadaan, KBLI, katalog formula evaluasi, profil metode evaluasi beserta komponen berbobot, dan tipe ronde e-Bidding.

Tanpa master ini, modul usulan/paket/bidding/evaluasi tidak punya referensi yang dapat dikonfigurasi per tenant. Rumus hitung pemenang **tidak** dijalankan di sini — hanya kerangka data; perhitungan tetap di `evaluasi`.

## Flow

1. Admin membuka modul `master-data` (action `data_list`).
2. Admin mengelola katalog **tahap** global (seed FSD-4.2; boleh menambah kode baru tanpa mengubah orchestrator).
3. Admin mengelola **metode pengadaan** per tenant (kode, nama, urutan, deskripsi) dan **jenis pengadaan** per tenant.
4. Admin memetakan tahap ke metode (`metode_tahap`: urutan, wajib, tampil ke vendor) — **tanpa** hardcode kombinasi metode×tahap di kode/SQL seed. `metode_id` wajib milik tenant (`getTenantRow`); `tahap` katalog global (`getGlobalRow`, tanpa filter tenant) pada insert **dan** update.
5. Admin menetapkan kriteria evaluasi per tahap (pass/fail atau skor di level tahap, terpisah dari komponen pemenang) dan daftar dokumen wajib/opsional per metode.
6. Admin meninjau katalog **formula** (read-only; kode baru butuh implementasi di `evaluasi`) lalu menyusun **profil** `evaluasi_metode` + komponen `evaluasi_metode_komponen`.
7. Validasi simpan komponen: total bobot komponen bertipe `skor` = 100; sumber `harga_otomatis` tidak menerima skor manual (lihat Aturan simpan).
8. Admin menetapkan profil default pada `metode.evaluasi_metode_id` dan/atau `jenis_pengadaan.evaluasi_metode_id` lewat `evaluasi_metode_set_default` **atau** insert/update metode/jenis. Handler memuat profil dengan `getTenantRow` (tolak FK lintas tenant) lalu `assertProfilBolehJadiDefault` / `assertDefaultProfilJikaDiisi` — profil `nonaktif` ditolak (`ERR_VALIDATE_422`). Select UI tidak menawarkan profil `nonaktif`.
9. Admin mengelola hierarki **KBLI** (kode/nama; induk opsional). Katalog **tipe ronde bidding** di-seed (`informasi`, `dokumen`, `harga`, `final`); runtime ronde tetap di `bidding`.

Modul lain **tidak** memanggil handler ini dari Vue; mereka membaca tabel domain lewat Knex di handler mereka sendiri.

### Status / state

Bukan alur dokumen berjenjang. Status yang ada:

**`evaluasi_metode.evaluasi_metode_status`:** `draft` → `aktif` | `nonaktif`

Profil `nonaktif` tidak boleh dipilih sebagai default baru; paket yang sudah merujuk tetap berlaku sampai Tim Pengadaan mengganti (aturan paket di plan 09).

Master lain (metode, tahap, KBLI, …) aktif selama baris ada; penghapusan ditolak handler bila masih dirujuk pemetaan/dokumen/kriteria/default atau tabel transaksi (`usulan`/`paket`/`vendor`) bila sudah ada.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib development) |
| `admin-master-data` | Aktor utama: CRUD master data eProcurement |
| `admin-sistem` | Akses penuh (FSD-4.1 menyebut Admin Sistem mengonfigurasi metode/tahap) |

Grup lain (`tim-pengadaan`, `unit-pemohon`, `vendor`, …) **tidak** mendapat action modul ini. Mereka memakai data lewat handler modul mereka (baca tabel).

## Requirement yang Dicakup

- FSD-4.1 — master metode pengadaan per tenant (label bebas, bukan daftar baku di kode)
- FSD-4.2 — katalog tahap + pemetaan metode–tahap (urutan, wajib, tampil vendor)
- FSD-5.2 — master `bidding_tipe_ronde` (informasi/dokumen/harga/final)
- FSD-5.4.1 — katalog `evaluasi_formula`, profil `evaluasi_metode`, komponen berbobot, default metode/jenis
- PRD §2 goal 1 — method/stage engine sebagai data
- PRD §5 — master metode/tahap/syarat/dokumen/jenis pengadaan/KBLI; profil Weighted Scoring
- Tech Spec §6.1 — kolom kunci tabel master (kepemilikan DDL formula/profil/tipe ronde: **plan ini mengalahkan** baris katalog §6.1 yang menaruhnya di `evaluasi` / `bidding`)
- Tech Spec §7.3 — action profil evaluasi (`evaluasi_formula_list`, insert komponen, set default) didaftarkan di modul **pemilik DDL** ini

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `evaluasi_formula` | Katalog algoritma pemenang (kode stabil) | Global (tanpa `tenant_id`) |
| `bidding_tipe_ronde` | Katalog tipe ronde e-Bidding | Global (tanpa `tenant_id`) |
| `tahap` | Katalog tahap FSD-4.2 | Global (tanpa `tenant_id`) |
| `evaluasi_metode` | Profil konfigurasi (nama, ambang teknis, preferensi TKDN, status, formula) | `tenant_id` |
| `evaluasi_metode_komponen` | Komponen berbobot per profil (`pass_fail`/`skor`, `manual`/`harga_otomatis`) | `tenant_id` |
| `metode` | Metode pengadaan + default profil evaluasi | `tenant_id` |
| `jenis_pengadaan` | Jenis pengadaan + default fallback profil | `tenant_id` |
| `metode_tahap` | Urutan tahap per metode (wajib, tampil vendor) | `tenant_id` |
| `kriteria_evaluasi` | Kriteria pass/fail atau skor **per tahap** (bukan komponen pemenang) | `tenant_id` |
| `dokumen_metode` | Daftar dokumen template/syarat per metode | `tenant_id` |
| `kbli` | Kode KBLI + nama; hierarki opsional (`kbli_induk_id`) | `tenant_id` |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | framework | FK audit `created_by` / `updated_by` / `approved_by` |
| `fw_groups` / `fw_actions` | framework | RBAC (bukan query bisnis) |
| `audit_log` | `_shared` (Plan 01) | Ditulis via `eprocAudit` saat mutasi (Task 2) — bukan milik master-data |

Tidak ada tabel `kualifikasi` / `bentuk_usaha` di modul ini.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca | Feature flag/mesin; **bukan** mengedit master metode |
| `usulan` | baca | `metode`, `jenis_pengadaan`, `kbli` saat form usulan |
| `paket` | baca | `metode_tahap` → salin ke `paket_tahap`; resolusi `evaluasi_metode_id` (metode → jenis → wajib pilih) |
| `bidding` | baca | `bidding_tipe_ronde`; runtime `bidding_ronde` milik bidding |
| `evaluasi` | baca | `evaluasi_formula` / `evaluasi_metode` / `evaluasi_metode_komponen`; **hitung pemenang** di evaluasi |
| `vendor` | baca | `kbli` (profil vendor); kualifikasi/bentuk usaha **bukan** di sini |
| `_shared` | tulis audit | `eprocAudit.writeAudit` / `eprocTenant.resolveTenantId` (Task 2) |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Modul tetangga membaca tabel domain sendiri (Knex). Picklist di UI mereka = action di handler mereka, bukan panggilan ke modul ini. |

## Daftar option/action

Semua action di bawah di-assign ke `developer`, `admin-master-data`, dan `admin-sistem`.

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul / ringkasan master | ketiga grup | 0 |
| `metode_list` | `metode` | `list` | Daftar metode paginasi | ketiga grup | 0 |
| `metode_insert` | `metode` | `insert` | Tambah metode | ketiga grup | 1 |
| `metode_update` | `metode` | `update` | Ubah metode | ketiga grup | 1 |
| `metode_delete` | `metode` | `delete` | Hapus metode | ketiga grup | 1 |
| `tahap_list` | `tahap` | `list` | Daftar tahap katalog | ketiga grup | 0 |
| `tahap_insert` | `tahap` | `insert` | Tambah tahap | ketiga grup | 1 |
| `tahap_update` | `tahap` | `update` | Ubah tahap | ketiga grup | 1 |
| `tahap_delete` | `tahap` | `delete` | Hapus tahap | ketiga grup | 1 |
| `metode_tahap_list` | `metode_tahap` | `list` | Pemetaan tahap per metode | ketiga grup | 0 |
| `metode_tahap_insert` | `metode_tahap` | `insert` | Tambah pemetaan | ketiga grup | 1 |
| `metode_tahap_update` | `metode_tahap` | `update` | Ubah urutan/wajib/tampil | ketiga grup | 1 |
| `metode_tahap_delete` | `metode_tahap` | `delete` | Hapus pemetaan | ketiga grup | 1 |
| `jenis_pengadaan_list` | `jenis_pengadaan` | `list` | Daftar jenis pengadaan | ketiga grup | 0 |
| `jenis_pengadaan_insert` | `jenis_pengadaan` | `insert` | Tambah jenis | ketiga grup | 1 |
| `jenis_pengadaan_update` | `jenis_pengadaan` | `update` | Ubah jenis | ketiga grup | 1 |
| `jenis_pengadaan_delete` | `jenis_pengadaan` | `delete` | Hapus jenis | ketiga grup | 1 |
| `kbli_list` | `kbli` | `list` | Daftar KBLI | ketiga grup | 0 |
| `kbli_insert` | `kbli` | `insert` | Tambah KBLI | ketiga grup | 1 |
| `kbli_update` | `kbli` | `update` | Ubah KBLI | ketiga grup | 1 |
| `kbli_delete` | `kbli` | `delete` | Hapus KBLI | ketiga grup | 1 |
| `kriteria_evaluasi_list` | `kriteria_evaluasi` | `list` | Kriteria per tahap | ketiga grup | 0 |
| `kriteria_evaluasi_insert` | `kriteria_evaluasi` | `insert` | Tambah kriteria | ketiga grup | 1 |
| `kriteria_evaluasi_update` | `kriteria_evaluasi` | `update` | Ubah kriteria | ketiga grup | 1 |
| `kriteria_evaluasi_delete` | `kriteria_evaluasi` | `delete` | Hapus kriteria | ketiga grup | 1 |
| `dokumen_metode_list` | `dokumen_metode` | `list` | Dokumen per metode | ketiga grup | 0 |
| `dokumen_metode_insert` | `dokumen_metode` | `insert` | Tambah dokumen metode | ketiga grup | 1 |
| `dokumen_metode_update` | `dokumen_metode` | `update` | Ubah dokumen metode | ketiga grup | 1 |
| `dokumen_metode_delete` | `dokumen_metode` | `delete` | Hapus dokumen metode | ketiga grup | 1 |
| `evaluasi_formula_list` | `evaluasi_formula` | `list` | Katalog formula (read-only) | ketiga grup | 0 |
| `evaluasi_metode_list` | `evaluasi_metode` | `list` | Daftar profil evaluasi | ketiga grup | 0 |
| `evaluasi_metode_insert` | `evaluasi_metode` | `insert` | Tambah profil | ketiga grup | 1 |
| `evaluasi_metode_update` | `evaluasi_metode` | `update` | Ubah profil | ketiga grup | 1 |
| `evaluasi_metode_delete` | `evaluasi_metode` | `delete` | Hapus profil | ketiga grup | 1 |
| `evaluasi_metode_komponen_list` | `evaluasi_metode_komponen` | `list` | Komponen per profil | ketiga grup | 0 |
| `evaluasi_metode_komponen_insert` | `evaluasi_metode_komponen` | `insert` | Tambah komponen | ketiga grup | 1 |
| `evaluasi_metode_komponen_update` | `evaluasi_metode_komponen` | `update` | Ubah komponen | ketiga grup | 1 |
| `evaluasi_metode_komponen_delete` | `evaluasi_metode_komponen` | `delete` | Hapus komponen | ketiga grup | 1 |
| `evaluasi_metode_set_default` | `evaluasi_metode` | `set_default` | Set default profil pada metode dan/atau jenis pengadaan | ketiga grup | 1 |
| `bidding_tipe_ronde_list` | `bidding_tipe_ronde` | `list` | Katalog tipe ronde (read-only di Task 2) | ketiga grup | 0 |

`evaluasi_formula` tidak punya insert/update/delete: menambah algoritma butuh kode plugin di `evaluasi`.

## Aturan simpan `evaluasi_metode_komponen`

Ditegakkan di **handler** (Task 2; diulang di `evaluasi` plan 12 untuk skor runtime). Bukan rumus bobot di Vue.

1. **Total bobot 100** — jumlah `evaluasi_metode_komponen_bobot` seluruh komponen bertipe `skor` dalam satu `evaluasi_metode_id` harus **tepat 100**. Komponen `pass_fail` tidak masuk jumlah (bobot nullable). Tolak simpan (`ERR_VALIDATE_422`) bila tidak genap 100. Mutasi komponen (insert/update/delete) dijalankan dalam **satu transaksi** dengan kunci baris profil + komponen agar total tidak race.
2. **Rentang bobot 0–100** — `kriteria_bobot` dan `evaluasi_metode_komponen_bobot` divalidasi helper sebelum tulis; pelanggaran CHECK Postgres `23514` diubah ke `ERR_VALIDATE_422` (bukan 500).
3. **`harga_otomatis` bukan skor manual** — jika `evaluasi_metode_komponen_sumber = harga_otomatis` maka `evaluasi_metode_komponen_tipe` wajib `skor`. Input skor evaluator (`evaluasi_skor`) **ditolak** untuk komponen ini (plan 12). Nilai dihitung sistem saat `evaluasi_hasil_hitung`.
4. **Jangan hardcode** angka bobot, nama komponen, atau rasio Teknis:Harga di UI/kode — murni data admin.
5. DDL boleh CHECK longgar (rentang bobot 0–100; `harga_otomatis` ⇒ tipe `skor`). Total lintas-baris **bukan** CHECK tabel (butuh agregat) — validasi di handler.

`evaluasi_formula_butuh_komponen = true` hanya untuk `weighted_scoring` pada seed; formula lain tidak wajib punya komponen. Handler menolak simpan komponen untuk formula yang `butuh_komponen = false` (kecuali admin sengaja menambah — Task 2 boleh longgar selama total 100 tidak dipaksa bila tidak ada komponen skor).

## Seed katalog (skrip 030)

**`evaluasi_formula`** (kode persis):

| kode | butuh_komponen |
|------|----------------|
| `lowest_price` | false |
| `weighted_scoring` | true |
| `hea_tkdn` | false |
| `mpv` | false |
| `fppmkl` | false |
| `ba_pemeriksa` | false |
| `reverse_auction_lowest` | false |

**`bidding_tipe_ronde`:** `informasi`, `dokumen`, `harga`, `final`.

**`tahap`** (FSD-4.2): `prakualifikasi`, `aanwijzing`, `evaluasi_teknis`, `e_bidding`, `beauty_contest`, `koreksi_aritmatik`, `pascakualifikasi`, `klarifikasi_negosiasi`, `reverse_auction`, `mpv`, `fppmkl`, `penetapan_pemenang`, `masa_sanggah`, `assign_pic`, `po_spk`, `agreement`, `bast`, `kick_off`.

Tidak ada seed `metode`, `metode_tahap`, `jenis_pengadaan`, `kbli`, atau profil evaluasi.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Mutasi master (insert/update/delete/set_default) | `fw_log_activity` (`log=1`) | Jejak admin |
| — | `fw-notifikasi` | Tidak ada notifikasi in-app untuk CRUD master |

## Dependensi Helper `_shared`

- `eprocTenant.resolveTenantId` — isi `tenant_id` pada tabel tenant (Task 2)
- `eprocAudit.writeAudit` — jejak mutasi ke `audit_log` (Task 2)
- `fwUserFacingErrors` — `errValidate` / `FW_MSG` untuk gagal validasi bobot
- Helper modul `apps/mod/master-data/helpers.ts` — `assertDefaultProfilJikaDiisi`, `parseOptionalBobot` / `assertBobotRange`, `isPgCheckViolation`

## Bukan Tanggung Jawab Modul Ini

- Tabel **kualifikasi / bentuk usaha** — data hidup di `vendor` / `vendor_detail` (Plan 05 `vendor`)
- Orkestrasi tahap paket (`paket_tahap`, Stage Registry) — `paket`
- Skor vendor, hitung pemenang, snapshot `evaluasi_hasil` — `evaluasi`
- Runtime ronde/lelang (`bidding_ronde`, `lelang`) — `bidding`
- `tenant_config` / feature flag mesin — `config-engine`
- Seed ribuan kode KBLI nasional
- Seed pemetaan `metode_tahap` hardcoded per metode pengadaan
