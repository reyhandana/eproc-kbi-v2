# CHANGELOG: stage-aanwijzing-process

## 2026-10-28 — perbaikan deklarasi Tutup Sesi

### Fixed
- Deklarasi `async function onTutupSesi()` yang hilang di Vue (badan handler ada di tingkat modul → Vite gagal compile `'return' outside of function`).

## 2026-10-23 — berita acara setelah sesi ditandai selesai

### Added
- Tombol **Tandai Selesai** untuk sesi tatap muka/daring (`sesi_tandai_selesai`).

### Changed
- Tombol Berita Acara hanya tampil setelah sesi ditandai selesai (E-Aanwijzing: Tutup Sesi; tatap muka/daring: Tandai Selesai). Tidak lagi muncul selama sesi masih aktif.

## 2026-10-22 — berita acara (modul terpisah) + tata letak

### Added
- Tombol *Buat/Ubah Berita Acara* di hero + kartu unduh berita acara; penyusunan dilakukan di modul `stage-aanwijzing-ba` (dialog).
- Presensi otomatis E-Aanwijzing: penyedia yang membuka ruang saat sesi dibuka atau bertanya dicatat hadir (tidak menimpa keputusan admin).
- `proses_get` memuat `berita_acara`.

### Changed
- Kartu **Riwayat Sesi** dipindah ke paling bawah kolom kiri.
- Metode offline/online di ruang kerja tampil satu kolom tanpa chat/sesi/riwayat/status online; heartbeat & poll hanya untuk E-Aanwijzing.

## 2026-10-22 — sesi buka/tutup berulang + riwayat

### Added
- Sesi dapat dibuka lagi setelah ditutup (tombol **Buka Lagi**), berulang. Tiap periode tercatat di tabel `aanwijzing_sesi` (dibuka/ditutup: waktu + pelaku); skrip 250 (+ backfill sesi lama).
- Kartu **Riwayat Sesi** (Sesi #, dibuka, ditutup, durasi; sesi berjalan live) menggantikan jejak sesi sebelumnya; penanda "Sesi #N dibuka/ditutup" kini muncul di alur waktu chat.

### Changed
- Kolom `aanwijzing_sesi_*` di `aanwijzing` kini menjadi penunjuk sesi terakhir (dikosongkan penutupnya saat buka ulang).
- Poll berlanjut setelah sesi ditutup agar peserta melihat sesi dibuka lagi. Pesan kunci chat menyebut chat aktif kembali saat sesi dibuka lagi.
- `sesi_buka` / `sesi_tutup` memerlukan tabel riwayat (skrip 250).

## 2026-10-22 — chat gaya WhatsApp

### Added
- Chat realtime: event `aanwijzing.room.changed` (SSE/WS) memuat ulang chat seketika; poll cadangan 8 dtk (30 dtk saat realtime tersambung).
- Kehadiran online: titik hijau/abu per penyedia, daftar panitia online, penghitung "N online" di header chat (action `presence_ping`, skrip 249, in-memory `presence.ts`). Penyedia tidak melihat penyedia lain.
- `FW_REALTIME_ENABLED=true` diset di `apps/api/.env` (lokal).
- Keterangan lama sesi di bawah "Sesi dibuka": "Sesi sudah berjalan selama JJ:MM:DD" (berdetak tiap detik saat sesi dibuka); setelah ditutup menampilkan total durasi.
- Pesan bebas panitia: panitia dapat mengetik pesan sendiri di chat (action `pesan_kirim`, tabel `aanwijzing_pesan`, skrip 248) atau membalas pertanyaan tertentu lewat **Balas**. Pesan terlihat oleh semua peserta; hanya saat sesi dibuka.

### Changed
- Toast sukses kirim chat dihapus (galat tetap toast).
- Lebar kolom info : chat = 35 : 65.
- Hapus teks petunjuk "Forum diperbarui otomatis…" di bawah chat (poll tetap berjalan).
- Forum ditampilkan sebagai chat: bubble per pesan (pertanyaan penyedia, jawaban panitia), pesan saya di kanan (hijau), pengguna lain di kiri, waktu di tiap bubble, chip "Sesi dibuka/ditutup", gulir otomatis ke pesan terbaru.
- Avatar pengirim: logo penyedia (`vendor.vendor_logo_url`, fallback inisial) dan inisial nama panitia.
- Input chat di bawah (Enter kirim, Shift+Enter baris baru). Penyedia mengetik pertanyaan; panitia menekan **Balas** pada bubble pertanyaan (kutipan tampil di atas input). Saat sesi belum dibuka/ditutup, input diganti bar terkunci.
- `proses_get` menambah `forum[].vendor_logo_url`, `forum[].dijawab_oleh_nama`, dan `saya` (`user_id`, `vendor_id`) untuk menentukan sisi bubble.

## 2026-10-22 — buka / tutup sesi

### Added
- Action `sesi_buka` dan `sesi_tutup` (panitia: `developer`, `tim-pengadaan`). Waktu dan pelaku tercatat di kolom `aanwijzing_sesi_dibuka_pada/_oleh` dan `aanwijzing_sesi_ditutup_pada/_oleh`.
- Header ruang: tag status sesi (belum dibuka / dibuka / ditutup), tombol **Buka Sesi** / **Tutup Sesi** (dengan konfirmasi), dan jejak waktu sesi.
- Forum menampilkan waktu pertanyaan dan jawaban.
- Skrip `247_aanwijzing_sesi_buka_tutup.sql`.

### Changed
- Layout dua kolom: kiri = judul/header, jejak sesi, bahan, peserta; kanan = kotak chat forum (daftar scroll, input di bawah). Satu kolom di layar sempit.
- Forum (`aanwijzing_tanya_insert`, `aanwijzing_jawab`) hanya aktif saat sesi dibuka. Sebelum dibuka dan setelah ditutup, tidak ada yang bisa mengirim pertanyaan atau jawaban (dicek di server, bukan hanya UI).
- Poll forum berjalan selama sesi belum ditutup (bukan lagi bergantung status `berlangsung`).

## 2026-10-22 — modul awal

### Added
- Modul ruang kerja E-Aanwijzing: bahan, peserta, forum + poll saat berlangsung.
- Composable `useStageAanwijzingProcess`.
- Skrip `238_insert_stage-aanwijzing-process_module.sql`.
