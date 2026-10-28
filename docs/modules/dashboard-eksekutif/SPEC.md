# SPEC: dashboard-eksekutif

| Field | Nilai |
|-------|-------|
| Status | Draft |
| Plan | `docs/superpowers/plans/2026-10-25-dashboard-eksekutif.md` |
| Requirement | FSD-10.1–10.8 (persona Executive / Kinerja Pengadaan); desain `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §5 |

## Tujuan Modul

Dashboard **baca-saja** untuk pimpinan: gambar satu tenant meliputi RUP (`plan_item`), PR (`request`), paket pengadaan, selisih HPS–nilai kontrak, kinerja per unit kerja, penyedia, dan agenda tahap. Kartu RUP dan kartu PR **terpisah** — tidak digabung menjadi satu angka "RUP (PR)".

Layar tidak menampilkan kotak kerja harian PIC, pending approval, atau portofolio tender operasional (itu modul lain). Sumber data live default; dummy hanya di lingkungan dev (`useFwDashboardSource`, rule `fw/13-dashboard-data-source`). Acuan UI: `apps/mod/dev-ref-dashboard-customer/`; pola header / section title / filter dialog mengikuti **`dashboard-vendor`**; chart ApexCharts (rule `29_addon_chart-apexcharts-dashboard`).

Grup `executive` diarahkan ke modul ini sebagai `first_load_module` pada gelombang 1.

## Flow

1. Pengguna membuka **`dashboard-eksekutif`**. Handler memanggil `authorize`, lalu `resolveActorTenantId` (tenant konfigurasi dari jabatan aktif). Lingkup **seluruh tenant** (bukan filter unit pemohon). PR di-scope lewat `organisasi.tenant_id` karena `request` tidak punya `tenant_id`.
2. **`data_list`** — opsi filter: tahun, organisasi, metode, jenis pengadaan, sumber anggaran (nilai distinct dari `paket.sumber_anggaran`), plus meta akses dan `data_source`.
3. **`stats_summary`** — KPI kartu, chart, 1–3 kalimat insight (Bahasa Indonesia, tanpa nama tabel/kolom), daftar pendek (maks. 5 atau 12 sesuai widget). Body `data` boleh memuat filter umum: `tahun`, `tgl_from`, `tgl_to`, `organisasi_id`, `metode_id`, `jenis_pengadaan_id`, `status`, `q`, `data_source`.
4. Klik kartu KPI mengisi tabel **`list_aktif`** atau **`list_belum_kontrak`** dengan filter status yang sama (halaman server-side).
5. Klik baris: paket non-`draft` → composable proses pengadaan; paket `draft` → composable view PR/proc; baris RUP → modul `plan` dengan `plan_item_id`; kontrak → `contract-view`. Tidak ada simpan, ubah, atau approval dari layar ini.

### Status / state

Modul tidak memiliki status sendiri. Agregat membaca status sumber:

- RUP: `plan_item` — `draft`, `menunggu_approval`, `disetujui`, `ditolak`, `dikembalikan`, `final`
- PR: `request` — `draft`, `dikirim`, `pending`, `disetujui`, `ditolak`, `dikembalikan`
- Paket: `paket_status` (kelompok UI: berjalan = `published`+`berjalan`+`evaluasi`; selesai = `selesai`; awal = `draft`; lain = `dibatalkan`, `tender_ulang`)
- Kontrak: status selain `cancelled`/`draft` dihitung "berkontrak"; pekerjaan aktif = `active`; selesai = `completed`, `closed`, `expired`
- Belum berkontrak: `penetapan.penetapan_status = 'ditetapkan'` tanpa `contract` berstatus `pending_approval`, `active`, `suspended`, `completed`, `expired`, `closed`, `terminated`
- Kinerja penyedia: hanya `vendor_performance_review.review_status = 'finalized'` dengan `total_score` terisi (predikat § desain global)

Selisih HPS–kontrak ditampilkan sebagai selisih dua angka dengan kalimat bahwa angka itu **belum penghematan terealisasi**.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action (wajib) |
| `executive` | Baca dashboard eksekutif |
| `admin-sistem` | Baca dashboard eksekutif |
| `tim-pengadaan` | Baca dashboard eksekutif |

## Requirement yang Dicakup

- **FSD-10.1–10.8** — dashboard persona Executive / Kinerja Pengadaan (KPI RUP, PR, paket, kontrak, unit, agenda; komponen mockup zip "Kinerja Pengadaan")
- **Desain gelombang 1** — `docs/superpowers/specs/2026-10-25-dashboard-modules-design.md` §5 (kartu, chart, list, navigasi)
- **FSD-10.9** — *tidak* dicakup (pending approval tetap di `dashboard-procurement`)
- **FSD-10.10** — *tidak* dicakup (modul `laporan`)

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| — | Tidak menulis tabel domain; hanya registrasi `fw_*` lewat skrip RBAC |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `plan` | `plan` | Konteks RUP / tahun / unit |
| `plan_item` | `plan` | Kartu RUP, tren bulanan, navigasi RUP |
| `request` | `request` | Kartu PR terpisah, tren bulanan |
| `paket` | `paket` | KPI paket, status, metode, pagu/HPS |
| `paket_detail` | `paket` | Tanggal mulai/publish (cadangan tahun) |
| `paket_tahap` | `paket` | Pengadaan aktif, agenda, rata-rata tahap |
| `paket_item_source` | `paket` | RUP "sudah pengadaan" |
| `md_metode` | master | Donut metode, filter, belum kontrak per metode |
| `md_jenis_pengadaan` | master | Top jenis pengadaan |
| `md_tahap` | master | Label tahap |
| `organisasi` | master-instansi | Kinerja per unit, belum kontrak per organisasi |
| `contract` | `contract` | Nilai kontrak, HPS vs kontrak, kontrak terbaru, top penyedia |
| `penetapan` | `paket` / proses | Definisi belum berkontrak |
| `vendor` | `vendor` | Top penyedia menurut nilai kontrak |
| `vendor_performance_review` | `contract-vendor-eval` | Top kinerja (review final) |
| `fw_users` | framework | Audit/display PIC bila diperlukan di list |

Konvensi nilai uang (desain §3): pagu paket `paket_pagu`; HPS `paket_hps`; pagu RUP `plan_item_pagu`; PR `request_hps`; kontrak `COALESCE(contract.current_value, contract.contract_nilai)`.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `plan` | navigasi | Composable / `modulesStore.openModule` dengan `plan_item_id` |
| `request-view`, proses PR | navigasi | Composable view PR (`useProcReqView` bila paket masih `draft`) |
| `paket`, proses pengadaan | navigasi | Composable proses (`useProcurementProcess` bila `paket_status` bukan `draft`) |
| `contract-view` | navigasi | Composable view kontrak |

Tidak boleh: impor handler modul lain; `module('plan')`, `module('paket')`, dll. dari Vue untuk data bisnis — hanya `module('dashboard-eksekutif', …)`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul + opsi tahun, organisasi, metode, jenis pengadaan, sumber anggaran (distinct) | `developer`, `executive`, `admin-sistem`, `tim-pengadaan` | 0 |
| `stats_summary` | `stats` | `summary` | KPI kartu, chart, insight, daftar pendek (maks. 5/12) | `developer`, `executive`, `admin-sistem`, `tim-pengadaan` | 0 |
| `list_aktif` | `list` | `aktif` | Tabel pengadaan aktif, paginasi server | `developer`, `executive`, `admin-sistem`, `tim-pengadaan` | 0 |
| `list_belum_kontrak` | `list` | `belum_kontrak` | Tabel penetapan belum kontrak final, paginasi server | `developer`, `executive`, `admin-sistem`, `tim-pengadaan` | 0 |

### Isi `stats_summary` (widget)

| Widget | Sumber / aturan |
|--------|-----------------|
| Kartu RUP | `plan_item` + status; disetujui = `disetujui`+`final`; ditolak; sudah pengadaan via `request.plan_item_id`, `paket.plan_item_id`, `paket_item_source.plan_item_id` |
| Kartu PR | `request` + `request_hps` (terpisah dari RUP) |
| Kartu paket | jumlah + pagu (fallback label HPS jika pagu null); dalam proses; berkontrak; belum berkontrak |
| Baris bawah | HPS vs nilai kontrak; pekerjaan aktif; selesai kontrak + persen |
| Capaian nilai kontrak | total HPS, nilai kontrak, selisih, persen, seri chart kolom |
| Top 5 jenis pengadaan | `md_jenis_pengadaan`, kontribusi nilai |
| Distribusi status paket | kelompok UI § desain |
| Donut metode | `md_metode` |
| Pengadaan aktif | paket dalam proses + `paket_tahap` (tahap 7 hari, rata-rata closed/total, jumlah HPS) |
| 5 kontrak terbaru | `contract` by `created_at` desc |
| Tren bulanan | `plan_item`, `request`, `contract` baru + nilai kontrak per bulan (tahun filter) |
| Kinerja per organisasi | paket, pagu, nilai kontrak, paket dengan penetapan ditetapkan |
| Belum berkontrak | per organisasi dan per metode |
| Top 5 penyedia | nilai kontrak + `vendor` |
| Top 10 kinerja | predikat review final; panel disembunyikan jika kedua daftar top kosong |
| Agenda | `paket_tahap_mulai`: hari ini, 7 hari, mendatang, selesai bulan ini; daftar minggu ini maks. 20 |

Kartu facet (metode, status) mengabaikan filter dimensi sendiri agar kartu tidak hilang saat dipilih (aturan bersama desain §3).

### Yang tidak dibuat (gelombang 1)

Kartu "dikembalikan dari legal"; master sumber dana (hanya filter distinct `paket.sumber_anggaran`); banner berita; kalender bulanan interaktif (agenda = KPI + daftar).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak mengirim notifikasi |

## Dependensi Helper `_shared`

- `resolveActorTenantId` / `userJabatanListForModule` (`eprocRequestWorkContext`) — tenant konfigurasi dari jabatan aktif; PR tenant-wide via `organisasi.tenant_id`
- `fwModuleHelpers` — `listResponse` untuk `list_aktif` / `list_belum_kontrak`
- `fwUserFacingErrors` — pesan validasi filter
- Helper agregat khusus modul: **gelombang 1** di folder `apps/mod/dashboard-eksekutif/` (bukan `_shared` kecuali modul kedua mengulang query yang sama)

## Bukan Tanggung Jawab Modul Ini

- Portofolio tender harian, filter PIC, pending approval — modul **`dashboard-procurement`**
- Portal / beranda penyedia — **`vendor-dashboard`** dan modul portal vendor
- Dashboard pelaksanaan kontrak (progres, pembayaran, BAST) — **`contract-dashboard`**
- Rekap operasional FSD-10.10 dan ekspor — modul **`laporan`**
- Mutasi RUP, PR, paket, kontrak, penetapan, atau master data
- Tabel atau kolom domain baru
- Framework welcome **`dashboard`**
