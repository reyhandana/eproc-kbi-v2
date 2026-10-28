# SPEC: home-approver

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-28-home-persona.md` |
| Requirement | Beranda persona grup `approver` (tugas WME menunggu saya) |

## Tujuan Modul

Beranda pekerjaan approver setelah login: kartu sapaan, empat KPI tugas persetujuan (menunggu, tertunda ≥ 3 hari, diputus minggu ini, antrian), beban kerja, perlu tindakan, daftar kerja, antrian persetujuan, akses cepat, dan aktivitas terakhir — scoped ke tugas WME milik user login (`listPendingForUser`). Bukan analitik portofolio; itu peran dashboard analitik. UI mengikuti chrome `dashboard` / `vendor-dashboard` (tanpa chart, tanpa switch live/demo). Modul `onmenu=1` (entri **Beranda Approver** di section menu BERANDA, `003;BERANDA;ti ti-home/`), `onview=tab-no-close`. First-load grup `approver` diarahkan ke modul ini pada Task 8, bukan di task ini.

## Flow

1. Login grup `approver` (atau `developer` yang membuka tab) → Vue `home-approver.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat beranda ini.”
3. Vue memanggil `module('home-approver', 'stats', 'summary', apiPayload(withWorkContext({})))` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → tenant konfigurasi dari **instansi aktif** (`dashboardTenantOf` / `resolveTenantFromUserInstansi`, bukan `fw_users.meta.tenant_id`) → `getApproverHomeSummary` (live atau dummy sesuai env).
4. `HomeApproverHomeView` merender payload `ApproverHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, daftar_kerja, antrian, aktivitas).
5. Klik baris daftar kerja / antrian → `openModule` dari `deep_link` (`moduleIdFromDeepLink`).
6. Akses cepat: `request-approval`, `plan-approval`, `inbox`, `request-inbox` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca. Definisi KPI: `menunggu` = jumlah `listPendingForUser`; `tertunda` = tugas umur ≥ 3 hari (`hariTertunda`); `diputus_minggu` = jejak `audit_log` / `approval` 7 hari (0 bila tabel tidak ada); `antrian` = total tugas terbuka (daftar tampil maks. 8).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib grant); boleh membuka beranda untuk verifikasi |
| `approver` | Beranda tugas persetujuan WME milik user |

Grant modul/action `home-approver` untuk grup lain tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda persona — `docs/superpowers/specs/2026-10-28-home-persona-design.md` (bagian `home-approver`)
- Pola own-data portal (padanan `dashboard` / `vendor-dashboard`) untuk approver

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `workflow_tasks` / `workflow_instances` | WME | Umur tugas, tipe dokumen, antrian, aktivitas (join setelah `listPendingForUser`) |
| `audit_log` | domain | Hitungan diputus 7 hari (`audit_log_aktor_user_id` + aksi approval) bila tabel ada |
| `approval` | domain (legacy) | Fallback hitungan diputus 7 hari bila `audit_log` tidak ada |
| `user_jabatan` / `jabatan` / `organisasi` | struktur | `profile.unit_nama` |
| `user_instansi` / `instansi` | struktur | Picklist instansi actor + tenant konfigurasi |
| `fw_users` | FW | Nama tampilan, last login |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request-approval` | buka tab | `openModule('request-approval', …)` — daftar tugas PR |
| `plan-approval` | buka tab | `openModule('plan-approval', …)` — daftar tugas RUP |
| `inbox` | buka tab | `openModule('inbox', …)` |
| `request-inbox` | buka tab | `openModule('request-inbox', …)` |
| `request` / `plan` / `inbox` | buka dari antrian | `openModule` dari `deep_link` (`deepLinkForTipeDokumen`, salinan lokal) |

Tidak boleh: impor handler modul lain, `module('request-approval', …)` atau modul domain lain dari `.vue`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer`, `approver` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda approver | `developer`, `approver` | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Picklist instansi actor | `developer`, `approver` | 0 |

`data_list` dan `stats_summary` mengembalikan objek `ApproverHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `daftar_kerja`, `antrian`, `aktivitas`).

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocApproval.listPendingForUser`
- `eprocDashboardInstansi.dashboardTenantOf` / `dashboardInstansiPicklist`
- `eprocRequestWorkContext.resolveTenantFromUserInstansi` (lewat `dashboardTenantOf`)
- `eprocStruktur.getStrukturUserContext`
- `eprocTenant.withTenantId`
- `eprocWorkflowTypes.WF_TABLE`
- `fwUserFacingErrors.errValidate`

Helper presentasi murni di `apps/mod/home-approver/helpers.ts` (`hariTertunda`, `deepLinkForTipeDokumen`, persen beban).

## Bukan Tanggung Jawab Modul Ini

- Mutasi keputusan approval, unggah dokumen, atau aksi workflow.
- Beranda PIC pengadaan (`dashboard`), pemohon (`home-unit-pemohon`), vendor (`vendor-dashboard`), atau eksekutif (`dashboard-eksekutif`).
- First-load `fw_groups.meta.first_load_module` (Task 8).
- Catalog presentasi (Task 8).
- Mengubah `DEFAULT_HOME_MODULE_ID`.
