# SPEC: stage-aanwijzing-view

| Field | Nilai |
|-------|-------|
| Status | Implemented (butuh skrip 253) |
| Requirement | FSD-4.2 (tahap Aanwijzing) |

## Tujuan Modul
Detail **hanya baca** satu sesi aanwijzing, dibuka sebagai **modal** dari kartu **Riwayat Aanwijzing** di kertas kerja (`procurement-process`, tab tahap Aanwijzing). Setelah tahap ditutup, kartu Setup hilang dan sesi hanya dapat dilihat lewat modul ini.

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Melihat detail sesi |

## Flow
1. Tahap Aanwijzing ditutup → ringkasan tahap tidak lagi punya meeting aktif; semua meeting masuk Riwayat (status aktif ditampilkan sebagai *Selesai*).
2. Tombol **Lihat** pada item riwayat → `useStageAanwijzingView().openStageAanwijzingView({ aanwijzing_id, … })` → modal.
3. Isi modal: **Informasi** (nomor, metode, lokasi/tautan, PIC, keterangan, catatan, alasan batal), **Jadwal dan Aktual** (jadwal rencana, tahap dibuka/ditutup, sesi E-Aanwijzing beserta durasi/pelaku), **Undangan** (penyedia diundang), **Peserta Hadir** (+ hitung menunggu/tidak hadir), di kolom kiri; kolom kanan = **pratinjau dokumen** langsung (iframe PDF) + tombol Buka / unduh `.docx`. Dialog dibuka lebar (`min(88rem, 96vw)`).

## Tabel DB
### Ditulis
Tidak ada.
### Dibaca
`aanwijzing`, `aanwijzing_sesi`, `aanwijzing_presensi`, `aanwijzing_ba`, `aanwijzing_berkas`, `paket`, `paket_tahap`, `paket_tim`, `tender_undangan`, `paket_vendor`, `vendor`, `vendor_detail`, `fw_users`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan |
| `view_get` | Detail sesi (`aanwijzing_id`) | developer, tim-pengadaan |

Registrasi + RBAC: `docs/database/script/253_stage_aanwijzing_view_module.sql`.

## Catatan
- Pratinjau dokumen saat ini **simulasi**: PDF contoh statis (`apps/web/static/sample/berita-acara-simulasi.pdf`) di iframe; belum mengonversi `.docx` berita acara sebenarnya ke PDF. Ganti `PREVIEW_PDF_URL` di `stage-aanwijzing-view.vue` bila PDF asli tersedia.
- Modul tidak menulis data dan tidak memanggil modul lain; hanya dibuka dari modul induk lewat composable.
