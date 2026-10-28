# Design: beranda persona (`home-*`)

**Tanggal:** 2026-10-28  
**Status:** Disetujui untuk plan  
**Acuan visual & arsitektur:** `apps/mod/vendor-dashboard/` dan `apps/mod/dashboard/` (beranda PIC)  
**Bukan acuan:** `dashboard-eksekutif`, `dashboard-permintaan`, `dashboard-procurement`, `dashboard-vendor` (analitik)

## Ringkasan keputusan

| Topik | Keputusan |
|-------|-----------|
| Penamaan | `home-{persona}` kebab-case, **tanpa** prefiks `eproc-` |
| Yang sudah ada | `dashboard` = beranda `tim-pengadaan`; `vendor-dashboard` = beranda `vendor`. **Tidak di-rename.** |
| Modul baru | Tujuh: lihat tabel di bawah |
| Pendekatan | Satu `module_id` per persona (bukan satu file bercabang per grup) |
| Pola UI | Sapaan, 4 KPI, beban/kelengkapan, perlu tindakan, daftar kerja, akses cepat, aktivitas. Tanpa chart, heatmap, switch live/demo |
| Action | `data_list` + `stats_summary` (payload identik) |
| Isolasi | Vue hanya `module(MODULE_ID, …)`; navigasi `openModule` / composable shell |
| First-load | `fw_groups.meta.first_load_module` = beranda persona |
| Developer | Grant penuh setiap `home-*` untuk verifikasi, plus beranda sendiri `home-developer` |

## Pemetaan grup → modul

| `fw_groups.group_id` | `module_id` | `fw_modules.module` | Nama menu | Isi |
|----------------------|-------------|---------------------|-----------|-----|
| `developer` | `home-developer` | `HomeDeveloper` | Beranda Pengembang | KPI sistem: pengguna aktif, modul aktif, sesi, jejak hari ini. Pintasan tools. |
| `admin-sistem` | `home-admin` | `HomeAdmin` | Beranda Admin | KPI sistem yang sama. Pintasan konfigurasi/user/master (bukan code-module / db-explorer). |
| `unit-pemohon` | `home-unit-pemohon` | `HomeUnitPemohon` | Beranda Pemohon | PR milik user/unit: draft, menunggu, dikembalikan, disetujui tahun ini. |
| `approver` | `home-approver` | `HomeApprover` | Beranda Approver | Tugas WME menunggu saya (PR/RUP). |
| `approver-pengadaan` | `home-approver-pengadaan` | `HomeApproverPengadaan` | Beranda Approver Pengadaan | Review paket + PR masuk (baca). |
| `legal` | `home-legal` | `HomeLegal` | Beranda Legal | Handoff/draf kontrak pola A. |
| `executive` | `home-executive` | `HomeExecutive` | Beranda Eksekutif | 4 KPI tenant ringkas + peluncur analitik. Bukan pengganti `dashboard-eksekutif`. |
| `tim-pengadaan` | `dashboard` | (ada) | Beranda Pengadaan | Tidak diubah. |
| `vendor` | `vendor-dashboard` | (ada) | Dashboard (Vendor) | Tidak diubah. |

## First-load (setelah skrip)

| Grup | Dari | Ke |
|------|------|-----|
| `developer` | (kosong) | `home-developer` |
| `admin-sistem` | `inbox` | `home-admin` |
| `unit-pemohon` | `dashboard` | `home-unit-pemohon` |
| `approver` | `request-approval` | `home-approver` |
| `approver-pengadaan` | (kosong) | `home-approver-pengadaan` |
| `legal` | `inbox` | `home-legal` |
| `executive` | `dashboard-eksekutif` | `home-executive` |
| `tim-pengadaan` | `dashboard` | tetap |
| `vendor` | `vendor-dashboard` | tetap |

Cabut grant `dashboard` dari `unit-pemohon` (skrip 391) agar mereka tidak lagi mendarat di beranda PIC pengadaan.

Jangan ubah `DEFAULT_HOME_MODULE_ID` di `fwStartupModule.js`.

## Chrome UI (wajib sama)

Kartu sapaan: eyebrow persona, judul “Selamat datang, {nama}”, subtitle unit/peran, aside tanggal hari ini.

Empat KPI → dua kartu (beban + perlu tindakan) → daftar kerja (maks. 8) → antrian/tautan (maks. 8) → akses cepat 4 tombol → aktivitas (maks. 8).

CSS: salin `apps/mod/dashboard/dashboard.css`, ganti root `.module-dashboard` → `.module-{id}`. Kelas dalam (`.dh-*`) boleh tetap di dalam root itu.

Orkestrator Vue: pola `dashboard.vue` / `vendor-dashboard.vue`. Internal (bukan vendor): `useActorInstansiContext` + `withWorkContext` seperti `dashboard`. Vendor tetap own-data `vendor_user`. `home-developer` / `home-admin` boleh tanpa instansi bila query hanya `fw_*`; tetap `data_list`/`stats_summary`.

