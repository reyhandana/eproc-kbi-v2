# Changelog: vendor

## 2026-11-02 — ajukan ulang saat diminta revisi

### Changed
- Penyedia yang sedang Proses Verifikasi dapat mengajukan kembali bila ada dokumen yang diminta revisi. Status tetap Proses Verifikasi. Berkas itu kembali menunggu tinjauan. Baris verifikasi baru tidak ditambahkan.

## 2026-11-02 — simpan tidak mengubah status

### Changed
- Perubahan identitas wajib, KBLI, atau pengurus oleh penyedia aktif tidak lagi langsung menjadi Proses Verifikasi. Status itu hanya berubah lewat Ajukan Verifikasi.

## 2026-10-31 — status onboarding terpisah dari proses verifikasi

### Changed
- Penyedia baru berstatus onboarding. Ajuan, revisi, dan penolakan memakai status pending (Proses Verifikasi) plus status pengajuan.
- Daftar Manajemen Vendor hanya menampilkan aktif, nonaktif, dan blacklist.

## 2026-10-31 — kelengkapan daftar membaca berkas

### Fixed
- Cincin kelengkapan di daftar penyedia memakai berkas yang tersimpan, termasuk tiga periode pajak dan keuangan. Sebelumnya persen hanya melihat isian profil sehingga laporan tidak menaikkan angka.

## 2026-10-31 — ajuan memakai mesin kelengkapan

### Changed
- Pengajuan verifikasi menolak bila unit onboarding yang berlaku belum terisi. Ambang persen aktivasi tidak dipakai pada ajuan.

## 2026-10-30 — detail pindah ke tab sendiri

### Changed

- Klik detail di Manajemen Vendor membuka modul `vendor-profile-view`, bukan layar di dalam modul yang sama.

### Removed

- Tampilan detail (`VendorDetailView`) di modul ini.

## 2026-10-30 — identitas satu slot kelengkapan

### Changed

- Bagian Identitas pada persen profil dihitung **1** (bukan 6 field). Slot terisi hanya bila nama, NPWP valid, kategori, email, telepon, dan bidang usaha terisi.
- Persen profil tetap jumlah slot terisi ÷ jumlah slot bagian yang berlaku.

## 2026-10-30 — kelengkapan berversi

### Changed

- Simpan dokumen membuat versi baru bila versi lama sudah disetujui, ditinjau, atau dirujuk. Perubahan dokumen tidak menurunkan penyedia aktif.
- Detail manajemen menampilkan status versi dan riwayat tinjauan tiap dokumen.
- Ajukan dari penyedia aktif hanya mengirim versi draf ke tinjauan, tanpa mengubah status penyedia.
- Tombol verifikasi kepatuhan membuka panel `vendor-compliance-edit`.
- Aktivasi pertama memakai ambang kelengkapan terverifikasi.

## 2026-10-29 — pending di daftar (compliance / drt_simple)

### Fixed

- `vendor_list` menyertakan penyedia **`pending`** bila model verifikasi `drt_simple` atau `compliance_review` (mis. PT Integra registrasi/admin) — sebelumnya hanya `active`/`deactivated`/`blacklisted` sehingga tidak bisa diverifikasi dari Manajemen Vendor.

### Changed

- Badge/filter **Menunggu Verifikasi** di daftar; `staged_onboarding` tetap antrian modul Onboarding Vendor saja.

## 2026-10-29 — kolom kelengkapan & pengadaan di daftar

### Added
- `vendor_list`: `kelengkapan_persen` (selaras `evaluateForm` profil), `pengadaan_diikuti` (total paket aktif yang sedang diikuti).
- Kolom tabel: cincin kelengkapan; angka tunggal pengadaan diikuti + ekspor CSV.

### Changed
- Pengadaan diikuti hanya menghitung paket berstatus aktif (`published` … `evaluasi`), bukan pemisahan selesai/berjalan.

## 2026-10-29 — avatar penyedia (logo / inisial)

