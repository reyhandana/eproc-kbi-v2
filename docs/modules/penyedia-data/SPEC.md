# SPEC: penyedia-data

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Acuan | eproc-pid `PenyediaData` (portal profil penyedia) |

## Tujuan Modul

Satu-satunya pintu masuk **penyedia (grup `vendor`)** untuk melihat dan memperbarui profil perusahaannya sendiri; menggantikan "Manajemen Vendor" di menu grup vendor (tetap untuk staf). Pengeditan dilakukan di `vendor-edit` (tab per langkah) yang dibuka dari modul ini.

## Flow

1. Layar: header (nama, kode, status, tipe/NPWP, kelengkapan, dokumen, PIC) + pesan status + **sidebar langkah** (Ringkasan Profil · Identitas · Alamat · NIB & KBLI · Izin & Dokumen · Akta · Manajerial · Pembayaran · Pengalaman · PIC; perorangan menyembunyikan NIB/Akta/Manajerial) + panel baca per langkah dengan tombol lihat berkas.
2. **Ringkasan Profil**: persen kelengkapan, checklist per langkah (n/m, item kosong, tombol *Lengkapi*), kebijakan perubahan data, timeline persetujuan onboarding (bila ada).
3. **Ubah / Lengkapi** → membuka `vendor-edit` pada tab langkah itu (`initial_tab`); setelah simpan, event `fw:vendor-saved` memuat ulang profil.
4. **Ajukan Verifikasi / Ajukan Kembali** (`penyedia_submit` = `vendor_submit`) untuk status Draft/Ditolak, mengikuti model verifikasi aktif (DRT sederhana, review kepatuhan, onboarding bertahap).

## Kebijakan edit penyedia Aktif (hibrid)

| Area | Perlakuan |
|------|-----------|
| Kontak/identitas non-kritis, alamat, PIC, rekening, pengalaman, berkas logo/KOP | Langsung tersimpan, tetap **Aktif** |
| Nama, NPWP, tipe, nama/alamat NPWP, PKP, KBLI, dokumen NIB/izin/akta, manajerial, berkas dokumen/lampiran | Status kembali ke **Draft** (riwayat `verifikasi_ulang`, audit, notifikasi tim pengadaan); perlu **Ajukan Kembali** |
| Pending / Blacklist / Nonaktif | Terkunci; paket berjalan tetap mengunci semua perubahan |

Penegakan di server: `classifyActiveEdit`, `withVendorEditPolicy` (data anak) dan pemeriksaan nilai lama/baru di `vendorUpdate`. Staf internal tidak terpengaruh. `vendor-edit` menampilkan peringatan + konfirmasi sebelum mengubah data legalitas bagi penyedia Aktif.

## Daftar option/action

`data_list`, `penyedia_get` (bundel `vendorGet` + `kelengkapan`, `verifikasi_terakhir`, `alasan_koreksi`, `perlu_verifikasi_ulang`, `boleh_ubah`, `boleh_ajukan`), `penyedia_submit`, `penyedia_tiket_create`. Grup: **hanya `vendor`** (modul tidak tampil di grup lain). Skrip: `150_insert_penyedia_data_module.sql` (juga mencabut `vendor` dari grup vendor).

## Dependensi Helper `_shared`

`eprocVendorService.ts` (`penyediaProfil`, `withVendorEditPolicy`), `eprocVendorFormRules.ts` (kelengkapan bersama), `eprocVendorHelpers.ts` (kebijakan).

## Bukan Tanggung Jawab Modul Ini

Form entry (`vendor-edit`), verifikasi oleh staf (`vendor`), approval bertahap (`vendor-approval`). Peta lokasi dan antrian permintaan perubahan berversi belum ada.