## Payload ringkasan (kontrak bersama)

Setiap live/dummy mengembalikan objek dengan field:

- `data_source`: `'live' | 'dummy'`
- `is_dummy`: boolean
- `profile`: `{ display_name, unit_nama, last_login }`
- `stats`: **empat angka bernama per persona** (bukan satu tipe generik yang dipaksa sama)
- `beban_kerja`: `{ percent, sections[] }`
- `perlu_tindakan`: array `{ key, title, desc, badge, severity, module_id? }`
- `daftar_kerja`: array baris (bentuk kolom boleh beda per persona; UI lokal)
- `antrian`: array baris (approval / dokumen / tautan)
- `aktivitas`: array `{ title, desc, waktu, severity }`

Dummy wajib bentuk field identik live. UI **tanpa** switcher demo. Dummy hanya via API jika env mengizinkan (`dashboardSource` pola `dashboard/dashboardSource.ts`).

## KPI per persona

### `home-unit-pemohon`

Scope: `request.user_id` = login **atau** `request.organisasi_id` / `pengusul_organisasi_id` = unit jabatan aktif (selaras helper request). Tenant dari jabatan (`resolveActorTenantId` / `dashboardTenantOf`).

| KPI | Sumber |
|-----|--------|
| Draf saya | `request_status = 'draft'` |
| Menunggu persetujuan | `dikirim` / `pending` |
| Dikembalikan | `dikembalikan` |
| Disetujui tahun ini | `disetujui` + tahun `created_at` |

Daftar kerja: PR prioritas (dikembalikan dulu, lalu draf). Akses cepat: `request`, `request-edit`, `plan`, `prakondisi`.

### `home-approver`

Scope: `listPendingForUser` (WME). KPI: menunggu saya, tertunda (umur tugas), diputus minggu ini (bila jejak ada, else 0), total antrian. Daftar = antrian approval. Akses cepat: `request-approval`, `plan-approval`, `inbox`, `request-inbox`.

### `home-approver-pengadaan`

Scope: instansi/tenant actor. KPI: paket perlu ditinjau (`paket_status` draft/disetujui/published yang relevan review), PR masuk (request disetujui belum paket, bila data ada), paket berjalan, monitoring. Akses cepat: `request-inbox`, `procurement-paket-view`, `dashboard-procurement`, `request-monitoring`.

### `home-legal`

Scope: tenant. KPI: draf kontrak, menunggu persetujuan, aktif, selesai tahun ini — dari `contract`. Daftar: kontrak draf/handoff. Akses cepat: `contract-closure`, `contract-view`, `contract`, `inbox`.

### `home-executive`

Scope: seluruh tenant (bukan own-data PIC). KPI ringkas: RUP disetujui tahun ini (`plan_item`), PR disetujui, paket berjalan, kontrak aktif. **Tanpa chart.** Akses cepat: `dashboard-eksekutif`, `dashboard-procurement`, `laporan`, `inbox`. `dashboard-eksekutif` tetap di menu.

### `home-developer` dan `home-admin`

Scope: sistem (`fw_*`), bukan pengadaan. KPI: pengguna aktif (`fw_users.active=1`), modul aktif, sesi terbuka (`fw_sessions` yang belum logout bila kolom ada; else count 24 jam), jejak hari ini (`fw_log_activity`).

Pintasan developer: `dev-modules`, `user-group-management`, `config-engine`, `log-user-activity`.  
Pintasan admin: `config-engine`, `user-group-management`, `master-organisasi`, `konfigurasi-tampilan`.

Query `fw_*` di handler modul sendiri. Jangan impor handler `dev-modules`.

## Registrasi modul

- `onmenu=1`, `onview=tab-no-close`, `icon=ti ti-home`
- `menu=003;BERANDA;ti ti-home/` (satu section dengan Beranda Pengadaan dan beranda penyedia)
- `sort_order`: 1–7 di bawah `dashboard` (0)
- Grant: `developer` + grup pemilik
- Skrip di `docs/database/script/` nomor mulai **422**; eksekusi hanya setelah konfirmasi user

## Bukan tanggung jawab gelombang ini

- Rename `dashboard` / `vendor-dashboard` ke `home-*`
- Menggabungkan analitik ke beranda
- Chrome bersama di `apps/mod/_shared`
- Menghapus `dashboard-eksekutif` dari menu
- Mengubah fallback `DEFAULT_HOME_MODULE_ID`

## Verifikasi

1. Tes helper + dummy per modul (`tsx --test`)
2. `npm run verify:module-isolation`
3. SQL setelah konfirmasi; login ulang tiap persona; first-load = `home-*`
4. Klik akses cepat membuka tab modul yang diizinkan grup itu
5. User `unit-pemohon` tidak lagi membuka `dashboard` sebagai first-load
