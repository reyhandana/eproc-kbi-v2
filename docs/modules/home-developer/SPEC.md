# SPEC: home-developer

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-28-home-persona.md` |
| Requirement | Beranda persona grup `developer` (KPI sistem + pintasan tools) |

## Tujuan Modul

Beranda pengembang setelah login: kartu sapaan, empat KPI sistem (pengguna aktif, modul aktif, sesi, jejak hari ini), beban kerja, perlu tindakan, daftar modul menu nonaktif, antrian sesi, akses cepat ke tools, dan aktivitas terakhir. **Bukan dashboard pengadaan.** Modul ini peluncur (launchpad) tanpa chart, heatmap, instansi toolbar, atau switch live/demo. Modul `onmenu=1` (entri **Beranda Pengembang** di section menu BERANDA, `003;BERANDA;ti ti-home/`), `onview=tab-no-close`. First-load grup `developer` diarahkan ke modul ini pada Task 8, bukan di task ini.

## Flow

1. Login grup `developer` → Vue `home-developer.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat beranda ini.”
3. Vue memanggil `module('home-developer', 'stats', 'summary', apiPayload({}))` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → `getDeveloperHomeSummary` (live atau dummy sesuai env). **Tanpa** `dashboardTenantOf` / instansi.
4. `HomeDeveloperHomeView` merender payload `DeveloperHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, daftar_kerja, antrian, aktivitas).
5. Klik baris daftar kerja → `openModule` ke `module_id` baris (atau `dev-modules`). Klik antrian sesi → `log-user-activity`.
6. Akses cepat: `dev-modules`, `user-group-management`, `config-engine`, `log-user-activity` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca, scoped **sistem** (`fw_*`), bukan tenant pengadaan. Definisi KPI:

- `pengguna_aktif`: `fw_users.active = 1`
- `modul_aktif`: `fw_modules.active = 1`
- `sesi`: sesi hidup bila `fw_sessions` punya `logout_at` / `time_logout` / `active`; else `created_at >= now() - 24 jam`
- `jejak_hari_ini`: `fw_log_activity.created_at::date = CURRENT_DATE` bila tabel ada (fallback kolom `date`)

Daftar kerja: modul `onmenu=1` dan `active=0`, limit 8. Antrian: sesi hidup/24 jam, limit 8. Galat query KPI utama **tidak** ditelan menjadi angka kosong.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Beranda sistem + pintasan tools (grant penuh, satu-satunya grup bisnis) |

Grant modul/action `home-developer` untuk grup lain tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda persona — `docs/superpowers/specs/2026-10-28-home-persona-design.md` (bagian `home-developer`)
- Pola chrome `dashboard` / `vendor-dashboard` / `home-unit-pemohon` (tanpa chart, tanpa instansi toolbar)

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | FW | Hitungan pengguna aktif; nama tampilan; join sesi |
| `fw_modules` | FW | Hitungan modul aktif; daftar menu nonaktif |
| `fw_sessions` | FW | Hitungan sesi hidup / 24 jam; antrian sesi |
| `fw_log_activity` | FW | Hitungan jejak hari ini; daftar aktivitas (bila tabel ada) |

Tidak membaca tabel domain pengadaan (`request`, `plan`, `paket`, `contract`, `organisasi`, `user_instansi`).

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `dev-modules` | buka tab | `openModule('dev-modules', …)` — **bukan** dipanggil API / impor handler |
| `user-group-management` | buka tab | `openModule('user-group-management', …)` |
| `config-engine` | buka tab | `openModule('config-engine', …)` |
| `log-user-activity` | buka tab | `openModule('log-user-activity', …)` |

Tidak boleh: impor handler `dev-modules` / tools lain, `module('modul-lain', …)` dari `.vue`. Query Knex ke `fw_*` dilakukan di live service modul ini.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda pengembang | `developer` | 0 |

`data_list` dan `stats_summary` mengembalikan objek `DeveloperHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `daftar_kerja`, `antrian`, `aktivitas`). `stats` = `{ pengguna_aktif, modul_aktif, sesi, jejak_hari_ini }`. Tidak ada `picklist_user_instansi`.

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `fwUserFacingErrors.errValidate`

Helper presentasi murni di `apps/mod/home-developer/helpers.ts` (persen beban). Tidak memakai `eprocDashboardInstansi` / `eprocTenant`.

## Bukan Tanggung Jawab Modul Ini

- Dashboard pengadaan (`dashboard`), analitik eksekutif, beranda persona lain.
- Mutasi modul/user/sesi, code-module, db-explorer.
- Toolbar instansi / picklist `user_instansi`.
- First-load `fw_groups.meta.first_load_module` (Task 8).
- Catalog presentasi (Task 8).
- Mengubah `DEFAULT_HOME_MODULE_ID`.
