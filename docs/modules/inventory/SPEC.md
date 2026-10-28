# SPEC: inventory

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 17 Fase 3) |
| Plan | `docs/plans/17-inventory.md` |
| Requirement | FSD-11.1; PRD §5.9 |

## Tujuan Modul

Mengelola **stok operasional internal** (master barang, permintaan, mutasi masuk/keluar/opname). **Bukan** pengganti usulan → paket tender. Aktif hanya jika `inventory_enabled` di konfigurasi tenant.

## Flow

1. Admin gudang isi master `inventory` (nama, tipe, stok awal).
2. Unit pemohon buat `inventory_permintaan` (qty, status `draft` → `diajukan` → `disetujui` | `ditolak`).
3. Mutasi `masuk` menambah stok; `keluar` mengurangi (ditolak jika stok akan negatif); `opname` menyesuaikan stok ke qty fisik.
4. Persetujuan permintaan (`decide=setujui`) otomatis mencatat mutasi `keluar` dan mengurangi stok dalam transaksi yang sama.
5. Dashboard ringkas: jumlah item, stok habis, permintaan terbuka.

### Status / state

- Permintaan: `draft → diajukan → disetujui | ditolak`
- Mutasi: append-only (`masuk` | `keluar` | `opname`)

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Semua |
| `admin-gudang` | Master + mutasi + approve permintaan |
| `unit-pemohon` | Baca stok + buat/submit permintaan |
| `admin-sistem` | Baca |

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `inventory` | Master barang + stok |
| `inventory_permintaan` | Permintaan internal |
| `inventory_mutasi` | Riwayat mutasi |

Tidak ada FK ke `paket`.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flag | `inventory_enabled` |

Tidak menulis tabel vendor/paket.

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | `data` | `list` | Akses + KPI ringkas | 0 |
| `inventory_list` | `inventory` | `list` | Daftar barang | 0 |
| `inventory_get` | `inventory` | `get` | Detail | 0 |
| `inventory_insert` | `inventory` | `insert` | Tambah barang | 1 |
| `inventory_update` | `inventory` | `update` | Ubah barang | 1 |
| `inventory_permintaan_list` | `inventory_permintaan` | `list` | Daftar permintaan | 0 |
| `inventory_permintaan_upsert` | `inventory_permintaan` | `upsert` | Buat/ubah/submit | 1 |
| `inventory_permintaan_decide` | `inventory_permintaan` | `decide` | Setujui/tolak | 1 |
| `inventory_mutasi_list` | `inventory_mutasi` | `list` | Riwayat mutasi | 0 |
| `inventory_mutasi_insert` | `inventory_mutasi` | `insert` | Mutasi masuk/keluar/opname | 1 |

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocFlags`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `eprocMasterPage.css` + layout `pl-page` (tab Barang/Permintaan/Mutasi di kartu tabel; KPI toggle); dialog `AppModalDialog`


## Bukan Tanggung Jawab Modul Ini

- Tender formal / paket / kontrak
- Inventory terpisah dari dashboard pengadaan (KPI stok hanya di modul ini)
