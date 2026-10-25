# SPEC: stage-aanwijzing

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 170) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (Task 1 + gelombang A, tahap pertama) |
| Requirement | FSD-4.2 (tahap Aanwijzing), FSD-5.3 |

> **UI daftar panitia (2026-10-23):** `AanwijzingListView` tidak membedakan peran di UI; teks keadaan kosong dan aksi mengikuti panitia. Filter own-data penyedia tetap di server bila grup `vendor` membuka modul.

## Tujuan Modul
Menu sendiri untuk tahap **Aanwijzing**: **daftar** aanwijzing per paket dengan kolom aksi. Tampilan detail dihapus (2026-10-22): pekerjaan tulis dilakukan di kertas kerja `procurement-process`, form setup `stage-aanwijzing-edit` (dialog), ruang `stage-aanwijzing-process`, dan berita acara `stage-aanwijzing-ba`.

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Melihat daftar; membuka kertas kerja; mengatur jadwal (bila punya akses `stage-aanwijzing-edit`) |
| `vendor` | `data_list`, `aanwijzing_list` (own-data: paket yang diikuti, sudah dijadwalkan) |

## Flow
1. **Daftar** (`aanwijzing_list`): satu baris = satu tahap `aanwijzing` pada paket yang sudah diumumkan (bukan draft/dibatalkan). Kartu ringkasan, filter tahun + status + cari (paket, kode, nomor BA, lokasi), urut server (whitelist), paginasi, export CSV. Penyedia hanya melihat paket yang ia ikuti dan sudah dijadwalkan.
2. Judul paket / ikon mata / menu **Buka kertas kerja** → membuka `procurement-process` untuk paket.
3. Ikon pensil / menu **Atur/Ubah jadwal** → dialog `stage-aanwijzing-edit` (aktif bila paket diumumkan dan aanwijzing belum selesai); daftar dimuat ulang lewat event `fw:aanwijzing-saved`.

### Aturan server
- RBAC per action; `vendor_id` penyedia selalu dari `vendor_user`.
- Buka/tutup tahap tetap di modul `paket` (state machine `paket_tahap`); modul ini hanya membaca.

## Tabel DB
### Ditulis
Tidak ada.
### Dibaca
`aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `paket`, `paket_tahap`, `md_tahap`, `tender_undangan`, `paket_vendor`, `vendor`, `vendor_user`.
> Layanan `_shared/eprocAanwijzingService.ts` tetap dipakai modul lain (edit, process, ba, procurement-process, tahap di `paket`).

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `aanwijzing_list` | Daftar + ringkasan | idem |

Action detail lama (`aanwijzing_get/upsert/batal/presensi_*/tanya_insert/jawab/finalisasi_set/berkas_*`) dicabut dari modul ini: `docs/database/script/252_stage_aanwijzing_hapus_action_detail.sql` (hapus registrasi RBAC).
Registrasi awal: `170_register_aanwijzing_module.sql`; rename id modul: `242_rename_procurement_stage_module_ids.sql`.

## Event/Notifikasi
Verifikasi kehadiran dan jawaban → notifikasi ke PIC penyedia (non-kritis, `eprocNotify`, tautan modul `stage-aanwijzing`).

## Dependensi Helper `_shared`
`eprocAanwijzingService`, `eprocAanwijzingHelpers` (+tes), `eprocTahapContext` (+tes: tenant, aktor penyedia, own-data, audit, notifikasi), `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers` (`unwrapList`).

## Bukan Tanggung Jawab Modul Ini
Buka/tutup/lewati tahap dan urutan tahap (`paket`), undangan/apply (`tender`, `paket-pekerjaan`), tahap berikutnya (beauty contest, penawaran, dst. — modul terpisah menyusul sesuai plan 20).
