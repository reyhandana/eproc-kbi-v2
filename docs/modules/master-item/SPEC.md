# SPEC: master-item

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Modul Master Item (picklist transaksi) |
| Requirement | Katalog barang/jasa referensi untuk PR dan ProcReq |

## Tujuan Modul

Modul ini mengelola **katalog item** per tenant: kode, nama, **jenis pengadaan**, spesifikasi default, satuan, dan harga referensi. Data dipakai sebagai nilai awal saat pengguna memilih baris di form Purchase Request (ruang lingkup) dan Procurement Request (item pengadaan), tanpa memanggil modul ini langsung dari Vue modul transaksi.

## Flow

1. Admin membuka **Master Data → Master Item** (`data_list`).
2. Daftar paginasi + pencarian kode/nama; CRUD lewat dialog `EprocMasterPage`.
3. Modul transaksi memuat picklist lewat action `data_item_picklist` di handler masing-masing (`request-edit`, `procurement-request-edit`).

### Status / state

Baris aktif/nonaktif (`item_aktif` 0/1). Bukan alur persetujuan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh |
| `admin-master-data` | CRUD master item |
| `admin-sistem` | Akses penuh |

Picklist transaksi: grup yang sudah boleh mengedit PR / ProcReq (`tim-pengadaan`, `unit-pemohon`, dll. — skrip `188`).

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `md_item` | Katalog item tenant-scoped (`jenis_pengadaan_id` opsional di DB, wajib di form) |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `md_jenis_pengadaan` | master-jenis-pengadaan | Label + picklist form |
| `fw_users` | framework | Audit |
| `audit_log` | framework | Jejak audit opsional |

### Dikonsumsi (FK opsional)

| Tabel | Kolom | Modul pemilik baris |
|-------|-------|---------------------|
| `request_lingkup_item` | `item_id`, `request_lingkup_item_spesifikasi` | request-edit |
| `proc_req_item` | `item_id` | procurement-request-edit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request-edit` | baca `md_item` | `data_item_picklist` → `eprocMdItemService.listMdItemPicklist` |
| `procurement-request-edit` | baca `md_item` | sama |
| `request-view` | baca snapshot PR | Kolom spesifikasi dari `request_lingkup_item` |

Tidak boleh: `module('master-item', …)` dari Vue modul transaksi.

## Daftar option/action

| action_id | option | action | Deskripsi |
|-----------|--------|--------|-----------|
| `data_list` | data | list | Buka modul + meta |
| `data_insert` | data | insert | Tambah item |
| `data_update` | data | update | Ubah item |
| `data_delete` | data | delete | Hapus item |
| `data_picklist` | data | picklist | Picklist aktif (modul master) |
| `picklist_jenis_pengadaan` | picklist | jenis_pengadaan | Opsi Select jenis pengadaan |

## Dependensi Helper `_shared`

- `eprocMdItemService.ts` — list, picklist, map label
- `eprocMdHelpers.ts` — `MD_TABLE.item`

## Bukan Tanggung Jawab Modul Ini

- Menyimpan snapshot harga/nama di transaksi (dilakukan di baris PR/ProcReq).
- Integrasi RUP/plan-edit (fase berikutnya).
