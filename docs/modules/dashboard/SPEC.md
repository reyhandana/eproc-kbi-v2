# SPEC: dashboard

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-27-dashboard-home-pengadaan-design.md` |
| Requirement | Beranda PIC grup `tim-pengadaan` (own-data paket + approval) |

## Tujuan Modul

Beranda pekerjaan tim pengadaan setelah login: kartu sapaan, empat KPI PIC, beban kerja, perlu tindakan, daftar paket prioritas, antrian persetujuan, akses cepat, dan aktivitas terakhir — semuanya scoped ke user login (`paket_pic_user_id` dan tugas workflow menunggu). Bukan statistik portofolio lintas organisasi; itu peran `dashboard-procurement` di menu. UI mengikuti pola `vendor-dashboard` (tanpa switch live/demo di halaman). Modul `onmenu=1` (entri **Beranda Pengadaan** di section menu Dashboard, skrip `392`), `onview=tab-no-close`; first-load grup `tim-pengadaan` / `unit-pemohon` mengarah ke modul ini (skrip `378`, `391`).

## Flow

1. Login grup `tim-pengadaan` (atau `developer` yang membuka tab) → boot memuat `first_load_module = 'dashboard'` bila dikonfigurasi → Vue `dashboard.vue` onMounted.
2. RBAC: bila tidak punya `stats_summary` maupun `data_list`, tampil `AppPageAlert` “Anda tidak memiliki izin untuk melihat dashboard ini.”
3. Vue memanggil `module('dashboard', 'stats', 'summary', apiPayload())` (fallback `data` / `list` bila hanya `data_list`). Handler: `authorize` → tenant konfigurasi dari **jabatan aktif** (`getActorJabatanContext` + `resolveActorConfigTenantId`, bukan `fw_users.meta.tenant_id`) → `getProcurementHomeSummary` (live atau dummy sesuai env).
4. `DashboardHomeView` merender payload `ProcurementHomeSummary` (profil, stats, beban_kerja, perlu_tindakan, paket_prioritas, antrian_approval, aktivitas).
5. Klik baris paket / “Lihat semua” paket → `useProcurementProcess('dashboard')` (modul `procurement-process`) atau `openModule('paket')`.
6. Klik baris antrian approval → `openModule` ke `module_id` dari `deep_link` (pemetaan tipe dokumen sama konsep dengan `dashboard-procurement`: `request`, `plan`, `paket`, …; fallback `inbox`).
7. Akses cepat: `paket`, `dashboard-procurement`, `inbox`, `plan` lewat `modulesStore.openModule` — **bukan** `module('modul-lain', …)`.

Grup `unit-pemohon` memakai modul ini sebagai beranda setelah login (grant skrip `391`); first-load → `dashboard`. Grup lain (vendor, executive, …) tetap di luar kecuali digrant eksplisit.

### Status / state

Tidak ada status transaksi di modul ini. Angka dan daftar hanya baca; definisi KPI mengacu desain (paket PIC aktif, segera tenggat 0–7 hari, perlu tindakan, pending approval, selesai tahun berjalan, nilai HPS ringkas).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib grant); boleh membuka beranda untuk verifikasi |
| `tim-pengadaan` | Beranda default setelah login; own-data PIC + approval |
| `unit-pemohon` | Beranda default setelah login (skrip `391`); payload beranda saat ini masih own-data PIC pengadaan |

Grant modul/action `dashboard` untuk grup lain (selain `developer`, `tim-pengadaan`, `unit-pemohon`) tidak diberikan kecuali skrip RBAC eksplisit.

## Requirement yang Dicakup

- Desain beranda PIC — `docs/superpowers/specs/2026-10-27-dashboard-home-pengadaan-design.md`
- Pola own-data portal (padanan `vendor-dashboard`) untuk tim pengadaan
- First-load persona `tim-pengadaan` → `dashboard`

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket` | pengadaan | Paket dengan `paket_pic_user_id` = user login; status, HPS, judul, kode, tenggat agregat |
| `paket_detail` | pengadaan | Tanggal selesai / publish fallback tenggat |
| `paket_tahap` | pengadaan | Tahap `ongoing` untuk label tahap dan tenggat tahap |
| `organisasi` | master data | Fallback `profile.unit_nama` lewat `meta.organisasi_id` |
| `user_jabatan` / `jabatan` | struktur | Sumber utama `profile.unit_nama` (`getStrukturUserContext`) |
| `fw_users` | FW | Nama tampilan, last login, relasi organisasi |
| `workflow_tasks` | workflow (WME) | Tugas menunggu milik user (`listPendingForUser` / join) |
| `workflow_instances` | workflow (WME) | `entity_type`, `entity_id`, `workflow_key` untuk judul antrian dan deep-link |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket` | buka tab | `openModule('paket', …)` — daftar / konteks paket |
| `procurement-process` | buka kertas kerja | `useProcurementProcess('dashboard')` dari baris paket prioritas |
| `dashboard-procurement` | buka analitik | `openModule('dashboard-procurement', …)` — akses cepat saja |
| `inbox` | buka inbox | `openModule('inbox', …)` |
| `plan` | buka RUP | `openModule('plan', …)` |
| `request`, `plan`, `paket`, … | buka dokumen approval | `openModule` dari `deep_link` baris antrian |
| `dashboard-procurement` | terpisah | Tidak dipanggil API dari Vue; tidak digabung UI |

Tidak boleh: impor handler modul lain, `module('dashboard-procurement', …)` atau modul domain lain dari `.vue`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan beranda (payload sama dengan stats) | `developer`, `tim-pengadaan` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan beranda PIC pengadaan | `developer`, `tim-pengadaan` | 0 |

Kedua action mengembalikan objek `ProcurementHomeSummary` identik (`data_source`, `is_dummy`, `profile`, `stats`, `beban_kerja`, `perlu_tindakan`, `paket_prioritas`, `antrian_approval`, `aktivitas`).

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocTenant.resolveTenantId`
- `eprocApproval.listPendingForUser` (facade tugas WME)
- `eprocWorkflowTypes.WF_TABLE` (nama tabel workflow)
- `fwUserFacingErrors.errValidate` (tenant/sesi)

Helper presentasi murni di `apps/mod/dashboard/helpers.ts` (tenggat, perlu tindakan, segera, HPS ringkas, beban kerja) — **tidak** diimpor dari `dashboard-procurement`.

## Bukan Tanggung Jawab Modul Ini

- Analitik portofolio: chart, filter tahun/organisasi, daftar prioritas berhalaman, agregat lintas PIC (`dashboard-procurement`).
- Mutasi paket, keputusan approval, unggah dokumen, atau aksi workflow.
- Beranda vendor (`vendor-dashboard`), eksekutif (`dashboard-eksekutif`), atau permintaan (`dashboard-permintaan`).
- Feed berita/pengumuman, heatmap customer, Chart.js / `primevue/chart` di beranda.
- Mengubah profil user atau konfigurasi workflow.
