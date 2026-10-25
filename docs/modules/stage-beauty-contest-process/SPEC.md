# SPEC: stage-beauty-contest-process

> **Metode (2026-10-23):** Onsite · Online · **E-Beauty Contest** (kode `hybrid`; tanpa lokasi/tautan). Pada E-Beauty Contest penyedia mengunggah **bahan paparan** (berkas jenis `paparan`) selama sesi aktif; berkas panitia disebut **Lampiran** (`lampiran`).
>
> **Chatroom (2026-10-23):** sesi E-Beauty Contest memiliki **chat** panitia ↔ penyedia pemilik sesi (gaya E-Aanwijzing). Lihat bagian *Chatroom* di bawah.

## Tujuan Modul

**Ruang kerja satu sesi Beauty Contest** (satu penyedia), dibuka sebagai **tab panel** (`onmenu=0`) lewat `useStageBeautyContestProcess` dari kertas kerja atau daftar `stage-beauty-contest`. Payload: `beauty_contest_sesi_id` (wajib), `paket_id`, `paket_tahap_id`, `paket_kode`, `paket_judul`.

## Flow

1. `beauty_contest_get` → sesi, paket, kehadiran + penilaian, berkas, **pesan chat, peserta online, identitas pemirsa (`saya`)**.
2. **Mulai Sesi** (`beauty_contest_mulai`, hanya status `dijadwalkan`, tahap harus *ongoing*) → `berlangsung`, `sesi_dimulai_pada` dicatat; peserta online di ruang diberi tahu (chat aktif).
3. **Verifikasi kehadiran** (`beauty_contest_presensi_verifikasi`): Hadir / Tidak hadir / Ditolak (alasan wajib selain Hadir); baris dibuat bila penyedia belum mengirim.
4. **Penilaian** (`beauty_contest_skor_set`): skor (≥ 0), jadwal presentasi, catatan; boleh dikoreksi sampai tahap ditutup (tidak untuk sesi dibatalkan). Panel penilaian **tidak tampil untuk penyedia**.
5. **Berkas** (`beauty_contest_berkas_upload` / `_delete`): lampiran sesi; berkas jenis `berita_acara` tidak dapat dihapus dari sini.
6. **Selesaikan Sesi** (`beauty_contest_selesai`, hanya `berlangsung`) → `selesai`, `sesi_diselesaikan_pada` dicatat; chat terkunci (hanya baca).
7. **Berita Acara** → dialog `stage-beauty-contest-ba` (hanya setelah sesi **ditandai selesai**). Event `fw:beauty-contest-ba-saved` memuat ulang kartu unduh.
8. Setiap mutasi memancarkan `fw:beauty-contest-saved` agar kertas kerja memperbarui ringkasan.

## Chatroom (E-Beauty Contest)

Hanya untuk sesi `sesi_metode = hybrid`. Satu sesi = satu penyedia, jadi chat berpola **dua pihak**: penyedia pemilik sesi ↔ panitia.

| Keadaan (`chat.state`) | Kondisi | Chat |
|------------------------|---------|------|
| `aktif` | `sesi_status = berlangsung` | Kirim + baca |
| `belum` | `dijadwalkan` | Terkunci (pesan petunjuk) |
| `selesai` | `selesai` | Terkunci, hanya baca |
| `dibatalkan` | `dibatalkan` | Terkunci |
| `tidak_tersedia` | metode Onsite/Online | Panel chat tidak ditampilkan |

