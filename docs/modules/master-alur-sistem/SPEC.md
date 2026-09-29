# SPEC: master-alur-sistem

| Field | Nilai |
|-------|-------|
| Status | Implementasi (dikonsumsi `eprocApproval` sejak 2026-09-29) |
| Plan | `/home/rezanialwi/.claude/plans/eager-mixing-nautilus.md` (port dari modul PHP `MasterAlurSistem`, repo `eproc-pid`) |
| Requirement | Master workflow: alur, langkah berjenjang, alur bawaan per jenis dokumen |

## Tujuan Modul

Admin mengelola **alur (workflow)** berjenjang: header alur, **langkah** berurutan (siapa yang mengerjakan dan apa yang terjadi sesudahnya), dan **jenis dokumen** yang memakai alur, termasuk penanda **alur bawaan**. Alur dibaca `eprocApproval.startApproval` (lihat Hubungan): flag alur = tipe dokumen approval, rentang nilai menentukan alur mana yang dipakai.

## Flow

1. Admin membuka modul (`alur_list`) dan menyaring alur menurut instansi, flag, atau kata kunci.
2. Admin menambah/mengubah alur: nama, keterangan, instansi (kosong = semua instansi), flag (array bebas), aktif, isi penerima otomatis, dan jenis dokumen pemakai (+ bawaan).
3. Admin memilih satu alur → panel kanan menampilkan langkahnya; menambah/mengubah/menghapus langkah dan mengubah urutan (naik/turun lalu **Simpan urutan**).
4. Admin dapat **menyalin** alur (header + langkah + pemakai jenis dokumen; penanda bawaan tidak ikut disalin).
5. Menghapus alur ikut menghapus langkah dan pilihan jenis dokumennya (CASCADE).

### Aturan langkah

| Tipe (`alur_step`) | Penerima wajib |
|--------------------|----------------|
| `Level`, `All Level` | `organisasi_level_id` |
| `Organisasi` | `organisasi_id` |
| `Jabatan` | `jabatan_id` |
| `Pilihan` | `pilihan_flag` (kode pilihan pengguna) |

Referensi selain yang sesuai tipe selalu di-NULL-kan (server dan CHECK DB). `alur_aksi`: `next` (lanjut), `finish` (selesai), `loop` (ulangi). Sifat langkah: `approval`, `edit_all`, `tembusan`, `sign` (0/1). Deskripsi tugas minimal 3 karakter. Urutan `alur_level_sort` unik per alur (DEFERRABLE) dan rapat 1..n.

### Rentang nilai (skrip 119)

`alur_nilai_min` (inklusif) dan `alur_nilai_max` (eksklusif), opsional; kosong = tanpa batas. Beberapa alur per flag dan instansi boleh berbeda rentang (mis. <50 jt dua level, ≥50 jt empat level); rentang alur aktif yang bertabrakan untuk flag + instansi yang sama ditolak. Salinan alur tidak membawa rentang.

### Pemakaian di persetujuan

Langkah `tembusan` bukan tugas; `finish` memotong langkah berikutnya; `Pilihan` dan aksi `loop` belum didukung dan menyebabkan pengajuan ditolak dengan pesan pengguna. Approver langkah: `Jabatan` = pemegang jabatan, `Organisasi` = kepala unit, `Level`/`All Level` = kepala unit di level itu pada rantai induk unit pemohon; langkah yang jatuh ke pemohon sendiri dilewati.

### Alur bawaan

Satu alur bawaan per (`jenis_dokumen_id`, `alur_flag`, instansi; instansi NULL = semua instansi), dijaga unique index parsial. Menandai bawaan pada alur baru mencabut bawaan alur lain untuk kombinasi yang sama.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `admin-master-data` | Aktor utama: CRUD alur & langkah |
| `admin-sistem` | Akses penuh |

## Tabel DB

