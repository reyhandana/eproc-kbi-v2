# SPEC: stage-aanwijzing

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 170) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (Task 1 + gelombang A, tahap pertama) |
| Requirement | FSD-4.2 (tahap Aanwijzing), FSD-5.3 |

## Tujuan Modul
Menu sendiri untuk tahap **Aanwijzing**: daftar aanwijzing per paket dengan kolom aksi, lalu detail untuk menjadwalkan acara, memverifikasi kehadiran penyedia, menjawab pertanyaan, memfinalisasi tanya jawab, dan mengelola berita acara/materi. Satu modul melayani **panitia** (`tim-pengadaan`) dan **penyedia** (`vendor`, own-data).

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Semua aksi (jadwal, verifikasi, jawab, finalisasi, berkas; kehadiran/pertanyaan atas nama penyedia) |
| `vendor` | Own-data: hanya paket yang diikuti (`tender_undangan`); `data_list`, `list`, `get`, kirim kehadiran, tanya, unggah bukti kehadiran |

## Flow
1. **Daftar** (`aanwijzing_list`): satu baris = satu tahap `aanwijzing` pada paket yang sudah diumumkan (bukan draft/dibatalkan). Kartu ringkasan (belum dijadwalkan / dijadwalkan+berlangsung / selesai), filter tahun + status + cari (paket, kode, nomor BA, lokasi), urut server (whitelist), paginasi, export CSV. Penyedia hanya melihat paket yang ia ikuti dan sudah dijadwalkan.
2. **Detail** (`aanwijzing_get` per `paket_tahap_id`): tab Detail, Daftar Hadir, Forum, Finalisasi, Berkas.
3. Panitia: Atur/Ubah jadwal (boleh bila paket diumumkan dan aanwijzing belum selesai; nomor BA `AANW-{tahun}-{urut}` otomatis), verifikasi kehadiran (hadir/tidak hadir/ditolak + alasan), jawab, finalisasi butir, unggah/hapus berkas.
4. Penyedia: kirim kehadiran + bukti (menunggu verifikasi), ajukan pertanyaan (terkunci saat aanwijzing `selesai`).
5. Dibuka dari detail paket lewat tombol "Buka Aanwijzing" (tautan tahap, payload `paket_tahap_id` membuka detail langsung).

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia selalu dari `vendor_user` (klien tidak bisa memakai vendor lain).
- Penyedia hanya boleh membuka tahap paket yang diikutinya; unggah berkas penyedia hanya `untuk=bukti` dan disimpan di `/storage/vendor/{vendor_id}/`; `bukti_url` penyedia wajib di folder sendiri.
- Tulis kehadiran/pertanyaan ditolak bila aanwijzing `selesai`. HPS dan data penyedia lain tidak pernah dikirim ke penyedia.
- **Buka/tutup tahap tetap di modul `paket`** (state machine `paket_tahap`); modul ini tidak mengubah status tahap.

## Tabel DB
### Ditulis
`aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `aanwijzing_berkas`, `audit_log` (lewat `eprocAudit`).
> Dualitas: tabel yang sama masih ditulis tahap Aanwijzing di modul `paket` (`stages/aanwijzing`) dan `tender` (aksi lama), serta dibaca `paket-pekerjaan`. Semuanya memakai `_shared/eprocAanwijzingService.ts`; jangan asumsikan hanya modul ini yang menulis.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `tender_undangan`, `paket_vendor`, `vendor`, `vendor_detail`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `aanwijzing_list` | Daftar + ringkasan | idem |
| `aanwijzing_get` | Detail satu tahap | idem |
| `aanwijzing_upsert` (log) | Jadwalkan/ubah meeting aktif; setelah batal → insert baru | developer, tim-pengadaan |
| `aanwijzing_batal` (log) | Batalkan aktif (alasan wajib) → riwayat `dibatalkan` | developer, tim-pengadaan |
| `aanwijzing_presensi_set` (log) | Kirim kehadiran | developer, tim-pengadaan, vendor |
| `aanwijzing_presensi_verifikasi` (log) | Verifikasi | developer, tim-pengadaan |
| `aanwijzing_tanya_insert` | Pertanyaan | developer, tim-pengadaan, vendor |
| `aanwijzing_jawab` (log) | Jawaban | developer, tim-pengadaan |
| `aanwijzing_finalisasi_set` (log) | Finalisasi | developer, tim-pengadaan |
| `aanwijzing_berkas_upload` (log) | Berkas / bukti | developer, tim-pengadaan, vendor (bukti saja) |
| `aanwijzing_berkas_delete` (log) | Hapus berkas | developer, tim-pengadaan |

Registrasi + RBAC + tautan `md_tahap_module`: `docs/database/script/170_register_aanwijzing_module.sql`.
Batal + multi-baris per tahap: `docs/database/script/236_aanwijzing_batal_riwayat.sql` (unique parsial aktif; kolom `dibatalkan_*`).

## Event/Notifikasi
Verifikasi kehadiran dan jawaban → notifikasi ke PIC penyedia (non-kritis, `eprocNotify`, tautan modul `stage-aanwijzing`).

## Dependensi Helper `_shared`
`eprocAanwijzingService`, `eprocAanwijzingHelpers` (+tes), `eprocTahapContext` (+tes: tenant, aktor penyedia, own-data, audit, notifikasi), `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers` (`unwrapList`).

## Bukan Tanggung Jawab Modul Ini
Buka/tutup/lewati tahap dan urutan tahap (`paket`), undangan/apply (`tender`, `paket-pekerjaan`), tahap berikutnya (beauty contest, penawaran, dst. — modul terpisah menyusul sesuai plan 20).
