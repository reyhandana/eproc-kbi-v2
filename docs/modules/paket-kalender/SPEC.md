# SPEC: paket-kalender

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-25-paket-kalender.md` |
| Requirement | `docs/superpowers/specs/2026-10-25-paket-kalender-design.md` (desain; bukan FSD/PRD baru) |

## Tujuan Modul

Menampilkan **jadwal rencana vs realisasi** paket pengadaan yang sudah **diumumkan** (`published`) atau **sedang berjalan** (`berjalan`) dalam satu **tahun kalender**, dengan **satu baris per paket** dan **dua jalur batang** (Target = `mulai`/`selesai`, Realisasi = `dibuka`/`ditutup`; tahap `ongoing` memakai hari ini sebagai akhir) pada sumbu minggu (Senin–Minggu). Modul hanya membaca data; tidak mengubah jadwal atau status.

## Flow

1. Pengguna membuka menu **Kalender Pengadaan** (Procurement, setelah Laporan & Rekap).
2. Memilih **tahun** (bawaan tahun berjalan) dan opsional **kata kunci** (judul atau kode paket; Enter menerapkan).
3. Halaman memanggil `data_list` → chart Gantt (`PaketKalenderGantt`) menampilkan baris paket, legenda tahap, garis “hari ini” bila relevan.
4. Klik **judul paket** → tab detail **`procurement-paket-view`** lewat composable `useProcReqView('paket-kalender')` (`paket_id` = `proc_req_id`).

### Status / state

| Lapisan | Nilai | Peran di layar |
|---------|-------|----------------|
| Status **paket** (filter) | `published`, `berjalan` | Hanya paket ini yang dimuat |
| Status **tahap** (`paket_tahap_status`) | `pending`, `ongoing`, `closed`, `skipped` | Hanya **tampilan** batang: solid (termasuk belum mulai) / garis miring (dilewati) — tidak memfilter baris |

**Urutan baris:** tanggal paling awal di antara tahap yang punya `mulai` atau `selesai`; paket **tanpa tanggal** di bawah yang ber tanggal; tie-break **`paket_judul`** (locale `id`). Maks. **200** baris setelah urut; `total` = jumlah sebelum potong.

Read-only; tidak ada workflow persetujuan di modul ini.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Baca kalender (`data_list`) |
| `tim-pengadaan` | Baca kalender |
| `executive` | Baca kalender |
| `admin-sistem` | Baca kalender |

## Requirement yang Dicakup

- Desain **`docs/superpowers/specs/2026-10-25-paket-kalender-design.md`** — sumbu tahun-minggu, irisan batang, warna tahap, legenda, batas 200, grup RBAC, menu `sort_order` 22.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| — | Tidak ada |

### Dibaca (milik modul lain / master)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket` | paket / procurement | Judul, kode, status, tenant, metode |
| `paket_tahap` | paket | Jadwal rencana (`mulai`/`selesai`), realisasi (`dibuka`/`ditutup`), status tahap |
| `md_tahap` | master-data | `tahap_kode`, `tahap_nama` |
| `md_metode` | master-data | `metode_nama` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `procurement-paket-view` | navigasi UI | `useProcReqView` dari shell web — **bukan** `module('procurement-paket-view', …)` dari Vue |
| Domain paket / master | baca | Knex di handler `paket-kalender` |

Tidak boleh: impor file `apps/mod/{modul-lain}/`; panggil `module()` ke modul lain dari `.vue`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar kalender paket (tahun + keyword) | `developer`, `tim-pengadaan`, `executive`, `admin-sistem` | 0 |

Registrasi RBAC: `docs/database/script/310_insert_paket-kalender_module.sql` (eksekusi terpisah setelah konfirmasi user).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `eprocRequestWorkContext` / `resolveActorTenantId` — tenant konfigurasi MD; filter paket lewat `instansi_id`
- `eprocMdHelpers` — tabel master (`md_tahap`, `md_metode`)
- `fwModuleHelpers` — `applyKeywordIlike`, `listResponse`
- `fwUserFacingErrors` — `errValidate`, pesan tahun/tenant
- `eproc-paket/paketStatus.js` — `STATUS_LABEL` di chart

Logika tanggal, minggu, irisan, warna, urutan: **`apps/mod/paket-kalender/helpers.ts`** (dites `helpers.test.ts`).

## UI / pengecualian standar

- **Pengecualian rule 25:** halaman ini adalah **chart Gantt** (CSS lokal, pola mirip `TahapGantt`), **bukan** daftar `DataTable` lazy + paginasi server. Breadcrumb, judul dari `fw_modules`, filter tahun/cari, dan kartu chart tetap selaras spirit modul datar.
- **Galat muat halaman:** `AppPageAlert` dengan **konten di default slot** (teks error), bukan hanya prop terpisah.
- Chart: `PaketKalenderGantt.vue` — props `items`; emit `open` saat judul diklik.

## Bukan Tanggung Jawab Modul Ini

- Mengubah jadwal rencana atau status paket/tahap
- Menampilkan paket dengan status selain `published` / `berjalan`
- Ekspor CSV/PDF, filter metode atau unit organisasi
- Paginasi bernomor (hanya cap “Menampilkan N dari total” bila `total` > 200)
- Mengubah komponen `TahapGantt` di `procurement-paket-view`
- Menambah library Gantt pihak ketiga