### Ditulis (milik modul ini) — skrip `117_create_md_alur_tables.sql`

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_alur` (`alur`) | Header alur; `alur_flag` JSONB array; `instansi_id` NULL = semua instansi | `tenant_id` |
| `md_alur_level` (`alurLevel`) | Langkah berurutan + referensi penerima + sifat + aksi | `tenant_id` |
| `md_alur_jenis_dokumen` (`alurJenisDokumen`) | Jenis dokumen pemakai alur per flag + `as_default` | `tenant_id` |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `instansi` | struktur organisasi | Picklist + FK instansi alur |
| `organisasi_level`, `organisasi`, `jabatan`, `instansi_level` | struktur organisasi | Picklist penerima langkah + label |
| `md_jenis_dokumen`, `md_jenis_dokumen_flag` | `master-jenis-dokumen` | Picklist jenis dokumen + saran flag |
| `audit_log` | framework | Jejak audit opsional |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-organisasi`, `master-level`, `master-instansi` | baca tabelnya | Query Knex dari handler sendiri (tanpa impor handler) |
| `master-jenis-dokumen` | baca tabelnya | Picklist jenis dokumen |
| `eprocApproval` (`_shared/eprocAlurResolver.ts`) | membaca `md_alur*` | Alur aktif dengan `alur_flag` = tipe dokumen (`request`, `prinsip`, `anggaran`, `bast`, `negosiasi_ba`) dipilih menurut instansi + rentang nilai; tanpa alur cocok → fallback `approval_matrix` |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada; konsumsi alur oleh modul lain lewat tabel domain di handler masing-masing |

## Daftar option/action

Semua action diberikan ke `developer`, `admin-master-data`, `admin-sistem`.

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `alur_list` | `alur` | `list` | Daftar alur (paginasi, filter instansi/flag/kata kunci; + rentang nilai) | 0 |
| `alur_insert` | `alur` | `insert` | Tambah alur + pemakai jenis dokumen | 1 |
| `alur_update` | `alur` | `update` | Ubah alur + sinkron jenis dokumen | 1 |
| `alur_delete` | `alur` | `delete` | Hapus alur (cascade) | 1 |
| `alur_copy` | `alur` | `copy` | Salin alur + langkah | 1 |
| `level_list` | `level` | `list` | Langkah satu alur | 0 |
| `level_insert` | `level` | `insert` | Tambah langkah (urutan terakhir) | 1 |
| `level_update` | `level` | `update` | Ubah langkah | 1 |
| `level_delete` | `level` | `delete` | Hapus langkah + renumber | 1 |
| `level_reorder` | `level` | `reorder` | Simpan urutan (daftar id `urutan`) | 1 |
| `picklist_instansi` | `picklist` | `instansi` | Pilihan instansi | 0 |
| `picklist_jenis_dokumen` | `picklist` | `jenis_dokumen` | Pilihan jenis dokumen | 0 |
| `picklist_organisasi_level` | `picklist` | `organisasi_level` | Pilihan level | 0 |
| `picklist_organisasi` | `picklist` | `organisasi` | Pilihan unit | 0 |
| `picklist_jabatan` | `picklist` | `jabatan` | Pilihan jabatan | 0 |
| `picklist_flag` | `picklist` | `flag` | Flag yang sudah dipakai | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

`eprocMdHelpers` (`MD_TABLE`, validator, deteksi error Postgres), `eprocTenant`, `eprocStruktur` (`STR_TABLE`), `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`. Helper validasi lokal: `apps/mod/master-alur-sistem/alur-helpers.ts`.

## Perbedaan dari modul PHP asal

- Referensi penerima memakai UUID (`organisasi_level_id`, `organisasi_id`, `jabatan_id`) bukan kode/`level_sort`.
- Flag alur bebas + relasi ke `md_jenis_dokumen` (bukan `surat-masuk/surat-keluar`).
- Perbaikan: urutan memakai parameter ter-binding, referensi tak relevan dikosongkan, bawaan alur "semua instansi" konsisten, salin alur lengkap, validasi di server.
- Tidak dicakup: simulasi disposisi, disposisi dua arah (`getCurAlurLevel`, `getAlurNext`), `ref_pilihan_user` (pilihan pengguna hanya menyimpan kode), notifikasi penerima tembusan.

## Bukan Tanggung Jawab Modul Ini

- Menjalankan/menelusuri alur pada dokumen (persetujuan, disposisi) — modul transaksi dan `eprocApproval`.
- Master struktur organisasi, jenis dokumen, instansi.
