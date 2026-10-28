# SPEC: home-approver-pengadaan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-28-home-persona.md` |
| Requirement | Beranda persona grup `approver-pengadaan` (review paket + PR masuk, baca) |

## Tujuan Modul

Beranda pekerjaan Kepala Divisi Pengadaan setelah login: kartu sapaan, empat KPI (paket perlu ditinjau, PR masuk disetujui, paket berjalan, monitoring PR pending/dikirim), beban kerja, perlu tindakan, daftar kerja review paket, antrian PR masuk, akses cepat, dan aktivitas terakhir — scoped ke instansi/tenant actor. Bukan analitik portofolio pengadaan lintas tahun; itu peran `dashboard-procurement`. UI mengikuti chrome `dashboard` / `vendor-dashboard` (tanpa chart, tanpa switch live/demo). Modul `onmenu=1` (entri **Beranda Approver Pengadaan** di section menu BERANDA, `003;BERANDA;ti ti-home/`), `onview=tab-no-close`. First-load grup `approver-pengadaan` diarahkan ke modul ini pada Task 8, bukan di task ini.

## Flow

1. Login grup `approver-pengadaan` (atau `developer` yang membuka tab) → Vue `home-approver-pengadaan.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat beranda ini.”
3. Vue memanggil `module('home-approver-pengadaan', 'stats', 'summary', apiPayload(withWorkContext({})))` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → tenant konfigurasi dari **instansi aktif** (`dashboardTenantOf` / `resolveTenantFromUserInstansi`, bukan `fw_users.meta.tenant_id`) → `getApproverPengadaanHomeSummary` (live atau dummy sesuai env).
4. `HomeApproverPengadaanHomeView` merender payload `ApproverPengadaanHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, daftar_kerja, antrian, aktivitas).
5. Klik baris daftar kerja → `useProcReqView('home-approver-pengadaan').openProcReqView({ proc_req_id: paket_id })` (modul `procurement-paket-view`).
6. Klik baris antrian PR masuk → `useRequestView('home-approver-pengadaan').openRequestView({ request_id })`.
7. Akses cepat: `request-inbox`, `procurement-paket-view`, `dashboard-procurement`, `request-monitoring` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca. Definisi KPI:

- `review_paket`: `paket.paket_status` IN (`draft`, `pending`, `disetujui`) se-tenant/instansi
- `pr_masuk`: `request.request_status = 'disetujui'` se-instansi (join `organisasi`)
- `paket_berjalan`: `paket.paket_status` IN (`published`, `berjalan`, `evaluasi`)
- `monitoring`: `request.request_status` IN (`pending`, `dikirim`) se-instansi

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib grant); boleh membuka beranda untuk verifikasi |
| `approver-pengadaan` | Beranda review paket dan PR masuk se-instansi |

Grant modul/action `home-approver-pengadaan` untuk grup lain tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda persona — `docs/superpowers/specs/2026-10-28-home-persona-design.md` (bagian `home-approver-pengadaan`)
- Pola own-data portal (padanan `dashboard` / `vendor-dashboard`) untuk approver pengadaan

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket` | pengadaan | Hitungan review + berjalan; daftar kerja review (limit 8) |
| `request` | permintaan | PR disetujui (PR masuk) dan pending/dikirim (monitoring) se-instansi |
| `organisasi` | master data | Filter tenant (`organisasi.tenant_id`); fallback `profile.unit_nama` |
| `user_jabatan` / `jabatan` | struktur | `profile.unit_nama` |
| `user_instansi` / `instansi` | struktur | Picklist instansi actor + tenant konfigurasi |
| `fw_users` | FW | Nama tampilan, last login |
| `audit_log` | domain | Aktivitas entitas `paket` se-instansi, bila tabel ada |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request-inbox` | buka tab | `openModule('request-inbox', …)` — kotak masuk PR |
| `procurement-paket-view` | buka detail | `useProcReqView` dari baris daftar kerja; juga akses cepat |
| `procurement-request-approval` | buka daftar review | `openModule` dari “Lihat semua” daftar kerja |
| `dashboard-procurement` | buka analitik | `openModule('dashboard-procurement', …)` |
| `request-monitoring` | buka monitoring | `openModule('request-monitoring', …)` |
| `request-view` | buka detail PR | `useRequestView` dari antrian PR masuk |

Tidak boleh: impor handler `paket` / `procurement-paket-view`, `module('modul-lain', …)` dari `.vue`. Query Knex ke tabel `paket` / `request` dilakukan di live service modul ini.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer`, `approver-pengadaan` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda approver pengadaan | `developer`, `approver-pengadaan` | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Picklist instansi actor | `developer`, `approver-pengadaan` | 0 |

`data_list` dan `stats_summary` mengembalikan objek `ApproverPengadaanHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `daftar_kerja`, `antrian`, `aktivitas`). `stats` = `{ review_paket, pr_masuk, paket_berjalan, monitoring }`.

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocDashboardInstansi.dashboardTenantOf` / `dashboardInstansiPicklist`
- `eprocRequestWorkContext.resolveTenantFromUserInstansi` (lewat `dashboardTenantOf`)
- `eprocStruktur.getStrukturUserContext`
- `eprocTenant.withTenantId`
- `fwUserFacingErrors.errValidate`

Helper presentasi murni di `apps/mod/home-approver-pengadaan/helpers.ts` (whitelist status review/berjalan, persen beban, label status). Whitelist review disalin dari kondisi status (bukan impor folder `paket`).

## Bukan Tanggung Jawab Modul Ini

- Analitik pengadaan: chart, filter tahun, heatmap (`dashboard-procurement`).
- Mutasi paket, keputusan review WME, atau unggah dokumen.
- Beranda PIC pengadaan (`dashboard`), pemohon (`home-unit-pemohon`), approver generik (`home-approver`), vendor (`vendor-dashboard`).
- First-load `fw_groups.meta.first_load_module` (Task 8).
- Catalog presentasi (Task 8).
- Mengubah `DEFAULT_HOME_MODULE_ID`.
