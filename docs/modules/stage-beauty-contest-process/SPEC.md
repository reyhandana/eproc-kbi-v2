# SPEC: stage-beauty-contest-process

> **Metode (2026-10-23):** Onsite · Online · **E-Beauty Contest** (kode `hybrid`; tanpa lokasi/tautan). Pada E-Beauty Contest penyedia mengunggah **bahan paparan** (berkas jenis `paparan`) selama sesi aktif; berkas panitia disebut **Lampiran** (`lampiran`).

## Tujuan Modul

**Ruang kerja satu sesi Beauty Contest** (satu penyedia), dibuka sebagai **tab panel** (`onmenu=0`) lewat `useStageBeautyContestProcess` dari kertas kerja atau daftar `stage-beauty-contest`. Payload: `beauty_contest_sesi_id` (wajib), `paket_id`, `paket_tahap_id`, `paket_kode`, `paket_judul`.

## Flow

1. `beauty_contest_get` → sesi, paket, kehadiran + penilaian, berkas.
2. **Mulai Sesi** (`beauty_contest_mulai`, hanya status `dijadwalkan`, tahap harus *ongoing*) → `berlangsung`, `sesi_dimulai_pada` dicatat.
3. **Verifikasi kehadiran** (`beauty_contest_presensi_verifikasi`): Hadir / Tidak hadir / Ditolak (alasan wajib selain Hadir); baris dibuat bila penyedia belum mengirim.
4. **Penilaian** (`beauty_contest_skor_set`): skor (≥ 0), jadwal presentasi, catatan; boleh dikoreksi sampai tahap ditutup (tidak untuk sesi dibatalkan).
5. **Berkas** (`beauty_contest_berkas_upload` / `_delete`): lampiran sesi; berkas jenis `berita_acara` tidak dapat dihapus dari sini.
6. **Selesaikan Sesi** (`beauty_contest_selesai`, hanya `berlangsung`) → `selesai`, `sesi_diselesaikan_pada` dicatat.
7. **Berita Acara** → dialog `stage-beauty-contest-ba` (status `berlangsung`/`selesai`). Event `fw:beauty-contest-ba-saved` memuat ulang kartu unduh.
8. Setiap mutasi memancarkan `fw:beauty-contest-saved` agar kertas kerja memperbarui ringkasan.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh |

Penyedia mengirim kehadirannya sendiri lewat daftar `stage-beauty-contest`, bukan modul ini.

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `beauty_contest_sesi` | ✅ | ✅ (status, waktu aktual) |
| `beauty_contest` | ✅ | ✅ (kehadiran, skor, jadwal, catatan) |
| `beauty_contest_berkas` | ✅ | ✅ |
| `paket`, `paket_tahap`, `vendor` | ✅ | – |
| `audit_log`, notifikasi penyedia | – | ✅ |

## Option / Action

`data_list`, `beauty_contest_get`, `beauty_contest_mulai`, `beauty_contest_selesai`, `beauty_contest_presensi_set`, `beauty_contest_presensi_verifikasi`, `beauty_contest_skor_set`, `beauty_contest_berkas_upload`, `beauty_contest_berkas_delete` — semua dilayani `_shared/eprocBeautyContestService.ts`.

## Batas Tanggung Jawab

- Tidak ada forum/chat (beda dengan E-Aanwijzing); sesi daring memakai tautan meet eksternal.
- Pembatalan di kertas kerja (hanya sesi `dijadwalkan`).

## SQL

- `docs/database/script/257_beauty_contest_modul_per_vendor.sql`