- Jenis pesan (`beauty_contest_pesan.pesan_jenis`): `tanya` (penyedia), `jawab` (panitia; `pesan_balas_ke` = id pertanyaan, satu jawaban per pertanyaan), `pesan` (panitia bebas).
- UI (`ChatPanel.vue`): bubble gaya WhatsApp (pesan saya di kanan, lawan di kiri), avatar logo penyedia / inisial, tombol **Balas** pada pertanyaan yang belum dijawab, kutipan pertanyaan pada bubble jawaban, chip *Sesi dimulai/selesai*, indikator online, batas 2.000 karakter.
- Tidak ada buka/tutup sesi terpisah seperti E-Aanwijzing: chat mengikuti status sesi (Mulai/Selesaikan Sesi).
- **Penyedia** membuka ruang dari ikon *Buka ruang sesi E-Beauty Contest* di daftar `stage-beauty-contest`. Yang ia lihat: jadwal, kehadiran sendiri, bahan paparan, lampiran, chat. Disaring server: catatan internal sesi, berkas `berita_acara`/`lainnya`, skor/catatan penilaian, peserta lain. Penyedia hanya bisa membuka sesi miliknya (`OWN_ONLY`).
- Pembaruan: event realtime (channel `beauty-contest`, event `beauty-contest.room.changed` `{ beauty_contest_sesi_id, reason: chat|sesi|presence }`, tanpa isi pesan) + poll cadangan 8 dtk (30 dtk bila realtime tersambung). Poll/realtime **tidak menimpa** isian form penilaian yang sedang diketik.
- Kehadiran online: ping tiap 20 dtk (`presence_ping`); tanpa ping 45 dtk → offline. Disimpan in-memory (`presence.ts`, satu proses API; hilang saat restart, pulih oleh ping berikutnya). Butuh `FW_REALTIME_ENABLED=true` untuk realtime.
- Chat **tidak** mengubah presensi/kehadiran (verifikasi tetap oleh panitia).

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh (mulai/selesai, verifikasi, nilai, berkas, jawab/pesan chat) |
| `vendor` | Baca ruang sesi miliknya + bertanya di chat + ping online (`data_list`, `beauty_contest_get`, `chat_tanya`, `presence_ping`) |

Penyedia mengirim kehadirannya dan bahan paparannya lewat daftar `stage-beauty-contest`, bukan modul ini.

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `beauty_contest_sesi` | ✅ | ✅ (status, waktu aktual) |
| `beauty_contest` | ✅ | ✅ (kehadiran, skor, jadwal, catatan) |
| `beauty_contest_berkas` | ✅ | ✅ |
| `beauty_contest_pesan` | ✅ | ✅ (chat: tanya/jawab/pesan) |
| `paket`, `paket_tahap`, `vendor`, `fw_users` | ✅ | – |
| `audit_log`, notifikasi penyedia | – | ✅ |

## Option / Action

| action_id | Keterangan | Group |
|-----------|-----------|-------|
| `data_list` | Pintu masuk | developer, tim-pengadaan, vendor |
| `beauty_contest_get` | Bundel ruang kerja (+ chat) | developer, tim-pengadaan, vendor |
| `beauty_contest_mulai` / `_selesai` | Transisi sesi | developer, tim-pengadaan |
| `beauty_contest_presensi_set` / `_presensi_verifikasi` | Kehadiran | developer, tim-pengadaan |
| `beauty_contest_skor_set` | Penilaian | developer, tim-pengadaan |
| `beauty_contest_berkas_upload` / `_delete` | Berkas | developer, tim-pengadaan |
| `chat_tanya` | Penyedia bertanya (server menolak selain penyedia pemilik sesi) | developer, vendor |
| `chat_jawab` | Panitia menjawab pertanyaan (`balas_ke`) | developer, tim-pengadaan |
| `chat_pesan` | Panitia pesan bebas | developer, tim-pengadaan |
| `presence_ping` | Heartbeat online (`aktif=false` = keluar) | developer, tim-pengadaan, vendor |

Layanan Beauty Contest di `_shared/eprocBeautyContestService.ts`; layanan chat + presence di folder modul (`chat-service.ts`, `chat-rules.ts`, `presence.ts`).

## Batas Tanggung Jawab

- Chat hanya untuk E-Beauty Contest; sesi Onsite/Online memakai tautan meet / lokasi eksternal.
- Bukan video/WebRTC; bukan forum antar-penyedia (satu ruang = satu penyedia).
- Pembatalan di kertas kerja (hanya sesi `dijadwalkan`).

## SQL

- `docs/database/script/257_beauty_contest_modul_per_vendor.sql`
- `docs/database/script/259_beauty_contest_chatroom.sql` — tabel `beauty_contest_pesan` + action `chat_tanya` / `chat_jawab` / `chat_pesan` / `presence_ping` + hak (developer, tim-pengadaan, vendor)
