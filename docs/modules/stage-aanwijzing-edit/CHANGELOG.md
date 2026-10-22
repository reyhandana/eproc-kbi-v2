# CHANGELOG: stage-aanwijzing-edit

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
