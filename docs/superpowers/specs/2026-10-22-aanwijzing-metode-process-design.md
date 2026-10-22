# Design: Aanwijzing per metode + bahan + `stage-aanwijzing-process`

**Tanggal:** 2026-10-22  
**Status:** Draft — menunggu review user sebelum implementasi  
**Gelombang:** B (setup lengkap + process dengan bahan, room kerja, forum)

## Tujuan

1. Field setup **per metode** yang jelas (bukan satu kolom lokasi yang dual-use).
2. **Unggah bahan** saat setup → tampil di modul proses.
3. Modul **`stage-aanwijzing-process`**: ruang kerja E-Aanwijzing (bahan, peserta, forum “live”).

## Keputusan produk (sudah disepakati)

| Item | Keputusan |
|------|-----------|
| Offline map | **A** — alamat teks + URL Google Maps |
| Gelombang | **B** — setup + process (bahan + room + chat) satu gelombang |
| Online | Field **tautan** terpisah |
| E-Aanwijzing | Modul `stage-aanwijzing-process` (bukan tautan meet eksternal) |

## Batas “room / chat live” (v1)

| Termasuk | Tidak termasuk (v1) |
|----------|---------------------|
| Ruang kerja tab penuh: jadwal, bahan, daftar peserta/kehadiran, forum Q&A | Video/WebRTC / screen share |
| Refresh berkala (poll ~5–10s) saat status `berlangsung`; opsional event realtime FW jika sudah hidup | Chat DM 1:1, presence websocket khusus |
| Panitia: jawab / finalisasi; penyedia: tanya + lihat bahan | Modul terpisah kehadiran/BA (tetap di `aanwijzing` bila sudah ada) |

Alasan: stack sudah punya `aanwijzing_tanya_jawab` + pola poll (`reverse-auction`) + `useFwRealtime`. Video meet = metode **Online** (tautan eksternal).

## Model data

### Kolom baru `aanwijzing` (skrip `237_…`)

| Kolom | Tipe | Dipakai |
|-------|------|---------|
| `aanwijzing_link` | `text` NULL | **Online** — URL meet |
| `aanwijzing_map_url` | `text` NULL | **Offline** — URL Google Maps |

`aanwijzing_lokasi` tetap: **Offline** = alamat; Online/Hybrid boleh kosong atau catatan singkat.

### Berkas bahan

Reuse `aanwijzing_berkas` dengan `aanwijzing_berkas_jenis = 'materi'` (sudah di `BERKAS_JENIS`).  
Upload saat setup (setelah meeting punya `aanwijzing_id`) lewat action modul edit; process hanya baca + unduh/lihat.

### Prasyarat

Skrip **`236_aanwijzing_batal_riwayat.sql`** harus sudah diterapkan (multi-baris + batal).

## UX per metode (setup `stage-aanwijzing-edit`)

| Metode | Field wajib/utama | Bahan |
|--------|-------------------|--------|
| Onsite (`offline`) | Lokasi (alamat) + Map URL (opsional tapi disarankan) | Multi-file `materi` |
| Online (`online`) | Link meet (wajib untuk “siap”) | Multi-file `materi` |
| E-Aanwijzing (`hybrid`) | Tidak butuh link; info “dibuka di Process” | Multi-file `materi` (penting) |

Setelah simpan: tombol **Buka E-Aanwijzing** (hanya hybrid) / di kertas kerja juga.

## Modul `stage-aanwijzing-process`

- `module_id`: `stage-aanwijzing-process`
- Dibuka **tab panel** (`onview=panel`, `onmenu=0`) dari `AanwijzingStage` / setup (composable `useStageAanwijzingProcess`)
- Isolasi: Vue hanya `module('stage-aanwijzing-process', …)`; logika di `_shared/eprocAanwijzingService` (+ helper tipis di folder modul bila perlu)
- Layar: hero meeting + **Bahan** + **Peserta** + **Forum** (tanya/jawab) + poll saat berlangsung
- RBAC: `developer`, `tim-pengadaan`, `vendor` (read/tanya sesuai pola `aanwijzing`)

## Kertas kerja `procurement-process`

- Ringkasan menampilkan link / lokasi+Maps menurut metode
- Tombol **Buka E-Aanwijzing** bila `metode === hybrid` dan ada meeting aktif
- Daftar bahan ringkas (opsional) di kartu setup

## Pendekatan teknis (pilihan)

**Direkomendasikan — perluas domain + modul process baru**

- Kolom link/map di `aanwijzing`; bahan = `aanwijzing_berkas` jenis `materi`
- Process = UI baru yang memanggil get/forum/tanya/jawab/berkas yang sudah ada (+ action `process_get` tipis bila perlu bundel)

Alternatif ditolak: menyimpan link di `lokasi` (ambigu); video call custom (di luar gelombang).

## File utama yang disentuh

- SQL: `237_aanwijzing_link_map_bahan.sql`, `238_insert_stage-aanwijzing-process_module.sql`
- `_shared/eprocAanwijzingHelpers.ts`, `eprocAanwijzingService.ts`, `eprocAanwijzingStageConfig.js`
- `stage-aanwijzing-edit` (form + upload bahan)
- `stage-aanwijzing-process` (modul baru)
- `procurement-process` (`AanwijzingStage` + ringkas)
- Composable `useStageAanwijzingProcess.js`
- SPEC/CHANGELOG modul terkait

## Kriteria sukses

1. Online: setup simpan link; ringkasan + process menampilkan tautan klikable.
2. Offline: lokasi + map URL; “Buka di Maps” dari URL.
3. Setup bisa unggah ≥1 bahan `materi`; process menampilkan daftar yang sama.
4. Hybrid: tombol buka `stage-aanwijzing-process`; forum bisa ditanya/dijawab; poll saat berlangsung.
5. Isolasi modul + RBAC `developer` terpenuhi; skrip idempoten.
