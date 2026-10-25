# CHANGELOG: stage-beauty-contest-ba

## 2026-10-23 — syarat sesi selesai

### Changed
- Berita acara hanya dapat dibuat setelah sesi ditandai selesai (`sesi_status = selesai`). Server menolak sesi yang masih berlangsung.

## 2026-10-23 — modul baru

### Added
- Dialog berita acara beauty contest per sesi; dokumen **.docx** otomatis disimpan sebagai berkas `berita_acara`.
- Action `ba_get` / `ba_simpan`, tabel `beauty_contest_ba` (skrip 256), tes `ba.test.ts`; composable `useStageBeautyContestBa`.
