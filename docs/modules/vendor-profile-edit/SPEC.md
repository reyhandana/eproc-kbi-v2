# SPEC: vendor-profile-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Form tab penuh profil penyedia. Untuk perorangan, tanda kantor pusat, alamat gudang, dan PIC disembunyikan, unggahan wajah berlabel Foto, dan tab KTP adalah satu formulir (bukan daftar tambah). Foto dan logo tidak menampilkan isian tautan: zona seret hanya muncul bila gambar kosong, gambar dipotong persegi (1:1) sebelum diunggah, dan dihapus lewat tanda silang pada thumbnail. Dokumen kelengkapan memilih jenis dari katalog aktif. Jenis yang tidak berulang hanya satu entri; mengubahnya menyimpan versi baru tanpa menurunkan penyedia yang sudah aktif. NPWP tetap di identitas dan tidak menambah slot kedua. Panel, pengajuan, dan aktivasi memakai `evaluateOnboarding`: penyebut mengikuti `berlaku_tipe` dan `is_onboarding_required`. Izin usaha wajib minimal satu; izin tambahan yang belum disetujui menahan verifikasi dan aktivasi. Pajak dan keuangan badan berbagi kolam 3 bulan `YYYY-MM`. Draf menuntut nama. Pindah tab tidak ditahan unit yang belum lengkap.

## Flow

1. Dibuka `mode=edit` dengan `vendor_id` (penyedia: data sendiri; staf: penyedia yang dipilih). Opsional `initial_tab` (dan `nav_at`) memindahkan strip tab, termasuk bila form penyedia yang sama sudah terbuka.
2. Akun penyedia menyimpan lewat aksi `vendor_*`. Bila akun itu juga punya `staff_update`, form tetap memakai jalur penyedia. **Simpan Draft** menulis tab aktif tanpa validasi kelengkapan, tetapi nomor yang terisi tetap harus benar (NIB 13 digit, KTP 16 digit). **Simpan & Lanjutkan** menolak isian yang salah, menyimpan, lalu pindah tab. Keduanya tidak mengubah status dan tidak mengirim pengajuan. **Ajukan Verifikasi** muncul di tab mana pun bila kelengkapan lengkap. Tombol itu nonaktif bila tidak ada draf yang belum diajukan dan tidak ada perubahan data penting (nama, NPWP, tipe, PKP, KBLI, NIB, KTP, izin, akta, atau pengurus) yang sudah disimpan, atau bila masih ada isian yang belum disimpan. Dialog konfirmasi menampilkan ringkasan perubahan sebelum pengajuan dikirim. **Batal** menanyakan konfirmasi bila masih ada isian atau unggahan sesi yang belum disimpan, lalu mereset data baru sesi itu. Staf memakai **Selesai** untuk menutup tanpa pengajuan.
3. Tim pengadaan / admin menyimpan lewat aksi `staff_*` → data langsung berlaku, versi dan riwayat tetap ditulis (`save_mode=langsung`). UI memilih jalur ini bila akun punya `staff_update`.
4. Setelah simpan, event `fw:vendor-profile-saved` menyegarkan `vendor-profile`. Dibuka juga dari Manajemen Vendor (`useVendorEdit` → modul ini).
5. Modul ini tidak menuntut penempatan jabatan. Akun penyedia tidak punya `user_jabatan_id`; instansi diambil dari data penyedia.

### Status / state

Simpan Draft dan Simpan & Lanjutkan tidak mengubah status, termasuk saat identitas wajib atau pengurus diubah. Status Proses Verifikasi hanya lewat `vendor_submit` (tombol Ajukan Verifikasi). Suntingan `staff_*` juga tidak menurunkan status. `vendor_submit` menaikkan versi dokumen ke peninjauan.

