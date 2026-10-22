# Changelog: stage-aanwijzing-view

## 2026-10-23 — dialog lebih lebar, dua kolom + pratinjau PDF

### Changed
- Lebar dialog `min(88rem, 96vw)`; tata letak dua kolom: kiri data sesi (informasi, jadwal/aktual, undangan, peserta hadir), kanan pratinjau dokumen langsung (iframe PDF) dengan tombol Buka dan Unduh (.docx).
- Pratinjau memakai PDF contoh `apps/web/static/sample/berita-acara-simulasi.pdf` (simulasi; belum PDF berita acara sebenarnya).

### Removed
- Komponen `BaPreview.vue` (pratinjau HTML berita acara) diganti pratinjau PDF.

## 2026-10-22 — modul baru

### Added
- Modal detail sesi aanwijzing (hanya baca): informasi, jadwal, aktual (tahap + sesi), undangan, peserta hadir, pratinjau berita acara + unduh `.docx`.
- Action `view_get`; skrip registrasi `253_stage_aanwijzing_view_module.sql`.