### Added
- Komponen `VendorAvatar` di daftar dan hero detail: menampilkan `vendor_logo_url` bila ada, fallback inisial nama.

## 2026-10-28 — grup kepatuhan dihapus

### Changed

- Aksi `vendor_compliance_verify` tidak lagi menyebut grup `kepatuhan` (skrip `421`).

## 2026-10-28 — konteks jabatan (tenant internal)

### Changed
- Staf internal: `tenant_id` dari jabatan aktif (`user_jabatan_id` + action `user_jabatan_list`); portal penyedia tetap meta sesi (`eprocVendorService` dual-path).
- UI daftar/detail internal: picker jabatan + `withWorkContext` pada panggilan API.

## 2026-10-26 — daftar hitam pindah ke modul sendiri

### Changed
- Tombol Blacklist di detail membuka modul `vendor-blacklist` (jenis, alasan, bukti, cabut).
- Aksi `vendor_blacklist` tetap menulis baris; tanggal selesai kosong disimpan sebagai permanen bila kolom jenis sudah ada.

## 2026-10-23 — Manajemen hanya penyedia disetujui + usulan

### Changed
- `vendor_list` membatasi status ke `active` / `deactivated` / `blacklisted`; KPI/filter Nonaktif = `deactivated` saja.
- Tombol entry daftar → `vendor-usulan-edit` (label Usulkan Penyedia).
- Entry admin/`vendor-edit` boleh buat draft (`vendor_sumber=admin`) tetapi tidak tampil di manajemen sampai `active`.

## 2026-10-23 — status operasional vs status data

### Changed
- Badge, filter, dan KPI daftar/detail hanya menampilkan **status penyedia** operasional: Aktif / Nonaktif / Blacklist.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-05 — penyedia Aktif memperbarui data

### Changed
- Penyedia Aktif kini boleh mengubah datanya sendiri (kebijakan hibrid): data non-kritis langsung, data kritis → Draft + verifikasi ulang (`classifyActiveEdit`, `withVendorEditPolicy`); `assertVendorEditable(..., allowActiveOwn)`.
- Grup vendor memakai modul `penyedia-data`; `vendor` dicabut dari grup vendor (skrip 150).

## 2026-10-05 — registrasi vendor mandiri

### Added
- Email sama: ditolak (cek username + kolom email); akun mandiri yang belum pernah masuk & Draft → kirim ulang kredensial (jeda 10 menit, hanya via email).
- Tombol + dialog Registrasi Vendor di halaman login (Badan Usaha / Perorangan); rute publik `vendor-register-config` dan `register-vendor`; `vendorSelfRegister`; email kredensial (nodemailer); `generateVendorPassword`, `validateSelfRegistration`.

## 2026-10-05 — verifikasi per model

### Added
- Verifikasi sederhana: tombol Verifikasi / Tolak (alasan) di detail dan daftar.
- Review kepatuhan: aksi `vendor_compliance_verify` + dialog checklist; setuju → penyedia terverifikasi.
- Onboarding bertahap: `vendor_submit` memulai approval `vendor_onboarding`; timeline persetujuan di detail; modul `vendor-approval`.
- `vendor_list` → `summary.verification_model`; `vendor_get` → `verification_model`, `approval`.

### Changed
- `vendor_verify` kini hanya untuk model `drt_simple`; model lain mendapat pesan arahan.
- Verifikasi bertipe `correction` (dikembalikan) mengembalikan penyedia ke Draft dengan alasan tampil di detail.

## 2026-09-30 — standar UI baru + entry bertab (konsep eproc-pid)

