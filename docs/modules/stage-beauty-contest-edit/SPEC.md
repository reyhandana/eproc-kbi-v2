# SPEC: stage-beauty-contest-edit

> **Metode (2026-10-23):** Onsite · Online · **E-Beauty Contest** (kode `hybrid`; tanpa lokasi/tautan). Pada E-Beauty Contest penyedia mengunggah **bahan paparan** (berkas jenis `paparan`) selama sesi aktif; berkas panitia disebut **Lampiran** (`lampiran`).

## Tujuan Modul

Form **setup satu sesi Beauty Contest per penyedia**. Dibuka sebagai **dialog** (`onmenu=0`, `onview=panel`) lewat `useStageBeautyContestEdit` dari kertas kerja `procurement-process` (kartu *Sesi Aktif*: **Tambah Sesi Penyedia** / **Ubah**) dan daftar `stage-beauty-contest`.

Payload: `paket_tahap_id` (sesi baru) atau `beauty_contest_sesi_id` (ubah), `paket_id`, `paket_kode`, `paket_judul`, `from_module_id`.

## Aturan Model

- **1 sesi = 1 penyedia.** Banyak sesi boleh aktif bersamaan dalam satu tahap.
- Maksimal **1 sesi aktif** (`dijadwalkan`/`berlangsung`) per (tahap, penyedia) — dijaga unique parsial `uq_bc_sesi_vendor_aktif`.
- Sesi dibatalkan / selesai tetap sebagai riwayat; penyedia yang sama boleh dibuatkan sesi baru selama tahap belum ditutup dan tidak punya sesi aktif.
- Penyedia dipilih dari **peserta paket** (undangan ∪ `paket_vendor`) yang belum punya sesi aktif; dikunci saat mengubah sesi.
- Status sesi tidak diatur dari form (mulai/selesai di `stage-beauty-contest-process`).

## Flow

1. `beauty_contest_get` → paket, tahap, sesi (bila ubah), `vendor_options`, `tim_pengadaan` (pilihan PIC), `bahan`.
2. Panitia mengisi penyedia, metode (Onsite/Online/Hybrid), mulai/selesai, lokasi + peta / tautan meet, PIC, keterangan, catatan.
3. **Simpan** (`beauty_contest_save`) → `sesiUpsert` membuat sesi (nomor `BC-{tahun}-{urut}`, advisory lock) atau mengubah sesi aktif; penyedia dinotifikasi. Berkas bahan antrean diunggah setelah sesi punya ID (`beauty_contest_berkas_upload`, jenis `materi`), lalu dialog ditutup.
4. Event `fw:beauty-contest-saved` `{ paket_id, paket_tahap_id }` → kertas kerja memuat ulang ringkasan.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh |

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `paket`, `paket_tahap`, `paket_tim`, `tender_undangan`, `paket_vendor`, `vendor`, `fw_users` | ✅ | – |
| `beauty_contest_sesi` | ✅ | ✅ |
| `beauty_contest_berkas` | ✅ | ✅ (materi) |
| `audit_log`, notifikasi penyedia | – | ✅ |

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk |
| `beauty_contest_get` | beauty_contest | get | Konteks form (`setupGet`) |
| `beauty_contest_save` | beauty_contest | save | Buat/ubah sesi (`sesiUpsert`) |
| `beauty_contest_berkas_upload` | beauty_contest | berkas_upload | Unggah bahan |
| `beauty_contest_berkas_delete` | beauty_contest | berkas_delete | Hapus bahan |

Logika di `apps/mod/_shared/eprocBeautyContestService.ts` (handler tipis).

## Batas Tanggung Jawab

- Bukan ruang kerja (kehadiran/skor) — `stage-beauty-contest-process`.
- Pembatalan sesi dilakukan dari kertas kerja (`procurement-process` → `beauty_contest_batal`), bukan dari form ini.

## SQL

- `docs/database/script/256_beauty_contest_sesi_per_vendor.sql` — skema sesi per penyedia
- `docs/database/script/257_beauty_contest_modul_per_vendor.sql` — registrasi modul & action (`developer`, `tim-pengadaan`)
