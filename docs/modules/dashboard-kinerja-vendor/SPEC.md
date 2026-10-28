# SPEC: dashboard-kinerja-vendor

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Menyusul peta dashboard 2026-10-25 sebagai layar kinerja tersendiri |
| Requirement | FSD-9.4 (rapor dan rekap kinerja); FSD-10 (dashboard evaluasi penyedia) |

## Tujuan Modul

`dashboard-kinerja-vendor` adalah dashboard baca-saja untuk melihat kinerja penyedia dari penilaian yang sudah dikunci: sebaran predikat, rata-rata indikator, tren, jenis penilaian, dan peringkat. Modul ini untuk penilai, tim pengadaan, pimpinan, administrator, dan penanggung jawab kontrak.

Populasi penyedia tetap di `dashboard-vendor`. Pengisian, ajuan, dan penguncian penilaian tetap di `contract-vendor-eval`. Beranda akun penyedia tetap `vendor-dashboard`. Skor tidak menonaktifkan penyedia.

Acuan UI: `apps/mod/dev-ref-dashboard-customer/`; pola header / section title / filter dialog mengikuti **`dashboard-vendor`** (sama `dashboard-eksekutif` / `dashboard-procurement`); chart ApexCharts (rule `29_addon_chart-apexcharts-dashboard`).

## Flow

1. Pengguna membuka **Kinerja Penyedia** dari section `005;Dashboard`.
2. UI memanggil `data_list` untuk opsi filter, `stats_summary` untuk agregat, dan `list_ranking` untuk tabel berhalaman.
3. Handler mengotorisasi action, menyelesaikan tenant konfigurasi dari jabatan aktif (`resolveActorTenantId` + `user_jabatan_id`), lalu facade memilih sumber `live` atau `dummy` yang diizinkan. Bukan `fw_users.meta.tenant_id`.
4. Tahun memakai tanggal kunci penilaian (cadangan tanggal dibuat). Jenis dan kata kunci nama/kode menyaring populasi. Predikat dihitung dari rata-rata `total_score` per penyedia.
5. Kartu predikat dan donut mengabaikan filter predikat supaya sebaran tetap utuh. Daftar, tren, indikator, dan tabel mengikuti predikat yang dipilih.
6. Batang jenis mengabaikan filter jenis. Antrean yang belum dikunci memakai tahun tanggal dibuat dan tidak memakai predikat, karena penilaian itu belum punya nilai final.
7. Klik penyedia atau penilaian membuka `contract-vendor-eval` lewat shell. Vue tidak memanggil API modul lain.

### Predikat

Hanya penilaian `finalized` dengan nilai terisi. Rata-rata per penyedia:

| Rata-rata | Label |
|-----------|-------|
| 81–100 | Sangat Baik |
| 71–80 | Baik |
| 61–70 | Cukup |
| 0–60 | Perlu Perbaikan |

### Lingkup

| Grup | Baris yang terlihat |
|------|---------------------|
| `developer`, `admin-sistem`, `tim-pengadaan`, `executive` | Seluruh tenant |
| `contract-owner` tanpa grup di atas | Penilaian pada kontrak yang `pic_user_id`-nya adalah pengguna login |
| Selain itu | Keadaan kosong dengan ajakan menghubungi administrator |

## Aktor

| `group_id` | Hak |
|------------|-----|
| `developer` | Semua action |
| `tim-pengadaan` | Semua action baca |
| `executive` | Semua action baca |
| `admin-sistem` | Semua action baca |
| `contract-owner` | Semua action baca, terbatas pada kontrak yang ditangani |
| `vendor` | Tidak mempunyai modul maupun action |

## Requirement yang Dicakup

- FSD-9.4 — rapor penyedia dan rekap lintas penilaian final
- FSD-10 — dashboard evaluasi penyedia untuk pembaca internal

## Tabel DB

### Ditulis

Tidak ada. Modul murni baca.

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor_performance_review` | `contract-vendor-eval` | Status, nilai, jenis, waktu kunci |
| `vendor_performance_scores` | `contract-vendor-eval` | Nilai per indikator |
| `vendor_performance_criterion` | `contract-vendor-eval` | Nama indikator |
| `vendor` | penyedia | Nama dan kode |
| `contract` | pelaksanaan | Judul, nomor, dan penanggung jawab kontrak |
| `fw_group_has_users` | framework | Menentukan lingkup tenant atau PIC |

Semua tabel transaksional di-scope `tenant_id`.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract-vendor-eval` | buka tab | `modulesStore.openModule` dengan `vendor_id` dan, bila ada, `contract_id` |
| `dashboard-vendor` | batas | Populasi, status, dan sebaran penyedia. Bukan peringkat kinerja |
| `vendor-dashboard` | batas | Beranda akun penyedia |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue, mengubah status penyedia atau penilaian.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada. Modul lain tidak memanggil action dashboard ini.

## Daftar option/action

| `action_id` | option | action | Deskripsi | Group | log |
|-------------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Opsi tahun, predikat, jenis, dan lingkup | enam grup aktor | 0 |
| `stats_summary` | `stats` | `summary` | Kartu, chart, daftar singkat, dan insight | enam grup aktor | 0 |
| `list_ranking` | `list` | `ranking` | Peringkat penyedia berhalaman | enam grup aktor | 0 |
| `user_jabatan_list` | `user_jabatan` | `list` | Penempatan jabatan aktif untuk konteks kerja / tenant konfigurasi | enam grup aktor | 0 |

## Event / Notifikasi

Tidak ada. Dashboard tidak menulis notifikasi atau audit.

## Dependensi Helper `_shared`

- `eprocRequestWorkContext.ts` — `resolveActorTenantId` + `userJabatanListForModule` (tenant dari organisasi/instansi jabatan aktif)
- `fwModuleHelpers.ts` — pagination dan escape pencarian
- `fwUserFacingErrors.ts` — pesan validasi yang ramah pengguna

Agregat query tinggal di folder modul ini.

## Sumber Data

Live adalah default. Dummy hanya tersedia saat server non-production dengan `FW_DASHBOARD_DUMMY_ENABLED=true`. UI hanya menawarkan dummy pada build non-production dengan flag Vite terkait. Payload live dan dummy memakai bentuk field yang sama, termasuk `data_source` dan `is_dummy`.

## Bukan Tanggung Jawab Modul Ini

- Mengisi, mengajukan, meninjau, atau mengunci penilaian
- Mengubah status penyedia, termasuk dari skor rendah
- Populasi, blacklist, KBLI, atau peta penyedia
- Beranda akun penyedia
- Menjadi laporan unduhan FSD-10.10