Pengecualian saat status sudah Proses Verifikasi dan ada dokumen `revision_required`: penyedia boleh mengubah hanya berkas itu (bukan identitas, alamat, PIC, KBLI, atau baris yang sudah disetujui). Simpan tetap tidak mengubah status. Ajukan Verifikasi mengembalikan berkas itu ke antrean tinjauan tanpa menambah baris verifikasi baru.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Kedua jalur (`vendor_*` dan `staff_*`) |
| `vendor` | Hanya `vendor_*` (data sendiri, lewat tinjauan) |
| `tim-pengadaan`, `admin-master-data`, `admin-sistem` | `staff_*` + baca (`vendor_get`, `data_list`, picklist KBLI) |

## Requirement yang Dicakup

- Form data perusahaan + dokumen kualifikasi penyedia.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor`, `vendor_detail`, `vendor_dokumen`, `vendor_pengurus`, `vendor_alamat`, `vendor_bank`, `vendor_pengalaman` | Simpan bagian profil dan kelengkapan |

### Dibaca

Tabel yang sama, plus `fw_users` untuk PIC, `md_kbli` untuk picklist.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor` | dibuka dari Manajemen Vendor | `useVendorEdit` membuka modul ini |
| `vendor-profile` | dibuka dari / kembali | event window |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka form | `developer`, `vendor` | 0 |
| `vendor_get` | `vendor` | `get` | Muat data | `developer`, `vendor` | 0 |
| `vendor_update` | `vendor` | `update` | Simpan identitas / KBLI | `developer`, `vendor` | 1 |
| `vendor_alamat_save` | `vendor_alamat` | `save` | Simpan alamat | `developer`, `vendor` | 1 |
| `vendor_pic_*` | `vendor_pic` | insert, update, delete | PIC | `developer`, `vendor` | 1 |
| `vendor_dokumen_*` | `vendor_dokumen` | insert, update, delete | Dokumen kelengkapan | `developer`, `vendor` | 1 |
| `vendor_pengurus_*` | `vendor_pengurus` | insert, update, delete | Manajerial | `developer`, `vendor` | 1 |
| `vendor_bank_*` | `vendor_bank` | insert, update, delete | Rekening | `developer`, `vendor` | 1 |
| `vendor_pengalaman_*` | `vendor_pengalaman` | insert, update, delete | Pengalaman | `developer`, `vendor` | 1 |
| `vendor_kbli_picklist` | `vendor` | `kbli_picklist` | Cari KBLI | `developer`, `vendor` | 0 |
| `vendor_file_upload` | `vendor` | `file_upload` | Unggah berkas (tinjauan) | `developer`, `vendor` | 1 |
| `vendor_submit` | `vendor` | `submit` | Ajukan peninjauan setelah kelengkapan data lengkap | `developer`, `vendor` | 1 |
| `staff_insert` | `staff` | `insert` | Buat draft (langsung) | `developer`, `tim-pengadaan`, `admin-master-data`, `admin-sistem` | 1 |
| `staff_update` | `staff` | `update` | Simpan identitas (langsung) | sama | 1 |
| `staff_alamat_save` | `staff_alamat` | `save` | Alamat (langsung) | sama | 1 |
| `staff_pic_*` | `staff_pic` | insert, update, delete | PIC (langsung) | sama | 1 |
| `staff_dokumen_*` | `staff_dokumen` | insert, update, delete | Dokumen versi langsung disetujui | sama | 1 |
| `staff_pengurus_*` | `staff_pengurus` | insert, update, delete | Manajerial (langsung) | sama | 1 |
| `staff_bank_*` | `staff_bank` | insert, update, delete | Rekening (langsung) | sama | 1 |
| `staff_pengalaman_*` | `staff_pengalaman` | insert, update, delete | Pengalaman (langsung) | sama | 1 |
| `staff_file_upload` | `staff` | `file_upload` | Unggah berkas (langsung) | sama | 1 |

## Event / Notifikasi

`fw:vendor-profile-saved` di window browser.

## Dependensi Helper `_shared`

- `eprocVendorService`, `eprocVendorFormRules`

## Bukan Tanggung Jawab Modul Ini

- Persetujuan staf (`vendor-approval`).
