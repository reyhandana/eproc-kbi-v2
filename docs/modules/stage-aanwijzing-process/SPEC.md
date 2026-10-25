# SPEC: stage-aanwijzing-process

## Tujuan Modul

Ruang kerja **E-Aanwijzing** untuk satu paket: menampilkan bahan (materi dari setup), peserta/kehadiran, dan forum tanya-jawab dengan pembaruan berkala saat acara `berlangsung`. Dibuka sebagai tab panel dari kertas kerja `procurement-process` (tombol **Buka E-Aanwijzing**) lewat composable `useStageAanwijzingProcess`.

## Flow

1. PIC setup jadwal metode `hybrid` + unggah bahan di `stage-aanwijzing-edit`.
2. Dari Proses Pengadaan → **Buka E-Aanwijzing** → tab `stage-aanwijzing-process`.
3. `proses_get` → paket, tahap, meeting aktif, `bahan[]`, `hadir[]`, `forum[]`.
4. Panitia **Buka Sesi** → forum aktif, waktu & pembuka tercatat (status aanwijzing → `berlangsung`).
5. Penyedia: ajukan pertanyaan; panitia: jawab (chat gaya WhatsApp — pesan saya di kanan, orang lain di kiri, avatar logo penyedia / inisial panitia; panitia dapat mengetik pesan sendiri atau menekan **Balas** pada pertanyaan untuk menjawabnya). Poll ~8s selama sesi belum ditutup.
6. Panitia **Tutup Sesi** → waktu & penutup tercatat; forum terkunci untuk semua orang (hanya baca). Panitia dapat **Buka Lagi** (dan menutup lagi) selama aanwijzing aktif; setiap periode buka → tutup tercatat sebagai baris riwayat (`aanwijzing_sesi`).

### Status sesi

| Sesi | Kondisi | Forum |
|------|---------|-------|
| `belum` | `aanwijzing_sesi_dibuka_pada` kosong | Terkunci |
| `dibuka` | dibuka terisi, ditutup kosong | Aktif (tanya + jawab) |
| `ditutup` | `aanwijzing_sesi_ditutup_pada` terisi | Terkunci (hanya baca) |

Penutupan sesi **tidak** mengubah `aanwijzing_status` (tetap `berlangsung`), supaya meeting masih dianggap aktif oleh kertas kerja (tutup tahap, berita acara).

### Berita Acara

Penyusunan berita acara dipisah ke modul **`stage-aanwijzing-ba`** (dialog; lihat `docs/modules/stage-aanwijzing-ba/SPEC.md`). Hero ruang menampilkan tombol *Buat/Ubah Berita Acara* **hanya setelah sesi ditandai selesai**:

| Metode | Cara menandai selesai |
|--------|------------------------|
| E-Aanwijzing | **Tutup Sesi** di ruang |
| Tatap muka / daring | **Tandai Selesai** (jadwal sudah mulai) |

Kartu unduh tampil bila dokumen sudah ada; ruang memuat ulang saat event `fw:aanwijzing-ba-saved`.

Presensi otomatis E-Aanwijzing: penyedia yang **membuka ruang saat sesi dibuka** (ping/masuk, atau sudah online saat sesi dibuka) atau **bertanya** dicatat `hadir` (keterangan "E-Aanwijzing (otomatis)"). Status `tidak_hadir`/`ditolak` hasil keputusan admin tidak ditimpa; `menunggu` dinaikkan ke `hadir`. Cache in-memory per proses mencegah query tiap ping.

