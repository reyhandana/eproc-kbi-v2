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

1. Pengguna membuka **Dashboard Penyedia** dari section `005;Dashboard`.
2. UI memanggil `data_list` untuk opsi filter, `stats_summary` untuk seluruh agregat, dan `list_vendor` untuk 10 penyedia terdaftar paling baru.
3. Handler mengotorisasi action, menyelesaikan tenant konfigurasi dari jabatan aktif (`resolveActorTenantId` + `user_jabatan_id`), lalu facade memilih sumber `live` atau `dummy` yang diizinkan. Bukan `fw_users.meta.tenant_id`.
4. Status, klasifikasi, provinsi, tipe, periode terdaftar, dan tahun tren dipilih lewat dialog Filter di samping tombol muat ulang. Tahun hanya menentukan seri registrasi dan aktivasi.
5. Klik penyedia — dari peta atau daftar — membuka modul staf `vendor` memakai deep-link shell (`vendor_id`, `from_module_id`). Vue tidak memanggil API modul lain.

### Aturan statistik

- Total dan seluruh kartu status mengabaikan filter status, tetapi tetap mengikuti filter lain. Chart di bawah peta mengikuti filter widget, termasuk status.
- Blacklist mencakup `vendor_status = 'blacklisted'` atau blacklist aktif yang periodenya meliputi hari ini.
- Predikat hanya memakai rata-rata `total_score` review berstatus `finalized`: 81–100 Sangat Baik, 71–80 Baik, 61–70 Cukup, dan 0–60 Perlu Perbaikan. Predikat tampil pada popup peta, bukan sebagai panel terpisah.
- Top kontrak, kinerja, dan top transaksi tidak ditampilkan. Agregatnya boleh tetap ada di payload.
- Marker peta hanya memakai pasangan latitude/longitude yang lengkap dan valid. Peta memakai Leaflet dan ubin OpenStreetMap; tidak ada geocoding.
- Garis aktivasi pada tren adalah jumlah penyedia yang terdaftar pada bulan itu dan saat ini berstatus `active`. Bukan skor kinerja.
- Di bawah kartu ringkasan ada tiga perhatian yang mengikuti filter ringkasan (mengabaikan filter status): berkas yang berakhir dalam 90 hari, penyedia berstatus menunggu pemeriksaan, dan penyedia draf yang keputusan verifikasi terakhirnya adalah perbaikan.
- Kelengkapan dokumen membandingkan NIB, NPWP, akta, rekening, dan KBLI terhadap populasi filter. Bentuk badan dibaca dari tipe dan awalan nama (PT, CV, koperasi, firma, perorangan, sisanya badan usaha). Kanal mengikuti `vendor_sumber`: registrasi tampil sebagai Mandiri (Portal), usulan sebagai Usulan unit, dan admin sebagai Input Admin. Migrasi hanya muncul bila nilai itu tersimpan.
- Dokumen akan berakhir memakai `vendor_dokumen_berlaku_sampai` dalam 0–90 hari, dikelompokkan dari jenis dokumen. Usia antrean memakai penyedia `draft` atau `pending`, dihitung dari tanggal pendaftaran.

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
| `vendor` | Populasi, status, tipe, klasifikasi, provinsi, koordinat, tanggal daftar, kategori, sumber pendaftaran |
| `vendor_detail` | NIB, akta, rekening, dan array KBLI penyedia |
| `vendor_dokumen` | Kelengkapan dan masa berlaku dokumen |
| `vendor_bank` | Rekening yang sudah dicatat |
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
| `vendor-dashboard` | Batas tanggung jawab: beranda own-data akun penyedia, tidak diubah modul ini |

Tidak ada impor handler atau komponen dari folder modul fitur lain.

## Option / Action

| `action_id` | option | action | Isi | Grup |
|-------------|--------|--------|-----|------|
| `data_list` | `data` | `list` | Opsi tahun, provinsi, status, klasifikasi, tipe, dan metadata sumber | Lima grup aktor |
| `stats_summary` | `stats` | `summary` | KPI, chart ApexCharts (klasifikasi, status, tren registrasi+aktivasi, kelengkapan dokumen, bidang, badan, kanal, masa berlaku, antrean), peta Leaflet, KBLI. Field terbaru, aktivitas, kontrak, kinerja, dan transaksi tetap ada di payload tetapi tidak ditampilkan. | Lima grup aktor |
| `list_vendor` | `list` | `vendor` | Sepuluh penyedia dengan tanggal daftar paling baru, mengikuti filter aktif | Lima grup aktor |
| `user_jabatan_list` | `user_jabatan` | `list` | Penempatan jabatan aktif untuk konteks kerja / tenant konfigurasi | Lima grup aktor |

Semua action `log=0`.

## Sumber Data

Live adalah default. Dummy hanya tersedia saat server non-production dengan `FW_DASHBOARD_DUMMY_ENABLED=true`; UI hanya menawarkan dummy pada build non-production dengan flag Vite terkait. Payload live dan dummy membawa `data_source` serta `is_dummy` dan menggunakan bentuk field yang sama.

## Notifikasi dan Audit

Tidak ada notifikasi atau mutasi audit karena dashboard hanya membaca data.

## Shared

- `eprocRequestWorkContext.ts`: `resolveActorTenantId` + `userJabatanListForModule` (tenant dari organisasi/instansi jabatan aktif).
- `fwModuleHelpers.ts`: pagination dan bentuk respons list.
- `fwUserFacingErrors.ts`: pesan validasi yang ramah pengguna.

## Bukan Tanggung Jawab

- Beranda, profil, dokumen, tender, atau kontrak milik akun penyedia yang login.
- Mengubah `vendor-dashboard`, first-load grup vendor, atau data bisnis.
- Mengelola master vendor maupun menginput penilaian kinerja.
- Geocoding alamat penyedia yang belum punya koordinat.
