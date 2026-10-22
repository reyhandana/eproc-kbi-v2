# SPEC: stage-masa-sanggah

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 172) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang A, tahap ketiga; pola sama dengan `aanwijzing` dan `beauty-contest`) |
| Requirement | FSD-4.2 (tahap Masa Sanggah) |

## Tujuan Modul
Menu sendiri untuk tahap **Masa Sanggah**: daftar masa sanggah per paket (status masa, jumlah sanggah, sanggah belum diputuskan) dengan kolom aksi, lalu detail untuk mencatat/mengajukan sanggah, mengelola dokumen pendukung, dan memutuskan sanggah. Satu modul melayani **panitia** (`tim-pengadaan`) dan **penyedia** (`vendor`, own-data).

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, catat sanggah atas nama penyedia, tinjau, dokumen, putuskan (termasuk opsi membatalkan penetapan pemenang) |
| `vendor` | Own-data: hanya paket yang diikuti dan sanggah miliknya; ajukan sanggah (peserta pengadaan, satu aktif), tambah/hapus dokumen selama masa berjalan dan belum diputuskan |

## Flow
1. **Daftar** (`masa_sanggah_list`): satu baris = satu tahap `masa_sanggah` pada paket diumumkan. Kartu ringkasan (total paket, masa berjalan, sanggah belum diputuskan, selesai), filter tahun + status tahap + cari (paket, kode), urut server (whitelist), paginasi, export CSV. Penyedia hanya melihat paket yang diikuti (tahap sudah dimulai) dan hitungan sanggah miliknya.
2. **Detail** (`masa_sanggah_get` per `paket_tahap_id`): panitia melihat seluruh sanggah + hitungan status; penyedia melihat sanggah sendiri berikut dokumen dan keputusan.
3. Panitia: Catat sanggah (hanya saat tahap `ongoing` dan penyedia adalah peserta), Tinjau (`detail`: identitas penyedia, alasan, dokumen), tambah/hapus dokumen, Putuskan (diproses/diterima/ditolak; diterima/ditolak wajib keterangan; opsi batalkan penetapan bila belum ada kontrak). Penyedia diberi tahu.
4. Penyedia: Ajukan (alasan wajib), unggah/hapus dokumen sampai diputuskan.
5. Dibuka dari detail paket lewat "Buka Masa Sanggah" (payload `paket_tahap_id` membuka detail langsung).

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia selalu dari `vendor_user`; penyedia wajib terdaftar pada paket (`tender_undangan`) untuk membuka detail.
- `ajukan` hanya aktor penyedia; pengajuan/penambahan dokumen hanya saat tahap `ongoing`; sanggah yang sudah diterima/ditolak terkunci; dokumen penyedia disimpan di `/storage/vendor/{vendor_id}/`.
- Peserta = penyedia dengan `evaluasi_hasil` atau `negosiasi` pada paket.
- **Buka/tutup tahap tetap di modul `paket`** (tutup tahap hanya memberi catatan bila masih ada sanggah terbuka).

## Tabel DB
### Ditulis
`sanggah`, `sanggah_dokumen`, `penetapan` (dibatalkan saat sanggah diterima + opsi), `audit_log`.
> Dualitas: tabel yang sama juga ditulis `evaluasi` (aksi sanggah lama) dan tahap Masa Sanggah di `paket`; dibaca `paket-pekerjaan`. Logika bersama: `_shared/eprocSanggahService.ts`.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `tender_undangan`, `evaluasi_hasil`, `negosiasi`, `kontrak`, `vendor`, `vendor_detail`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `masa_sanggah_list` | Daftar + ringkasan | idem |
| `masa_sanggah_get` | Detail satu paket | idem |
| `masa_sanggah_detail` | Tinjau satu sanggah | developer, tim-pengadaan |
| `masa_sanggah_catat` (log) | Catat atas nama penyedia | developer, tim-pengadaan |
| `masa_sanggah_ajukan` (log) | Ajukan sanggah | vendor |
| `masa_sanggah_dokumen_upload` (log) | Unggah dokumen | developer, tim-pengadaan, vendor (milik sendiri) |
| `masa_sanggah_dokumen_delete` (log) | Hapus dokumen | developer, tim-pengadaan, vendor (milik sendiri) |
| `masa_sanggah_putuskan` (log) | Putuskan | developer, tim-pengadaan |

Registrasi + RBAC + tautan `md_tahap_module`: `docs/database/script/172_register_masa_sanggah_module.sql`.

## Event/Notifikasi
Sanggah diajukan penyedia → notifikasi ke PIC paket; keputusan diterima/ditolak → notifikasi ke penyedia (non-kritis, tautan modul `stage-masa-sanggah`).

## Dependensi Helper `_shared`
`eprocSanggahService`, `eprocSanggahHelpers` (+tes), `eprocTahapContext`, `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Buka/tutup/lewati tahap dan urutan tahap (`paket`), penetapan pemenang ulang (`penetapan`), evaluasi.
