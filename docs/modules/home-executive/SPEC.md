# SPEC: home-executive

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-28-home-persona.md` |
| Requirement | Beranda persona grup `executive` (KPI tenant ringkas + peluncur analitik) |

## Tujuan Modul

Beranda pimpinan setelah login: kartu sapaan, empat KPI se-tenant (RUP disetujui tahun ini, PR disetujui tahun ini, paket berjalan, kontrak aktif), beban kerja, perlu tindakan, daftar paket berjalan, antrian kontrak aktif, akses cepat ke analitik, dan aktivitas terakhir. **Bukan pengganti `dashboard-eksekutif`.** Modul ini peluncur (launchpad) tanpa chart, heatmap, insight widget, atau switch live/demo; analitik lengkap tetap di `dashboard-eksekutif` yang tetap ada di menu. Modul `onmenu=1` (entri **Beranda Eksekutif** di section menu BERANDA, `003;BERANDA;ti ti-home/`), `onview=tab-no-close`. First-load grup `executive` diarahkan ke modul ini pada Task 8, bukan di task ini.

## Flow

1. Login grup `executive` (atau `developer` yang membuka tab) → Vue `home-executive.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat beranda ini.”
3. Vue memanggil `module('home-executive', 'stats', 'summary', apiPayload(withWorkContext({})))` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → tenant konfigurasi dari **instansi aktif** (`dashboardTenantOf` / `resolveTenantFromUserInstansi`, bukan `fw_users.meta.tenant_id`) → `getExecutiveHomeSummary` (live atau dummy sesuai env).
4. `HomeExecutiveHomeView` merender payload `ExecutiveHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, daftar_kerja, antrian, aktivitas).
5. Klik baris daftar kerja → `useProcReqView('home-executive').openProcReqView({ proc_req_id })` (modul `procurement-paket-view`). Klik antrian → `useContractView` (`contract-view`).
6. Akses cepat: `dashboard-eksekutif`, `dashboard-procurement`, `laporan`, `inbox` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca, scoped **seluruh tenant** (bukan own-data PIC). Definisi KPI:

- `rup_disetujui`: `plan_item.plan_item_status` IN (`disetujui`, `final`) + `plan.plan_tahun` = tahun berjalan (kondisi status disalin dari live `dashboard-eksekutif`, tanpa impor folder itu)
- `pr_disetujui`: `request.request_status = 'disetujui'` + tahun `created_at` berjalan
- `paket_berjalan`: `paket.paket_status` IN (`published`, `berjalan`, `evaluasi`)
- `kontrak_aktif`: `contract.contract_status = 'active'`

Daftar kerja: paket berjalan, limit 8. Antrian: kontrak aktif, limit 8. Galat query KPI utama **tidak** ditelan menjadi angka kosong.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib grant); boleh membuka beranda untuk verifikasi |
| `executive` | Beranda ringkasan se-tenant + peluncur analitik |

Grant modul/action `home-executive` untuk grup lain tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda persona — `docs/superpowers/specs/2026-10-28-home-persona-design.md` (bagian `home-executive`)
- Pola chrome `dashboard` / `vendor-dashboard` / `home-unit-pemohon` (tanpa chart)

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `plan` / `plan_item` | RUP | Hitungan KPI RUP disetujui/final tahun rencana |
| `request` | permintaan | Hitungan KPI PR disetujui tahun ini |
| `paket` | pengadaan | Hitungan KPI paket berjalan; daftar kerja |
| `contract` | pelaksanaan | Hitungan KPI kontrak aktif; antrian |
| `organisasi` | master data | Filter tenant lewat `organisasi_id` / `owner_unit_id`; `profile.unit_nama` |
| `user_jabatan` / `jabatan` | struktur | `profile.unit_nama` |
| `user_instansi` / `instansi` | struktur | Picklist instansi actor + tenant konfigurasi |
| `fw_users` | FW | Nama tampilan, last login |
| `audit_log` | domain | Aktivitas entitas `paket` / `contract` se-tenant, bila tabel ada |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `dashboard-eksekutif` | buka tab | `openModule('dashboard-eksekutif', …)` — analitik lengkap; **bukan** dipanggil API |
| `dashboard-procurement` | buka tab | `openModule('dashboard-procurement', …)` |
| `laporan` | buka tab | `openModule('laporan', …)` |
| `inbox` | buka kotak masuk | `openModule('inbox', …)` |
| `procurement-paket-view` | buka detail | `useProcReqView` dari baris daftar kerja |
| `contract-view` | buka detail | `useContractView` dari baris antrian |

Tidak boleh: impor handler `dashboard-eksekutif` / `dashboard-procurement` / `paket` / `contract`, `module('modul-lain', …)` dari `.vue`. Query Knex ke tabel domain dilakukan di live service modul ini.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer`, `executive` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda eksekutif | `developer`, `executive` | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Picklist instansi actor | `developer`, `executive` | 0 |

`data_list` dan `stats_summary` mengembalikan objek `ExecutiveHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `daftar_kerja`, `antrian`, `aktivitas`). `stats` = `{ rup_disetujui, pr_disetujui, paket_berjalan, kontrak_aktif }`.

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocDashboardInstansi.dashboardTenantOf` / `dashboardInstansiPicklist`
- `eprocRequestWorkContext.resolveTenantFromUserInstansi` (lewat `dashboardTenantOf`)
- `eprocStruktur.getStrukturUserContext`
- `eprocTenant.withTenantId`
- `fwUserFacingErrors.errValidate`

Helper presentasi murni di `apps/mod/home-executive/helpers.ts` (whitelist status RUP/paket/kontrak, persen beban, label status).

## Bukan Tanggung Jawab Modul Ini

- Analitik pimpinan: chart ApexCharts, insight, filter tahun, heatmap (`dashboard-eksekutif`).
- Mutasi RUP / PR / paket / kontrak, keputusan approval, atau unggah dokumen.
- Beranda PIC pengadaan (`dashboard`), pemohon (`home-unit-pemohon`), approver (`home-approver` / `home-approver-pengadaan`), legal (`home-legal`), vendor (`vendor-dashboard`).
- First-load `fw_groups.meta.first_load_module` (Task 8).
- Catalog presentasi (Task 8).
- Mengubah `DEFAULT_HOME_MODULE_ID`.
- Menghapus `dashboard-eksekutif` dari menu.
