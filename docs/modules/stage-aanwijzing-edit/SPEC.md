# SPEC: stage-aanwijzing-edit

## Tujuan Modul

Form **setup tahap Aanwijzing** untuk satu paket: metode pelaksanaan (Onsite / Online / E-Aanwijzing), jadwal, lokasi/tautan, PIC. Dibuka sebagai **modal** dari kertas kerja `procurement-process` (tombol **Setup Aanwijzing**), bukan tab panel.

Daftar seluruh sesi, kehadiran, forum, dan berita acara tetap di modul `aanwijzing`. Modul lanjutan (opsional nanti): `stage-aanwijzing-kehadiran`, `stage-aanwijzing-room`, `stage-aanwijzing-berita-acara`.

## Flow

1. PIC membuka Proses Pengadaan → tahap Aanwijzing (ringkasan informatif).
2. Klik **Setup Aanwijzing** → modal `stage-aanwijzing-edit` (`openModule(..., asModal=true)`, ukuran form).
3. Vue memanggil `aanwijzing_get` → header paket + tahap + meeting (bila ada).
4. Isi form (bahan boleh dipilih langsung) → **Simpan** → `aanwijzing_save` (upsert) → bahan antrean diunggah → modal ditutup.
5. Event window `fw:aanwijzing-saved` agar kertas kerja memuat ulang ringkasan.

## Aktor

- `developer`, `tim-pengadaan`

## Requirement

- Kertas kerja pengadaan — form tahap dipisah modul `stage-*-edit`.

## Tabel DB

| Peran | Tabel |
|-------|--------|
| Dibaca | `paket`, `paket_tahap`, `md_tahap`, `md_metode`, `aanwijzing`, `paket_tim` + `fw_users` (pilihan PIC = tim pengadaan) |
| Ditulis | `aanwijzing` (via `eprocAanwijzingService.aanwijzingUpsert`) |

## Hubungan Modul

- Dibuka dari `procurement-process` (composable `useStageAanwijzingEdit`).
- Persist memakai `_shared/eprocAanwijzingService` (sama dengan modul `aanwijzing`).
- Tidak memanggil `module('modul-lain')` dari Vue.

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk RBAC |
| `aanwijzing_get` | aanwijzing | get | Paket + tahap + meeting aktif + `riwayat[]` + `bahan[]` |
| `aanwijzing_save` | aanwijzing | save | Upsert meeting aktif (link/map/lokasi per metode); bila tidak ada aktif → insert baru |
| `aanwijzing_batal` | aanwijzing | batal | Batalkan meeting aktif (alasan wajib) |
| `aanwijzing_berkas_upload` | aanwijzing | berkas_upload | Unggah bahan (`materi`) |
| `aanwijzing_berkas_delete` | aanwijzing | berkas_delete | Hapus bahan |

## Metode (kode DB → label UI)

| Kode | Label |
|------|--------|
| `offline` | Onsite |
| `online` | Online |
| `hybrid` | E-Aanwijzing |

## Notifikasi

Belum ada (notifikasi penyedia tetap di layanan domain saat dipakai dari modul `aanwijzing`).

## `_shared`

- `eprocAanwijzingStageConfig.js` — label/opsi metode (bukan checklist penutupan)
- `eprocAanwijzingService` / `eprocAanwijzingHelpers`
- `eprocMdHelpers`, `eprocTenant`, `fwUserFacingErrors`

## Batas Tanggung Jawab

- Bukan daftar sesi / kehadiran / forum / BA (itu `aanwijzing` + modul lanjutan).
- Bukan buka/tutup tahap / checklist penutupan (itu `procurement-process` → `AanwijzingTutupDialog`).
- Form setup jadwal hanya di modul ini (`AanwijzingEditForm`), dibuka modal dari kertas kerja.

## Batal & riwayat

Setelah meeting dibatalkan, simpan form setup membuat **baris baru** (bukan menimpa riwayat). Unique DB: satu aktif per `paket_tahap_id`.

### Field per metode

| Metode | Field |
|--------|--------|
| Online | `aanwijzing_link` (wajib) |
| Onsite | `aanwijzing_lokasi` + `aanwijzing_map_url` (Maps) |
| E-Aanwijzing | tanpa link; bahan + akses di `stage-aanwijzing-process` |

## SQL

- `docs/database/script/234_insert_stage-aanwijzing-edit_module.sql`
- `docs/database/script/236_aanwijzing_batal_riwayat.sql`
- `docs/database/script/237_aanwijzing_link_map.sql`
