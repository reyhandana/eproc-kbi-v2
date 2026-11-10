# CHANGELOG: stage-beauty-contest-edit

## 2026-11-10 — dialog tanpa kartu bertumpuk

### Changed
- Badan dan footer dialog beauty contest tidak lagi kotak di dalam dialog.

## 2026-10-23 — jadwal ulang sesi selesai

### Changed
- Penyedia boleh dijadwalkan lagi selama tahap belum ditutup (sesi lama selesai atau dibatalkan; tidak boleh dua sesi aktif sekaligus).

## 2026-10-23 — metode E-Beauty Contest, bahan paparan, lampiran

### Changed
- Metode **Hybrid** diganti **E-Beauty Contest** (kode DB tetap `hybrid`, seperti E-Aanwijzing): berlangsung di sistem, tanpa lokasi/tautan meet.
- "Bahan Beauty Contest" diganti **Lampiran** (jenis berkas `lampiran`; data lama `materi` tetap terbaca sebagai lampiran).

### Added
- Jenis berkas `paparan`: pada sesi E-Beauty Contest yang masih aktif, **penyedia mengunggah/menghapus bahan paparan** sendiri (daftar Beauty Contest → ikon *Bahan paparan*; dialog `BcPaparanDialog`); panitia melihatnya di ruang kerja (*Bahan Paparan Penyedia*) dan detail riwayat.
- Skrip `258_beauty_contest_vendor_hapus_paparan.sql` (grup `vendor` boleh `beauty_contest_berkas_delete`; server membatasi ke paparan miliknya, E-Beauty Contest, sesi aktif).

## 2026-10-23 — penyedia terpilih otomatis

### Added
- Payload opsional `vendor_id`: penyedia langsung terpilih di form sesi baru (dari tombol Jadwalkan Sesi di kertas kerja).

## 2026-10-23 — modul baru

### Added
- Modul `stage-beauty-contest-edit` (dialog): setup sesi beauty contest **per penyedia** — penyedia, metode Onsite/Online/Hybrid, jadwal, lokasi/peta/tautan meet, PIC dari tim pengadaan, bahan.
- Action `beauty_contest_get` / `_save` / `_berkas_upload` / `_berkas_delete`; composable `useStageBeautyContestEdit`; event `fw:beauty-contest-saved`.
