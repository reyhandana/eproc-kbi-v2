# CHANGELOG: stage-aanwijzing-ba

## 2026-10-23 — tandai selesai wajib (tatap muka/daring)

### Changed
- Berita acara tatap muka/daring tidak lagi muncul hanya karena jadwal terlewat. Sesi harus **ditandai selesai** (tombol di kertas kerja / ruang). E-Aanwijzing tetap: setelah **Tutup Sesi**.

## 2026-10-23 — syarat sesi selesai untuk semua metode

### Changed
- Berita acara hanya dapat dibuat setelah sesi selesai: E-Aanwijzing = sesi ditutup; tatap muka/daring = status selesai atau waktu akhir jadwal terlewat (`isSesiSelesai`).

## 2026-10-22 — modul baru

### Added
- Modul `stage-aanwijzing-ba` (dialog) untuk menyusun berita acara aanwijzing; dokumen **.docx** dibuat otomatis dan disimpan sebagai berkas `berita_acara`.
- E-Aanwijzing: menyortir tanya-jawab forum (butir terpilih jadi final) setelah sesi ditutup; peserta otomatis.
- Offline/online: form tempat, pembahasan, tanya-jawab, kesimpulan; admin menandai kehadiran penyedia.
- Action `ba_get` / `ba_simpan`, tabel `aanwijzing_ba` (skrip 251), tes `ba.test.ts` (ZIP/CRC/docx, validasi input).
- Composable web `useStageAanwijzingBa`; event `fw:aanwijzing-ba-saved`.
