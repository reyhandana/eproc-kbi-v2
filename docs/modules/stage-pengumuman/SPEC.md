# SPEC: stage-pengumuman

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Requirement | Tahap Pengumuman — daftar operasional |

## Tujuan Modul

Daftar **pengadaan yang memakai tahap Pengumuman** (satu baris per `paket_tahap`), menampilkan status tahap dan status tayang pengumuman. Titik masuk menu **Procurement Stage** untuk PIC membuka proses atau mengubah isi pengumuman (modal `stage-pengumuman-edit`).

## Flow

1. PIC membuka menu **Pengumuman** (Procurement Stage).
2. Filter tahun / status tahap / status pengumuman / kata kunci → `pengumuman_list`.
3. Aksi baris:
   - **Proses** → tab `procurement-process` (composable `useProcurementProcess`).
   - **Ubah** → modal `stage-pengumuman-edit` (`useStagePengumumanEdit`).
4. Setelah modal ditutup, event `fw:pengumuman-saved` memuat ulang daftar.

### Status / state

- Tahap: `pending` → `ongoing` → `closed` | `skipped`
- Pengumuman: (belum baris) → `draf` → `diterbitkan` | `ditarik`

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `tim-pengadaan` | Akses penuh |

## Tabel DB

### Dibaca

| Tabel | Alasan |
|-------|--------|
| `paket_tahap`, `md_tahap` | Filter tahap kode `pengumuman` |
| `paket`, `md_metode` | Judul, kode, metode, tahun |
| `paket_pengumuman` | Status/nomor/jadwal tayang (opsional) |

### Ditulis

Tidak ada (mutasi lewat `stage-pengumuman-edit` / `procurement-process`).

## Hubungan Modul

| Modul | Mekanisme |
|-------|-----------|
| `stage-pengumuman-edit` | Modal form (composable) |
| `procurement-process` | Tab kertas kerja (composable) |
| `md_tahap_module` | Tautan tahap `pengumuman` → modul ini |

Tidak memanggil `module('modul-lain')` dari Vue.

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk RBAC |
| `pengumuman_list` | pengumuman | list | Daftar + summary |

## Notifikasi

Belum ada.

## `_shared`

- `eprocMdHelpers`, `eprocTenant`, `fwModuleHelpers`

## Batas Tanggung Jawab

- Bukan form isi pengumuman (itu `stage-pengumuman-edit`).
- Bukan buka/tutup tahap (itu `procurement-process`).

## SQL

- `docs/database/script/241_insert_stage-pengumuman_module.sql`
