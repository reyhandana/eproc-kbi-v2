# SPEC: stage-beauty-contest

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 171) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang A, tahap kedua; pola sama dengan `aanwijzing`) |
| Requirement | FSD-4.2 (tahap Beauty Contest) |

> **Pembaruan 2026-10-23 — sesi per penyedia.** Satu sesi = satu penyedia; banyak sesi aktif per tahap (maks. 1 aktif per penyedia), sesi selesai/dibatalkan jadi riwayat (skrip `256`). Daftar di modul ini = **satu baris per sesi** (`beauty_contest_sesi_id`). Layar detail dan dialog jadwal/skor/verifikasi/berkas **dihapus** dari modul ini: panitia memakai `stage-beauty-contest-edit` (setup), `-process` (ruang kerja), `-ba` (berita acara .docx), `-view` (detail riwayat); penyedia tetap mengirim kehadiran dari daftar ini. Bagian Flow/Tabel di bawah yang menyebut "detail per `paket_tahap_id`" kini berlaku per sesi.

> **Bahan paparan (2026-10-23):** pada sesi **E-Beauty Contest** (metode `hybrid`) yang masih aktif, penyedia mengunggah/menghapus bahan paparan sendiri dari daftar ini (ikon *Bahan paparan*; action `beauty_contest_berkas_upload` jenis `paparan` + `beauty_contest_berkas_delete`, skrip `258`). Guard di server: sesi milik sendiri, metode `hybrid`, status dijadwalkan/berlangsung.

> **UI daftar panitia (2026-10-23):** `BcListView` tidak lagi menampilkan cabang UI penyedia (kehadiran, paparan, chat dari daftar). Daftar ini ditujukan tampilan panitia; filter data penyedia tetap di server bila grup `vendor` membuka modul.

## Tujuan Modul
Menu sendiri untuk tahap **Beauty Contest**: daftar sesi per paket dengan kolom aksi, lalu detail untuk menjadwalkan sesi presentasi, memverifikasi kehadiran penyedia, mengisi penilaian, dan mengelola berita acara. Satu modul melayani **panitia** (`tim-pengadaan`) dan **penyedia** (`vendor`, own-data).

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Semua aksi (jadwal, verifikasi, skor, berkas; kehadiran atas nama penyedia) |
| `vendor` | Own-data: hanya paket yang diikuti (`tender_undangan`) dan sesi yang sudah dijadwalkan; kirim kehadiran + bukti. **Tidak** melihat skor dan catatan penilaian |

## Flow
1. **Daftar** (`beauty_contest_list`): satu baris = satu tahap `beauty_contest` pada paket (bukan draft pada sisi daftar penyedia). Kartu ringkasan per status, filter tahun + status + cari (paket, kode, nomor sesi), urut server (whitelist), paginasi, export CSV. Penyedia hanya melihat paket yang diikuti dan sudah dijadwalkan.
2. **Detail** (`beauty_contest_get` per `paket_tahap_id`): tab Detail, Daftar Hadir (+ penilaian), Berita Acara.
3. Panitia: Atur/Ubah jadwal (boleh bila paket diumumkan dan sesi belum selesai; nomor `BC-{tahun}-{urut}` otomatis), verifikasi kehadiran, isi skor/catatan/slot presentasi, unggah/hapus berkas.
4. Penyedia: kirim kehadiran + bukti (menunggu verifikasi); terkunci saat sesi `selesai`.
5. Dibuka dari detail paket lewat tombol "Buka Beauty Contest" (payload `paket_tahap_id` membuka detail langsung).

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia selalu dari `vendor_user`.
- Penyedia hanya boleh membuka tahap paket yang diikutinya; unggah berkas penyedia hanya `untuk=bukti`, disimpan di `/storage/vendor/{vendor_id}/`; `bukti_url` penyedia wajib di folder sendiri; skor/catatan penyedia dikosongkan pada respons.
- **Buka/tutup tahap tetap di modul `paket`**; modul ini tidak mengubah `paket_tahap`.

## Tabel DB
### Ditulis
`beauty_contest_sesi`, `beauty_contest` (baris per penyedia: kehadiran + skor), `beauty_contest_berkas`, `audit_log`.
> Dualitas: tabel yang sama masih ditulis tahap Beauty Contest di `paket` (`stages/beauty_contest`) dan `tender` (aksi lama `beauty_contest_*`), serta dibaca `paket-pekerjaan`. Logika bersama: `_shared/eprocBeautyContestService.ts`.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `tender_undangan`, `paket_vendor`, `vendor`, `vendor_detail`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `beauty_contest_list` | Daftar + ringkasan | idem |
| `beauty_contest_get` | Detail satu tahap | idem |
| `beauty_contest_upsert` (log) | Jadwalkan/ubah | developer, tim-pengadaan |
| `beauty_contest_presensi_set` (log) | Kirim kehadiran | developer, tim-pengadaan, vendor |
| `beauty_contest_presensi_verifikasi` (log) | Verifikasi | developer, tim-pengadaan |
| `beauty_contest_skor_set` (log) | Penilaian | developer, tim-pengadaan |
| `beauty_contest_berkas_upload` (log) | Berkas / bukti | developer, tim-pengadaan, vendor (bukti saja) |
| `beauty_contest_berkas_delete` (log) | Hapus berkas | developer, tim-pengadaan |

Registrasi + RBAC + tautan `md_tahap_module`: `docs/database/script/171_register_beauty_contest_module.sql`.

## Event/Notifikasi
Verifikasi kehadiran → notifikasi ke PIC penyedia (non-kritis, tautan modul `stage-beauty-contest`).

## Dependensi Helper `_shared`
`eprocBeautyContestService`, `eprocBeautyContestHelpers` (+tes), `eprocAanwijzingHelpers` (enum metode/presensi/berkas, parser waktu), `eprocTahapContext`, `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Buka/tutup/lewati tahap dan urutan tahap (`paket`), undangan/apply, evaluasi dan penetapan pemenang.
