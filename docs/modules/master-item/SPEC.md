# SPEC: master-item

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Modul Master Item (picklist transaksi) |
| Requirement | Katalog barang/jasa referensi untuk PR dan ProcReq |

## Tujuan Modul

Modul ini mengelola **katalog item bertingkat** per tenant. Satu baris adalah **kelompok** (pengelompokan, boleh punya subkategori) atau **item** (satuan dan harga, bisa dipilih di transaksi). Contoh nomor tampilan: `1` Barang, `1.1` Barang Konstruksi, `1.1.1` Alat Berat, `2` Jasa Konsultasi, `2.1` …. Nomor tidak disimpan; dihitung dari urutan saudara.

Level atas wajib punya **jenis pengadaan**. Empat pilihan itu (Barang, Pekerjaan Konstruksi, Jasa Lainnya, Jasa Konsultansi, plus jenis lain bila ada) berasal dari master jenis pengadaan, bukan baris katalog. Layar pohon menampilkannya sebagai level pertama. Subkategori mengikutinya. Mengubah jenis pada satu simpul menurunkan nilai yang sama ke seluruh cabang di bawahnya.

Item aktif dipakai sebagai nilai awal di Purchase Request dan Procurement Request. Kelompok tidak masuk picklist transaksi. Vue modul transaksi tidak memanggil modul ini.

## Flow

1. Admin membuka **Master Data → Master Item** (`data_list`). Daftar berbentuk pohon (bukan halaman terpisah).
2. **Tambah kelompok** di level atas: pilih jenis pengadaan. **Tambah subkategori** pada satu baris: jenis mengikuti induk. Tipe bisa diubah menjadi item bila baris itu yang akan dipilih di transaksi.
3. **Tambah item**: satuan dan harga wajib; boleh di level atas atau di bawah kelompok.
4. Filter jenis dan kata kunci (termasuk nomor `1.1`) menyisakan cabang beserta leluhurnya. Nomor tidak dihitung ulang.
5. Hapus ditolak bila masih ada subkategori, atau baris masih dipakai permintaan / pengadaan.
6. Modul transaksi memuat picklist lewat `data_item_picklist` di handler masing-masing (`request-edit`, `procurement-paket-edit`). Tanpa parameter: hanya `item_tipe = item`, label `nomor nama` plus jalur leluhur. `item_tipe=kelompok` mengembalikan induk untuk dialog tambah item. Item baru boleh diletakkan di bawah kelompok (mewarisi jenisnya) atau di level atas dengan jenis dari form.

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
| `md_item` | Katalog tenant. `parent_item_id` (null = level atas), `item_tipe` (`kelompok` \| `item`), `item_urut` (urutan saudara). `jenis_pengadaan_id` wajib untuk level atas; anak mewarisi induk (skrip `327`) |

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
| `data_list` | data | list | Pohon katalog + `summary.hierarchy_ready` |
| `data_insert` | data | insert | Tambah kelompok atau item |
| `data_update` | data | update | Ubah; jenis diturunkan ke subkategori |
| `data_delete` | data | delete | Hapus bila tidak punya anak dan tidak dipakai transaksi |
| `data_picklist` | data | picklist | Picklist item aktif (tanpa kelompok) |
| `picklist_jenis_pengadaan` | picklist | jenis_pengadaan | Opsi Select jenis pengadaan |

## Dependensi Helper `_shared`

- `eprocMdItemService.ts` — list, picklist (item atau kelompok), label nomor + jalur, insert di bawah kelompok
- `eprocMdItemTree.ts` — nomor `1.1.1`, jalur leluhur, siklus induk
- `eprocMdHelpers.ts` — `MD_TABLE.item`
- `apps/mod/master-item/helpers.ts` — re-ekspor pohon + validasi tipe/urut form master

## Bukan Tanggung Jawab Modul Ini

- Menyimpan snapshot harga/nama di transaksi (dilakukan di baris PR/ProcReq).
- Menawarkan kelompok sebagai barang yang dibeli (picklist item tetap hanya `item`; kelompok hanya sebagai induk saat tambah item).
- Integrasi RUP/plan-edit (fase berikutnya).
