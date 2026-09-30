# SPEC: vendor-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/05-vendor.md` |
| Requirement | Manajemen vendor — entry data penyedia (acuan: eproc-pid VendorEntry / PenyediaDataAdd) |

## Tujuan Modul

Form tambah/ubah **penyedia** sebagai tab penuh (rule 26). Tidak tampil di menu (`onmenu=0`, `onview=panel`); dibuka dari modul `vendor` lewat `useVendorEdit` → `openModule('vendor-edit', false, payload, true)`. Dipakai internal (admin master data, tim pengadaan, developer) dan akun `vendor` untuk datanya sendiri (dijaga `resolveTargetVendorId`).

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

Daftar, detail, verifikasi, blacklist, kinerja, helpdesk, pemberitahuan massal — modul `vendor`. Unggah berkas nyata, master wilayah/bank/bidang usaha, tab Tenaga Ahli/Peralatan/Pajak/Keuangan/Sertifikat — belum ada.