### Added
- Form entry penyedia bertab di modul baru `vendor-edit` (Identitas, PIC, Alamat, NIB & KBLI, Izin & Dokumen, Akta, Manajerial, Pembayaran, Pengalaman).
- Aksi `vendor_submit` (ajukan verifikasi; cek kelengkapan: nama, NPWP valid, ≥1 PIC, dokumen NIB untuk badan usaha) dan `vendor_delete` (hapus draft).
- `vendor_list`: filter status/kategori/kata kunci (nama, kode, NPWP, email), urutan server (`sort_field`/`sort_order`, whitelist), `summary` (`status_counts`, `kategori_options`), `pic_nama`. `vendor_get`: menambah `alamat`, `pengurus`, `bank`, `pengalaman`, `editable`, `is_own_data`.
- Kode penyedia otomatis `VND-{urut}` per tenant; NPWP divalidasi 15/16 digit.
- Skrip `136_alter_vendor_entry.sql` (kolom baru `vendor`/`vendor_dokumen`, tabel `vendor_alamat`, `vendor_pengurus`, `vendor_bank`, `vendor_pengalaman`) dan `137_insert_vendor-edit_module.sql`.

### Changed
- Daftar dan detail memakai tampilan standar (rule 25): breadcrumb, 4 kartu ringkasan, filter + cari + Export CSV, tabel urut server, pil status berikon, paginasi bernomor; detail hero + kartu angka + kartu per tab + riwayat verifikasi/kinerja/helpdesk.
- Dialog verifikasi, blacklist, kinerja, tiket, dan pemberitahuan massal dipertahankan (AppModalDialog).
- Service/helper dipindah ke `_shared/eprocVendorService.ts` + `eprocVendorHelpers.ts`; `vendor.ts` hanya dispatch.
- Status yang boleh diubah: draft dan ditolak; aktif hanya role internal; menunggu verifikasi terkunci.

## 2026-09-08

### Added

- Chrome list/detail `EprocDomainCard` + `AppTable` (toolbar `AppTableSearchBar`, paginator di `#footer`).

### Changed

- UI list/detail: ganti shell `ev-shell` agar selaras pola Card `master-metode`. Tab anak, dialog, handler, dan RBAC tidak berubah.

## 2026-09-07

### Added
- Blast vendor (FSD-9.6): action `vendor_blast_send`, tabel `vendor_blast`, UI dialog, flag `blast_vendor_enabled`.

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-04 — Fix: rating 0–100 + UX minor

### Fixed

- DDL `034`: `vendor_rating_rata` → `NUMERIC(5,2)` (skor FSD-9.4 0–100).
- Helper: validasi skor indikator 0–100; `vendorHasPaketBerjalan` false bila `paket_status` belum ada.
- UI: `openDetail` error hanya `AppPageAlert`; setelah `vendor_insert` own-data → `loadList` (bukan openDetail paksa).

### Changed

- `SPEC.md` — dokumentasi `NUMERIC(5,2)` + rentang skor 0–100.

## 2026-09-04 — Plan 05 Task 2

### Added

- Handler `apps/mod/vendor/vendor.ts` — semua action plan; `vendor_insert` transaksi `fw_users` (hash `ctx.hashPassword`) + group `vendor` + `vendor` + `vendor_user`.
- `helpers.ts` — `resolveVendorId`, own-data gate, gate model verifikasi, kunci update paket berjalan.
- UI `vendor.vue` + CSS — list/detail shell, tab Dokumen / Verifikasi / Blacklist / Kinerja / Helpdesk.
- Tes unit `helpers.test.ts` (resolveVendorId, own-data, verification gate).

### Changed

- `SPEC.md` — status Implemented; keputusan MVP model non-`drt_simple` = pesan “belum aktif”; aturan kunci `paket` defensif.

## 2026-09-04 — Plan 05 Task 1

### Added

- `SPEC.md` — flow registrasi (trx `fw_users`+`vendor`+`vendor_user`), 3 model verifikasi, own-data, blacklist MVP direct, skor, helpdesk, hubungan usulan/paket, matriks action plan.
- Skrip `docs/database/script/034_create_vendor_tables.sql` — DDL 9 tabel domain vendor + constraint/index.
- Skrip `docs/database/script/035_insert_vendor_module.sql` — registrasi `fw_modules` / `fw_actions` + RBAC per action.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
