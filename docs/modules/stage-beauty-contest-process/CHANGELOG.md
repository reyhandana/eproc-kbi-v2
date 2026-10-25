# CHANGELOG: stage-beauty-contest-process

## 2026-10-23 — berita acara setelah sesi selesai

### Changed
- Tombol **Berita Acara** hanya tampil setelah sesi ditandai selesai (`Selesaikan Sesi`). Sesi `berlangsung` tidak lagi dapat menyusun BA.

## 2026-10-23 — chatroom E-Beauty Contest

### Added
- **Chatroom** pada sesi E-Beauty Contest (gaya E-Aanwijzing): bubble WhatsApp, avatar, tanya (penyedia) / **Balas** + pesan bebas (panitia), chip *Sesi dimulai/selesai*, indikator online, realtime + poll cadangan. Aktif saat sesi `berlangsung`; terkunci sebelum dimulai dan setelah selesai.
- **Penyedia dapat membuka ruang sesi** (ikon di daftar `stage-beauty-contest`); hanya sesi miliknya. Data internal panitia (catatan sesi, berita acara, skor/penilaian, peserta lain) disaring server dan panel penilaian disembunyikan.
- Tabel `beauty_contest_pesan`; action `chat_tanya`, `chat_jawab`, `chat_pesan`, `presence_ping` (skrip `259_beauty_contest_chatroom.sql`).
- Berkas modul: `chat-service.ts`, `chat-rules.ts` (+ tes), `presence.ts` (+ tes), `components/ChatPanel.vue`, `components/ChatAvatar.vue`.

### Changed
- `beauty_contest_get` mengembalikan juga `pesan`, `chat`, `online`, `saya`.
- `beauty_contest_mulai` / `_selesai` memberi tahu peserta online di ruang (event realtime).
- Layout ruang kerja E-Beauty Contest menjadi dua kolom (info kiri, chat kanan); metode lain tetap satu kolom.
- Poll/realtime tidak menimpa isian form penilaian yang sedang diketik.

## 2026-10-23 — metode E-Beauty Contest, bahan paparan, lampiran

### Changed
- Metode **Hybrid** diganti **E-Beauty Contest** (kode DB tetap `hybrid`, seperti E-Aanwijzing): berlangsung di sistem, tanpa lokasi/tautan meet.
- "Bahan Beauty Contest" diganti **Lampiran** (jenis berkas `lampiran`; data lama `materi` tetap terbaca sebagai lampiran).

### Added
- Jenis berkas `paparan`: pada sesi E-Beauty Contest yang masih aktif, **penyedia mengunggah/menghapus bahan paparan** sendiri (daftar Beauty Contest → ikon *Bahan paparan*; dialog `BcPaparanDialog`); panitia melihatnya di ruang kerja (*Bahan Paparan Penyedia*) dan detail riwayat.
- Skrip `258_beauty_contest_vendor_hapus_paparan.sql` (grup `vendor` boleh `beauty_contest_berkas_delete`; server membatasi ke paparan miliknya, E-Beauty Contest, sesi aktif).

## 2026-10-23 — modul baru

### Added
- Ruang kerja satu sesi beauty contest: mulai/selesaikan sesi, verifikasi kehadiran, penilaian (skor/jadwal/catatan), berkas, tautan ke berita acara.
- Composable `useStageBeautyContestProcess`.
