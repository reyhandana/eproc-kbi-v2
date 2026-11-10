# SPEC: stage-pengumuman-edit

## Tujuan Modul

Form **ubah tahap Pengumuman** untuk satu paket. Periode pendaftaran selalu diisi di form ini. Materi pengumuman (judul, uraian, periode tayang, narahubung) dan tombol Terbitkan/Tarik hanya bila paket memakai publikasi (tender selalu; metode lain mengikuti saklar `pakai_publikasi`). Lampiran mengikuti materi publikasi. Dibuka sebagai **modal** dari kertas kerja `procurement-process` atau daftar `stage-pengumuman`.

## Flow

1. PIC membuka Proses Pengadaan → tahap Pengumuman, atau daftar **Pengumuman**.
2. Klik **Ubah Pengumuman** → modal `stage-pengumuman-edit` dengan payload `paket_id` (+ `paket_tahap_id` opsional).
3. Vue memanggil `pengumuman_get` → header paket + baris tahap + `detail` (pengumuman tersimpan, isian awal, kelengkapan, lampiran, hak aksi).
4. **Simpan Draft** (`pengumuman_save`, tetap di form) → **Terbitkan** (`pengumuman_terbit`, simpan lalu terbit; ulang setelah ditarik menaikkan revisi) → **Tarik** (`pengumuman_tarik`, alasan wajib). Lampiran: `pengumuman_lampiran_upload/delete` (aktif setelah draft pertama tersimpan). Semua tulis hanya saat tahap `ongoing`.
5. Tutup modal → event `fw:pengumuman-saved` (daftar / ringkas memuat ulang bila mendengarkan).

## Aktor

- `developer`, `tim-pengadaan`

## Requirement

- Form tahap dipisah modul `{stage}-edit`; dibuka sebagai modal (bukan tab penuh).

## Tabel DB

| Peran | Tabel |
|-------|--------|
| Dibaca | `paket`, `paket_tahap`, `md_tahap`, `md_metode` |
| Ditulis (nanti) | `paket_pengumuman`, `paket_dokumen`, `tender_undangan`, … |

## Hubungan Modul

- Dibuka dari `procurement-process` dan `stage-pengumuman` (composable `useStagePengumumanEdit`).
- Tidak memanggil `module('modul-lain')` dari Vue; data lewat action sendiri.

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk RBAC |
| `pengumuman_get` | pengumuman | get | Paket + tahap pengumuman + `detail` (pengumuman, isian_awal, kelengkapan, lampiran, bisa) |
| `pengumuman_save` | pengumuman | save | Simpan draf (nomor `PENG-{tahun}-{urut}` dibuat otomatis saat pertama) |
| `pengumuman_terbit` | pengumuman | terbit | Terbitkan (isian wajib lengkap) |
| `pengumuman_tarik` | pengumuman | tarik | Tarik pengumuman tayang (alasan wajib) |
| `pengumuman_lampiran_upload` | pengumuman | lampiran_upload | Unggah lampiran (multipart) |
| `pengumuman_lampiran_delete` | pengumuman | lampiran_delete | Hapus lampiran milik pengumuman |

## Notifikasi

Belum ada.

## `_shared`

- `eprocPengumumanStageConfig.js` — flag undangan / label metode per `metode_kode`
- `eprocMdHelpers`, `eprocTenant`, `fwUserFacingErrors`

## Batas Tanggung Jawab

- Bukan daftar paket (itu `stage-pengumuman` / `procurement-process`).
- Bukan form pengumuman di modul `paket` (stage engine lama) — paralel sampai disatukan.

## SQL

- `docs/database/script/231_insert_stage-pengumuman-edit_module.sql`
