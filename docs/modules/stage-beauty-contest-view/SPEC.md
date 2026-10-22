# SPEC: stage-beauty-contest-view

> **Metode (2026-10-23):** Onsite · Online · **E-Beauty Contest** (kode `hybrid`; tanpa lokasi/tautan). Pada E-Beauty Contest penyedia mengunggah **bahan paparan** (berkas jenis `paparan`) selama sesi aktif; berkas panitia disebut **Lampiran** (`lampiran`).

## Tujuan Modul

Detail **baca-saja** satu sesi Beauty Contest (terutama dari **Riwayat Beauty Contest**), dibuka sebagai **dialog lebar dua kolom** (`onmenu=0`) lewat `useStageBeautyContestView`. Kolom kiri: informasi sesi, jadwal & aktual, kehadiran, penilaian, berkas; kolom kanan: pratinjau dokumen berita acara (iframe PDF simulasi `sample/berita-acara-simulasi.pdf`, tombol Buka / Unduh .docx). Payload: `beauty_contest_sesi_id` (wajib), `paket_kode`, `paket_judul`.

## Flow

`beauty_contest_get` (`view-service.ts`) → `sesi`, `paket`, `vendor`, `jadwal`, `aktual` (mulai/selesai/durasi), `kehadiran`, `penilaian`, `berkas`, `ba` (nomor, tempat, ringkasan beku, panitia, url .docx).

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh |

## Tabel

Dibaca saja: `beauty_contest_sesi`, `beauty_contest`, `beauty_contest_berkas`, `beauty_contest_ba`, `paket`, `paket_tahap`, `paket_tim`, `vendor`.

## Option / Action

`data_list`, `beauty_contest_get`.

## Batas Tanggung Jawab

Tidak ada mutasi. Pratinjau PDF masih simulasi; nanti diganti PDF berita acara sebenarnya.

## SQL

- `docs/database/script/257_beauty_contest_modul_per_vendor.sql`
