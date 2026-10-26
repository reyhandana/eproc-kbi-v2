# SPEC: dashboard-procurement

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-25-dashboard-procurement-tender.md` |
| Requirement | FSD-10.1–10.9; PRD §5 (dashboard & pending approval); Tech Spec §4 |

## Tujuan Modul

Menyediakan dashboard **portofolio paket (tender)** untuk memantau volume, nilai, metode, tahap berjalan, status proses, status publikasi, dan periode kegiatan tim pengadaan. Halaman yang sama menampilkan **Pending Approval** lintas dokumen bagi pengguna yang sedang login.

Semua agregat dan opsi filter dihitung oleh handler `dashboard-procurement` melalui pembacaan tabel domain. Modul ini read-only dan tidak memanggil handler modul lain dari Vue. Pola header / section title / filter dialog mengikuti **`dashboard-vendor`** (selaras `dashboard-eksekutif`).

## Flow

1. Pengguna membuka modul dan `data_list` mengembalikan opsi filter tahun, organisasi, status paket, tahap berjalan, jenis pengadaan, publish, PIC, dan metode.
2. UI meminta `stats_summary` untuk kartu metode, highlight, chart, dan insight berdasarkan filter aktif.
3. `list_monitoring` mengembalikan daftar kegiatan pengadaan berhalaman dengan filter dan pengurutan server-side.
4. Toggle **PIC saya** memaksa filter `paket.paket_pic_user_id` sama dengan `user_id` pengguna login.
5. `dash_pending_approval` memuat tugas dengan `approval_tugas_status = 'menunggu'` untuk pengguna login.
6. Klik paket membuka layar paket terkait; klik tugas approval membuka deep-link berdasarkan tipe dokumen tanpa memanggil API modul lain.
7. Sumber data memakai live secara default; dummy hanya tersedia sesuai konfigurasi sumber dashboard.

### Status / state

Modul bersifat read-only dan tidak mengubah status dokumen. Definisi kelompok yang ditampilkan:

- **Sudah publish:** `paket_detail.paket_tanggal_publish IS NOT NULL`.
- **Belum publish:** `paket_detail.paket_tanggal_publish IS NULL`.
- **Gagal:** `paket.paket_status` bernilai `dibatalkan` atau `tender_ulang`.
- **Sedang berjalan:** `paket.paket_status` bernilai `published`, `berjalan`, atau `evaluasi`.
- **Tahap berjalan:** baris `paket_tahap` dengan `paket_tahap_status = 'ongoing'`.
- **Pending Approval:** `approval_tugas.approval_tugas_status = 'menunggu'` untuk pengguna login.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh untuk pengembangan dan verifikasi |
| `tim-pengadaan` | Memantau portofolio tender dan Pending Approval miliknya |
| `tim-pemeriksa` | Membaca monitoring tender dan Pending Approval miliknya |
| `admin-sistem` | Membaca seluruh ringkasan operasional dan Pending Approval miliknya |
| `admin-master-data` | Membaca monitoring untuk verifikasi konsistensi referensi |
| `executive` | Akses baca ke monitoring tender dan Pending Approval miliknya |

## Requirement yang Dicakup

- FSD-10.1–10.8 — dashboard operasional portofolio paket pengadaan
- FSD-10.9 — Pending Approval lintas dokumen
- PRD §5 — monitoring tender bagi tim pengadaan
- Tech Spec §4 — dispatcher modul, RBAC per action, dan akses data read-only

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| — | Tidak ada; modul hanya membaca data dan registrasi action berada di tabel framework |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket` | `paket` | Judul, kode, tahun, status, pagu, HPS, metode, organisasi, dan PIC |
| `paket_detail` | `paket` | Periode kegiatan dan tanggal publish |
| `paket_tahap` | `paket` | Menentukan tahap dengan status `ongoing` |
| `md_metode` | master data | Label dan agregat metode pengadaan |
| `md_tahap` | master data | Label tahap pengadaan berjalan |
| `organisasi` | master data | Filter dan nama organisasi |
| `fw_users` | FW | Nama PIC dan pencocokan pengguna login |
| `approval_tugas` | approval bersama | Tugas persetujuan berstatus menunggu milik pengguna |
| `approval_instance` | approval bersama | Identitas dan tipe dokumen sumber tugas |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket` / layar proses pengadaan | baca dan navigasi | Knex ke tabel paket; klik baris membuka layar paket sesuai status |
| Modul master data | baca | Knex ke tabel referensi untuk filter dan label |
| Modul sumber approval | navigasi UI | Deep-link berdasarkan `approval_instance_tipe_dokumen` |

Tidak boleh: impor handler modul lain atau memanggil `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada; seluruh action hanya melayani UI `dashboard-procurement` |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Opsi filter monitoring tender | semua aktor di atas | 0 |
| `stats_summary` | `stats` | `summary` | Kartu, highlight, chart, dan insight portofolio paket | semua aktor di atas | 0 |
| `list_monitoring` | `list` | `monitoring` | Daftar kegiatan pengadaan berhalaman | semua aktor di atas | 0 |
| `dash_procurement` | `dash` | `procurement` | Alias payload `stats_summary` selama satu rilis | semua aktor di atas | 0 |
| `dash_pending_approval` | `dash` | `pending_approval` | Tugas persetujuan menunggu milik pengguna login | semua aktor di atas | 0 |

### Filter dan pengurutan

- Filter: tahun (default tahun berjalan), organisasi, status paket, tahap `ongoing`, jenis pengadaan, metode, status publish, PIC, rentang `paket_detail.paket_tanggal_mulai`, dan pencarian.
- Pencarian mencakup judul paket, kode paket, nama organisasi, nama metode, dan nama PIC.
- Toggle **PIC saya** mengabaikan PIC pilihan klien dan memakai `user_id` pengguna login.
- Whitelist urutan: `paket_tanggal_mulai`, `paket_judul`, `organisasi_nama`, `metode_nama`, `paket_pagu`, `tahap_nama`, dan `paket_status`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada; modul hanya membaca antrean notifikasi/persetujuan yang sudah tersedia |

## Dependensi Helper `_shared`

- `eprocTenant` — resolusi tenant untuk query domain.
- `fwModuleHelpers` — respons daftar berhalaman.
- `fwUserFacingErrors` — pesan kesalahan yang aman bagi pengguna.

## Bukan Tanggung Jawab Modul Ini

- Dashboard strategis lintas domain milik `dashboard-eksekutif`.
- Dashboard permintaan dan perencanaan milik `dashboard-permintaan`.
- Mutasi paket, tahap, approval, atau dokumen sumber.
- Dashboard welcome Framework (`dashboard`), laporan, formula evaluasi, dan stage engine.
