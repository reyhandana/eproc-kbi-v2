# SPEC: vendor-edit

| Field | Nilai |
|-------|-------|
| Status | Diganti `vendor-profile-edit` (2026-10-30) |
| Plan | `docs/plans/05-vendor.md` |
| Requirement | Manajemen vendor — entry data penyedia (acuan: eproc-pid VendorEntry / PenyediaDataAdd) |

## Tujuan Modul

Form tambah/ubah **penyedia** sebagai tab penuh (rule 26) untuk **melengkapi data** (dokumen, PIC berakun, bank, dll.). Tidak tampil di menu (`onmenu=0`, `onview=panel`); dibuka dari detail Manajemen Vendor atau Data Penyedia lewat `useVendorEdit`. **Usulan baru dari unit** memakai modul terpisah `vendor-usulan-edit` (tombol Usulkan di Manajemen Vendor).

Logika domain di `_shared/eprocVendorService.ts`.

## Flow

1. Daftar/detail `vendor` memanggil `openVendorCreate()` / `openVendorEdit(row)`; payload `{ mode, vendor_id?, title }`.
2. Tab **Identitas** (+ **Alamat**) disimpan bersama: `vendor_insert` (draft, kode otomatis) / `vendor_update`, lalu `vendor_alamat_save`.
3. Tab lain aktif setelah `vendor_id` ada: **PIC** (`vendor_pic_*`, membuat akun grup `vendor`), **NIB & KBLI** / **Izin & Dokumen** / **Akta** (`vendor_dokumen_*` dengan `vendor_dokumen_kategori`; KBLI disimpan di `vendor_detail.vendor_kbli`), **Manajerial** (`vendor_pengurus_*`), **Pembayaran** (`vendor_bank_*`), **Pengalaman** (`vendor_pengalaman_*`). Setiap baris tersimpan langsung.
4. **Simpan Draft**: validasi minimal (nama; NPWP bila diisi harus 15/16 digit), tetap di form. **Simpan & Lanjutkan**: + NPWP, kategori, alamat kantor → tutup tab → tab `vendor` terbuka di detail (event `fw:vendor-saved`).
5. Pengajuan verifikasi dilakukan dari detail (Proses Lanjutan → `vendor_submit`).

### Status / state

Boleh diubah: `draft`, `rejected`; `active` hanya role internal; `pending` (menunggu verifikasi), `blacklisted`, `deactivated` terkunci. Tambahan: server menolak ubah bila vendor punya paket `berjalan`/`evaluasi`.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh (wajib) |
| `admin-master-data`, `tim-pengadaan` | Entry data penyedia |
| `vendor` | Melengkapi data sendiri (own-data) |

## Tabel DB

Ditulis: `vendor`, `vendor_detail`, `vendor_alamat`, `vendor_user` (+ `fw_users`, `fw_group_has_users` untuk PIC), `vendor_dokumen`, `vendor_pengurus`, `vendor_bank`, `vendor_pengalaman`, `vendor_riwayat`. Dibaca: `md_kbli` (picklist).

## Daftar option/action

| action_id | Deskripsi | log |
|-----------|-----------|-----|
| `data_list` | Buka form | 0 |
| `vendor_get` | Muat penyedia + anak per tab | 0 |
| `vendor_insert` / `vendor_update` | Buat draft / ubah identitas | 1 |
| `vendor_alamat_save` | Simpan alamat kantor/gudang | 1 |
| `vendor_pic_insert` / `_update` / `_delete` | PIC | 1 |
| `vendor_dokumen_insert` / `_update` / `_delete` | NIB, izin, akta | 1 |
| `vendor_pengurus_*`, `vendor_bank_*`, `vendor_pengalaman_*` | Manajerial, rekening, pengalaman | 1 |
| `vendor_kbli_picklist` | Cari KBLI | 0 |

Semua untuk `developer`, `admin-master-data`, `tim-pengadaan`, `vendor` (skrip `137`).

## Event

`fw:vendor-saved` setelah simpan (dibaca modul `vendor`).

## Dependensi Helper `_shared`

`eprocVendorService.ts`, `eprocVendorHelpers.ts` (`isValidNpwp`, `assertVendorEditable`, …), `eprocMdHelpers.ts` (`unwrapList`).

## Bukan Tanggung Jawab Modul Ini

Daftar, detail, verifikasi, blacklist, kinerja, helpdesk, pemberitahuan massal — modul `vendor`. Pairing admin lintas vendor (tautkan user existing ke banyak vendor) — modul `vendor-user`. Unggah berkas nyata, master wilayah/bank/bidang usaha, tab Tenaga Ahli/Peralatan/Pajak/Keuangan/Sertifikat — belum ada.

## Unggah berkas (2026-10-05)

Isian berkas (NIB, izin, akta, lampiran pengurus, logo, KOP surat) kini punya tombol **Unggah** di samping kolom tautan (tautan manual tetap bisa). Aksi `vendor_file_upload` (multipart via `moduleWithFiles`): hanya untuk penyedia yang boleh diubah dan sudah tersimpan sebagai draft; PDF/gambar/Word/Excel maks. 10 MB, isi berkas dicek terhadap ekstensi, logo/KOP wajib gambar. Berkas disimpan di disk publik `vendor/{vendor_id}/{tujuan}_{waktu}_{acak}.{ext}` dan URL `/storage/…` diisi ke form. Catatan: `/storage` disajikan publik — nama acak mencegah tebakan, tetapi bukan kontrol akses. Skrip RBAC: `149_insert_vendor_file_upload_action.sql`.

## Dialog input standar (2026-10-05)

Dialog baris (NIB, izin, akta, pengurus, rekening, pengalaman, PIC) memakai komponen global `AppFormDialog` (header putih + badge Data Baru/Ubah Data, kartu Informasi, kartu Dokumen Pendukung dengan `AppFileDropzone`, panel Ringkasan Data: kelengkapan, ringkasan isian, status validasi, info) — standar semua modal input, lihat skill `fw-form-dialog-standard` dan rule `27_addon_dialog-input-standar`. Galat tampil di dalam dialog. Isian NIB: petunjuk 13 digit (non-blokir).
