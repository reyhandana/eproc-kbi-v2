# SPEC: dashboard-vendor

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-25-dashboard-vendor-populasi.md` |
| Requirement | FSD-10 — statistik populasi penyedia |

## Tujuan Modul

`dashboard-vendor` adalah dashboard baca-saja untuk melihat populasi penyedia dalam satu tenant: status, klasifikasi usaha, lokasi, KBLI, kontrak, aktivitas, dan kinerja final. Modul ini ditujukan bagi staf pengadaan, pengelola master, pimpinan, serta administrator.

Beranda akun penyedia tetap menjadi tanggung jawab `vendor-dashboard`. Grup `vendor` tidak mempunyai akses modul maupun action `dashboard-vendor`.

## Flow

1. Pengguna membuka **Manajemen Penyedia** dari section `005;Dashboard`.
2. UI memanggil `data_list` untuk opsi filter, `stats_summary` untuk seluruh agregat, dan `list_vendor` untuk tabel berhalaman.
3. Handler mengotorisasi action, menyelesaikan `tenant_id` sesi, lalu facade memilih sumber `live` atau `dummy` yang diizinkan.
4. Filter nama/kode, status, klasifikasi, provinsi, tipe, dan periode diterapkan pada populasi. Tahun hanya menentukan seri tren pendaftaran.
5. Klik penyedia membuka modul staf `vendor` menggunakan deep-link shell yang sama dengan pola navigasi UI vendor saat ini (`vendor_id`, `from_module_id`).
6. Klik panel kinerja membuka `contract-vendor-eval`; Vue tidak memanggil API modul lain.

### Aturan statistik

- Total dan seluruh kartu status mengabaikan filter status, tetapi tetap mengikuti filter lain.
- Blacklist mencakup `vendor_status = 'blacklisted'` atau blacklist aktif yang periodenya meliputi hari ini.
- Predikat hanya memakai rata-rata `total_score` review berstatus `finalized`: 81–100 Sangat Baik, 71–80 Baik, 61–70 Cukup, dan 0–60 Perlu Perbaikan.
- Panel kinerja disembunyikan jika tidak ada review final dengan skor.
- Top kontrak dan transaksi mengabaikan kontrak `draft` dan `cancelled`.
- Marker sebaran hanya memakai pasangan latitude/longitude yang lengkap dan valid. Visual marker bersifat relatif, bukan peta geografis presisi.

## Aktor

| `group_id` | Hak |
|------------|-----|
| `developer` | Semua action |
| `tim-pengadaan` | Semua action baca |
| `admin-master-data` | Semua action baca |
| `executive` | Semua action baca |
| `admin-sistem` | Semua action baca |
| `vendor` | Tidak mempunyai modul maupun action |

## Tabel DB

### Ditulis

Tidak ada. Modul murni baca.

### Dibaca

| Tabel | Penggunaan |
|-------|------------|
| `vendor` | Populasi, status, tipe, klasifikasi, provinsi, koordinat, tanggal daftar |
| `vendor_detail` | Array KBLI penyedia |
| `vendor_blacklist` | Periode blacklist aktif |
| `vendor_riwayat` | Aktivitas terbaru |
| `vendor_performance_review` | Rata-rata skor review final |
| `contract` | Jumlah, nilai, dan tren kontrak penyedia |
| `md_kbli` | Nama bidang usaha dari kode KBLI |

Semua tabel transaksional di-scope dengan `tenant_id`. Join katalog mengikuti struktur tabel aktual; tidak menambahkan `tenant_id` pada katalog yang memang tidak memilikinya.

## Hubungan Modul

| Modul | Mekanisme |
|-------|-----------|
| `vendor` | Deep-link shell dengan `vendor_id`; tidak ada panggilan API lintas modul |
| `contract-vendor-eval` | Deep-link shell untuk daftar/penilaian kinerja |
| `vendor-dashboard` | Batas tanggung jawab: beranda own-data akun penyedia, tidak diubah modul ini |

Tidak ada impor handler atau komponen dari folder modul fitur lain.

## Option / Action

| `action_id` | option | action | Isi | Grup |
|-------------|--------|--------|-----|------|
| `data_list` | `data` | `list` | Opsi tahun, provinsi, status, klasifikasi, tipe, dan metadata sumber | Lima grup aktor |
| `stats_summary` | `stats` | `summary` | KPI, chart ApexCharts, peta relatif, KBLI, top kontrak/kinerja/transaksi, terbaru, aktivitas | Lima grup aktor |
| `list_vendor` | `list` | `vendor` | Daftar penyedia berhalaman dan urutan whitelist | Lima grup aktor |

Semua action `log=0`.

## Sumber Data

Live adalah default. Dummy hanya tersedia saat server non-production dengan `FW_DASHBOARD_DUMMY_ENABLED=true`; UI hanya menawarkan dummy pada build non-production dengan flag Vite terkait. Payload live dan dummy membawa `data_source` serta `is_dummy` dan menggunakan bentuk field yang sama.

## Notifikasi dan Audit

Tidak ada notifikasi atau mutasi audit karena dashboard hanya membaca data.

## Shared

- `eprocTenant.ts`: menyelesaikan tenant sesi.
- `fwModuleHelpers.ts`: pagination dan bentuk respons list.
- `fwUserFacingErrors.ts`: pesan validasi yang ramah pengguna.

## Bukan Tanggung Jawab

- Beranda, profil, dokumen, tender, atau kontrak milik akun penyedia yang login.
- Mengubah `vendor-dashboard`, first-load grup vendor, atau data bisnis.
- Mengelola master vendor maupun menginput penilaian kinerja.
- Menjadi peta geografis presisi atau geocoding.
