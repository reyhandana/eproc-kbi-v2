# CHANGELOG: stage-aanwijzing-edit

## 2026-11-10 — dialog tanpa kartu bertumpuk

### Changed
- Badan dan footer dialog aanwijzing tidak lagi kotak di dalam dialog.

## 2026-10-23 — setup terkunci setelah sesi dimulai

### Changed
- `aanwijzing_save` menolak perubahan setup meeting aktif yang sudah dimulai (sesi dibuka / status berlangsung).

## 2026-10-22 — Simpan menutup dialog

### Changed
- **Simpan** menyimpan jadwal, mengunggah bahan antrean, lalu menutup dialog (event `fw:aanwijzing-saved` tetap dikirim). Bila unggah bahan gagal, dialog tetap terbuka agar bisa diulang.

## 2026-10-22 — dropzone PrimeVue

### Changed
- Unggah bahan memakai `FileUpload` bawaan PrimeVue (mode advanced, custom upload, multi berkas, maks. 10 MB) menggantikan `AppFileDropzone`. Jadwal sudah ada → unggah otomatis; belum → berkas tertahan di daftar FileUpload dan diunggah saat Simpan.

## 2026-10-22 — dropzone bahan langsung aktif

### Changed
- Dropzone bahan selalu tampil; bila jadwal belum tersimpan, berkas masuk antrean dan diunggah otomatis saat **Simpan** (setelah jadwal punya ID). Jadwal yang sudah ada: unggah langsung.
- Pesan «Belum ada jadwal» dan «Simpan jadwal dulu…» dihapus.

## 2026-10-22 — rapikan form setup

### Changed
- Tata letak datar: tidak ada kartu di dalam kartu (judul bagian + garis pemisah saja).
- Metode pelaksanaan berupa kotak pilihan (Onsite / Online / E-Aanwijzing), bukan dropdown.
- PIC dipilih dari tim pengadaan paket (`paket_tim` peran `pengadaan`); `aanwijzing_get` mengembalikan `tim_pengadaan[]`.
- `aanwijzingUpsert`: status meeting aktif dipertahankan bila form tidak mengirim status.

### Removed
- Field «Status acara» di form (meeting baru otomatis `dijadwalkan`).

## 2026-10-22 — hapus checklist dari form setup

### Removed
- Blok «Checklist tahap» (info panduan) di `AanwijzingEditForm` — checklist hanya saat penutupan tahap di `procurement-process`.

## 2026-10-22 — link / map / bahan

### Added
- Field tautan meet (online), lokasi + Maps URL (offline).
- Unggah bahan `materi` setelah jadwal tersimpan (tampil di process).
- Skrip `237_aanwijzing_link_map.sql`.

## 2026-10-22 — batal + buat baru (riwayat)

### Added
- Action `aanwijzing_batal`; `aanwijzing_get` mengembalikan `riwayat[]`.
- `aanwijzing_save` setelah batal membuat baris meeting baru (riwayat tidak ditimpa).

### Changed
- Skrip `236_aanwijzing_batal_riwayat.sql` (unique parsial aktif + kolom batal).

## 2026-10-22 — buka sebagai modal

### Changed
- Setup dibuka lewat shell modal framework (`asModal`), bukan tab panel; Simpan menutup modal.

## 2026-10-22 — modul awal

### Added
- Modul form setup Aanwijzing (`stage-aanwijzing-edit`): get + save jadwal/metode/lokasi/PIC.
- Composable `useStageAanwijzingEdit`.
- Skrip `234_insert_stage-aanwijzing-edit_module.sql`.
- Konfigurasi label Onsite / Online / E-Aanwijzing di `_shared/eprocAanwijzingStageConfig.js`.