Mode offline/online di ruang kerja menampilkan satu kolom (tanpa chat/sesi/riwayat/online); hanya info, bahan, peserta, dan berita acara. `proses_get` menambah `berita_acara` `{ ada, nomor, url, nama, diperbarui_pada }` (khusus staf) untuk kartu unduh. Kartu **Riwayat Sesi** berada paling bawah kolom kiri.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh (termasuk jawab) |
| `vendor` | Baca + tanya |

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `paket`, `paket_tahap`, `md_*` | ✅ | – |
| `aanwijzing` | ✅ | ✅ (jejak sesi + status saat buka) |
| `fw_users` | ✅ (nama pembuka/penutup sesi) | – |
| `aanwijzing_berkas` | ✅ (`materi`; `berita_acara` untuk unduh) | – |
| `aanwijzing_presensi` | ✅ | ✅ (presensi otomatis E-Aanwijzing) |
| `aanwijzing_ba` | ✅ (ringkasan untuk kartu unduh) | – |
| `aanwijzing_tanya_jawab` | ✅ | ✅ (tanya/jawab) |
| `aanwijzing_pesan` | ✅ | ✅ (pesan bebas panitia) |
| `aanwijzing_sesi` | ✅ | ✅ (riwayat periode sesi) |

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk |
| `proses_get` | proses | get | Bundel ruang kerja |
| `aanwijzing_tanya_insert` | aanwijzing | tanya_insert | Ajukan pertanyaan — hanya saat sesi dibuka |
| `aanwijzing_jawab` | aanwijzing | jawab | Jawab (panitia) — hanya saat sesi dibuka |
| `presence_ping` | presence | ping | Heartbeat kehadiran online (aktif=false = keluar) |
| `pesan_kirim` | pesan | kirim | Pesan bebas panitia di chat — hanya saat sesi dibuka |
| `sesi_buka` | sesi | buka | Buka sesi (panitia); sekali per aanwijzing |
| `sesi_tutup` | sesi | tutup | Tutup sesi (panitia); forum terkunci |
| `sesi_tandai_selesai` | sesi | tandai_selesai | Tandai selesai (tatap muka/daring); syarat berita acara |

## Batas Tanggung Jawab

- Bukan setup jadwal/field link-map (itu `stage-aanwijzing-edit`).
- Bukan video WebRTC (room v1 = workspace + forum poll).
- Bukan buka/tutup tahap (`procurement-process`).
- Bukan tanda tangan elektronik/pengesahan berita acara (dokumen .docx dicetak/ditandatangani di luar sistem).

## SQL

- `docs/database/script/238_insert_stage-aanwijzing-process_module.sql`
- Prasyarat: `236`, `237`
- `docs/database/script/247_aanwijzing_sesi_buka_tutup.sql` — kolom jejak sesi + action `sesi_buka` / `sesi_tutup`
- `docs/database/script/260_aanwijzing_tandai_selesai.sql` — action `sesi_tandai_selesai` + `aanwijzing_tandai_selesai`
- `docs/database/script/248_aanwijzing_pesan_panitia.sql` — tabel `aanwijzing_pesan` + action `pesan_kirim`
- `docs/database/script/249_aanwijzing_presence_ping.sql` — action `presence_ping` (tanpa tabel)

## Realtime & kehadiran online

- Channel realtime `aanwijzing`, event `aanwijzing.room.changed` `{ aanwijzing_id, reason: chat|sesi|presence }`. Dikirim server (via `fwRealtimePublish`) hanya ke peserta yang sedang online di ruang itu setelah tanya/jawab/pesan/buka-tutup sesi/online-offline; **tanpa isi pesan** — klien memuat ulang lewat `proses_get` (RBAC + filter penyedia tetap berlaku).
- Butuh `FW_REALTIME_ENABLED=true` di `apps/api/.env`. Tanpa realtime, poll 8 dtk tetap menjaga chat/online segar (poll melambat ke 30 dtk saat realtime tersambung).
- Kehadiran online: klien ping tiap 20 dtk (`presence_ping`); tanpa ping 45 dtk → offline. Disimpan in-memory (`presence.ts`, satu proses API; hilang saat restart, pulih oleh ping berikutnya).
- Privasi: penyedia hanya melihat panitia online + dirinya; penyedia lain tidak ditampilkan. Panitia melihat semua.
- `docs/database/script/250_aanwijzing_sesi_riwayat.sql` — tabel `aanwijzing_sesi` (riwayat buka/tutup berulang) + backfill
