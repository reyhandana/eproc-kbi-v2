# SPEC: stage-aanwijzing-process

## Tujuan Modul

Ruang kerja **E-Aanwijzing** untuk satu paket: menampilkan bahan (materi dari setup), peserta/kehadiran, dan forum tanya-jawab dengan pembaruan berkala saat acara `berlangsung`. Dibuka sebagai tab panel dari kertas kerja `procurement-process` (tombol **Buka E-Aanwijzing**) lewat composable `useStageAanwijzingProcess`.

## Flow

1. PIC setup jadwal metode `hybrid` + unggah bahan di `stage-aanwijzing-edit`.
2. Dari Proses Pengadaan → **Buka E-Aanwijzing** → tab `stage-aanwijzing-process`.
3. `proses_get` → paket, tahap, meeting aktif, `bahan[]`, `hadir[]`, `forum[]`.
4. Penyedia: ajukan pertanyaan; panitia: jawab. Poll ~8s saat status `berlangsung`.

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
| `aanwijzing` | ✅ | – |
| `aanwijzing_berkas` | ✅ (jenis `materi`) | – |
| `aanwijzing_presensi` | ✅ | – |
| `aanwijzing_tanya_jawab` | ✅ | ✅ (tanya/jawab) |

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk |
| `proses_get` | proses | get | Bundel ruang kerja |
| `aanwijzing_tanya_insert` | aanwijzing | tanya_insert | Ajukan pertanyaan |
| `aanwijzing_jawab` | aanwijzing | jawab | Jawab (panitia) |

## Batas Tanggung Jawab

- Bukan setup jadwal/field link-map (itu `stage-aanwijzing-edit`).
- Bukan video WebRTC (room v1 = workspace + forum poll).
- Bukan buka/tutup tahap (`procurement-process`).

## SQL

- `docs/database/script/238_insert_stage-aanwijzing-process_module.sql`
- Prasyarat: `236`, `237`
