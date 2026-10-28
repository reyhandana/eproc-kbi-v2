# SPEC: home-unit-pemohon

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-28-home-persona.md` |
| Requirement | Beranda persona grup `unit-pemohon` (own-data Purchase Request) |

## Tujuan Modul

Beranda pekerjaan unit pemohon setelah login: kartu sapaan, empat KPI PR (draf, menunggu, dikembalikan, disetujui tahun ini), beban kerja, perlu tindakan, daftar kerja, antrian menunggu, akses cepat, dan aktivitas terakhir — scoped ke user login atau unit jabatan aktif. Bukan statistik portofolio permintaan lintas organisasi; itu peran `dashboard-permintaan`. UI mengikuti chrome `dashboard` / `vendor-dashboard` (tanpa chart, tanpa switch live/demo). Modul `onmenu=1` (entri **Beranda Pemohon** di section menu BERANDA, `003;BERANDA;ti ti-home/`), `onview=tab-no-close`. First-load grup `unit-pemohon` diarahkan ke modul ini pada Task 8, bukan di task ini.

## Flow

1. Login grup `unit-pemohon` (atau `developer` yang membuka tab) → Vue `home-unit-pemohon.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat beranda ini.”
3. Vue memanggil `module('home-unit-pemohon', 'stats', 'summary', apiPayload(withWorkContext({})))` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → tenant konfigurasi dari **instansi aktif** (`dashboardTenantOf` / `resolveTenantFromUserInstansi`, bukan `fw_users.meta.tenant_id`) → `getUnitPemohonHomeSummary` (live atau dummy sesuai env).
4. `HomeUnitPemohonHomeView` merender payload `UnitPemohonHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, daftar_kerja, antrian, aktivitas).
5. Klik baris daftar kerja / antrian → `useRequestView('home-unit-pemohon').openRequestView({ request_id })` (modul `request-view`).
6. Akses cepat: `request`, `request-edit`, `plan`, `prakondisi` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca. Definisi KPI: `draft`; `dikirim`/`pending` sebagai menunggu; `dikembalikan`; `disetujui` + tahun `created_at` berjalan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib grant); boleh membuka beranda untuk verifikasi |
| `unit-pemohon` | Beranda pekerjaan PR milik user/unit |

Grant modul/action `home-unit-pemohon` untuk grup lain tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda persona — `docs/superpowers/specs/2026-10-28-home-persona-design.md` (bagian `home-unit-pemohon`)
- Pola own-data portal (padanan `dashboard` / `vendor-dashboard`) untuk unit pemohon

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `request` | permintaan | PR milik `user_id` login atau `pengusul_organisasi_id` / `organisasi_id` = unit jabatan aktif |
| `organisasi` | master data | Filter tenant (`organisasi.tenant_id`); fallback `profile.unit_nama` |
| `user_jabatan` / `jabatan` | struktur | Unit jabatan aktif (`getActorJabatanContext`) dan `profile.unit_nama` |
| `user_instansi` / `instansi` | struktur | Picklist instansi actor + tenant konfigurasi |
| `fw_users` | FW | Nama tampilan, last login |
| `audit_log` | domain | Aktivitas entitas `request` milik user, bila tabel ada |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` | buka tab | `openModule('request', …)` — daftar PR |
| `request-edit` | buka form | `openModule('request-edit', …)` — buat/ubah PR |
| `request-view` | buka detail | `useRequestView` dari baris daftar kerja / antrian |
| `plan` | buka RUP | `openModule('plan', …)` |
| `prakondisi` | buka prakondisi | `openModule('prakondisi', …)` |
| `dashboard-permintaan` | terpisah | Tidak dipanggil API dari Vue; tidak digabung UI |

Tidak boleh: impor handler modul lain, `module('request', …)` atau modul domain lain dari `.vue`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer`, `unit-pemohon` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda pemohon | `developer`, `unit-pemohon` | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Picklist instansi actor | `developer`, `unit-pemohon` | 0 |

`data_list` dan `stats_summary` mengembalikan objek `UnitPemohonHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `daftar_kerja`, `antrian`, `aktivitas`).

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocDashboardInstansi.dashboardTenantOf` / `dashboardInstansiPicklist`
- `eprocRequestWorkContext.resolveTenantFromUserInstansi` (lewat `dashboardTenantOf`)
- `eprocStruktur.getActorJabatanContext` / `getStrukturUserContext`
- `eprocTenant.withTenantId`
- `fwUserFacingErrors.errValidate`

Helper presentasi murni di `apps/mod/home-unit-pemohon/helpers.ts` (persen beban, label status).

## Bukan Tanggung Jawab Modul Ini

- Analitik permintaan: chart, filter tahun/organisasi, monitoring lintas unit (`dashboard-permintaan`).
- Mutasi PR, keputusan approval, unggah dokumen, atau aksi workflow.
- Beranda PIC pengadaan (`dashboard`), vendor (`vendor-dashboard`), atau eksekutif (`dashboard-eksekutif`).
- First-load `fw_groups.meta.first_load_module` (Task 8).
- Catalog presentasi (Task 8).
- Mengubah `DEFAULT_HOME_MODULE_ID`.
