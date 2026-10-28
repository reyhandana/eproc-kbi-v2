# SPEC: home-legal

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-28-home-persona.md` |
| Requirement | Beranda persona grup `legal` (handoff/draf kontrak, baca) |

## Tujuan Modul

Beranda pekerjaan Legal setelah login: kartu sapaan, empat KPI kontrak (draf, menunggu persetujuan, aktif, selesai tahun ini), beban kerja, perlu tindakan, daftar kerja draf/pending, antrian menunggu, akses cepat, dan aktivitas terakhir — scoped ke tenant actor. Bukan analitik portofolio kontrak lintas tahun; itu peran `contract-dashboard`. UI mengikuti chrome `dashboard` / `vendor-dashboard` (tanpa chart, tanpa switch live/demo). Modul `onmenu=1` (entri **Beranda Legal** di section menu BERANDA, `003;BERANDA;ti ti-home/`), `onview=tab-no-close`. First-load grup `legal` diarahkan ke modul ini pada Task 8, bukan di task ini.

## Flow

1. Login grup `legal` (atau `developer` yang membuka tab) → Vue `home-legal.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat beranda ini.”
3. Vue memanggil `module('home-legal', 'stats', 'summary', apiPayload(withWorkContext({})))` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → tenant konfigurasi dari **instansi aktif** (`dashboardTenantOf` / `resolveTenantFromUserInstansi`, bukan `fw_users.meta.tenant_id`) → `getLegalHomeSummary` (live atau dummy sesuai env).
4. `HomeLegalHomeView` merender payload `LegalHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, daftar_kerja, antrian, aktivitas).
5. Klik baris daftar kerja / antrian → `useContractView('home-legal').openContractView({ contract_id })` (modul `contract-view`).
6. Akses cepat: `contract-closure`, `contract-view`, `contract`, `inbox` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca. Definisi KPI:

- `draf`: `contract.contract_status = 'draft'`
- `menunggu`: `contract.contract_status = 'pending_approval'`
- `aktif`: `contract.contract_status` IN (`active`, `suspended`)
- `selesai_tahun`: `contract.contract_status` IN (`completed`, `closed`) + tahun `updated_at`/`created_at` berjalan

Daftar kerja: draf + pending, limit 8 (pending dulu). Antrian: pending saja, limit 8.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib grant); boleh membuka beranda untuk verifikasi |
| `legal` | Beranda pekerjaan kontrak se-tenant |

Grant modul/action `home-legal` untuk grup lain tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda persona — `docs/superpowers/specs/2026-10-28-home-persona-design.md` (bagian `home-legal`)
- Pola own-data portal (padanan `dashboard` / `vendor-dashboard`) untuk legal

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | pelaksanaan/penutupan | Hitungan KPI; daftar kerja draf/pending; antrian menunggu |
| `organisasi` | master data | Fallback filter tenant lewat `owner_unit_id` bila `contract.tenant_id` tidak ada; `profile.unit_nama` |
| `user_jabatan` / `jabatan` | struktur | `profile.unit_nama` |
| `user_instansi` / `instansi` | struktur | Picklist instansi actor + tenant konfigurasi |
| `fw_users` | FW | Nama tampilan, last login |
| `audit_log` | domain | Aktivitas entitas `contract` se-tenant, bila tabel ada |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract-closure` | buka tab | `openModule('contract-closure', …)` — daftar/handoff |
| `contract-view` | buka detail | `useContractView` dari baris daftar kerja / antrian; juga akses cepat |
| `contract` | buka pelaksanaan | `openModule('contract', …)` |
| `inbox` | buka kotak masuk | `openModule('inbox', …)` |
| `contract-dashboard` | terpisah | Tidak dipanggil API dari Vue; tidak digabung UI |

Tidak boleh: impor handler `contract` / `contract-view` / `contract-closure`, `module('modul-lain', …)` dari `.vue`. Query Knex ke tabel `contract` dilakukan di live service modul ini.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer`, `legal` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda legal | `developer`, `legal` | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Picklist instansi actor | `developer`, `legal` | 0 |

`data_list` dan `stats_summary` mengembalikan objek `LegalHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `daftar_kerja`, `antrian`, `aktivitas`). `stats` = `{ draf, menunggu, aktif, selesai_tahun }`.

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocDashboardInstansi.dashboardTenantOf` / `dashboardInstansiPicklist`
- `eprocRequestWorkContext.resolveTenantFromUserInstansi` (lewat `dashboardTenantOf`)
- `eprocStruktur.getStrukturUserContext`
- `eprocTenant.withTenantId`
- `fwUserFacingErrors.errValidate`

Helper presentasi murni di `apps/mod/home-legal/helpers.ts` (whitelist status aktif/selesai, persen beban, label status). String status diverifikasi terhadap `eprocContractHelpers.CONTRACT_STATUSES` (baca saja, tidak diubah).

## Bukan Tanggung Jawab Modul Ini

- Analitik kontrak: chart, filter tahun, heatmap (`contract-dashboard`).
- Mutasi kontrak, keputusan approval, TTE, atau unggah dokumen.
- Beranda PIC pengadaan (`dashboard`), pemohon (`home-unit-pemohon`), approver (`home-approver` / `home-approver-pengadaan`), vendor (`vendor-dashboard`).
- First-load `fw_groups.meta.first_load_module` (Task 8).
- Catalog presentasi (Task 8).
- Mengubah `DEFAULT_HOME_MODULE_ID`.
