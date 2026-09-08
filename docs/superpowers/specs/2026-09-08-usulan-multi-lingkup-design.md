# Design: Multi ruang lingkup + rincian kebutuhan usulan

| Field | Nilai |
|-------|-------|
| Status | Implemented — menunggu apply `082_create_usulan_lingkup_tables.sql` |
| Tanggal | 2026-09-08 |
| Modul | `usulan`, `usulan-edit`, `usulan-view` |
| Requirement | FSD-3.2 (ruang lingkup, HPS/OE); PRD §5.3 |
| SPEC yang diubah | `docs/modules/usulan/SPEC.md`, `usulan-edit/SPEC.md`, `usulan-view/SPEC.md` |

## 1. Tujuan

Satu usulan boleh punya **banyak ruang lingkup**. Setiap lingkup punya nama, uraian, dan **tabel rincian kebutuhan** (barang/jasa, qty, satuan, harga satuan, subtotal). **Total HPS/OE header** = jumlah seluruh subtotal. User tidak mengisi HPS manual.

Justifikasi penunjukan, “penunjukan ke”, dan potensi kenaikan harga **tetap satu kali di level usulan** (`usulan_detail`).

## 2. Keputusan yang disepakati

| Topik | Keputusan |
|-------|-----------|
| Sumber HPS | A — `usulan.usulan_hps` = `SUM(usulan_lingkup_item.usulan_lingkup_item_subtotal)` |
| Isi per lingkup | A — nama + uraian + tabel rincian |
| Justifikasi | Tetap di `usulan_detail` (bukan per lingkup) |
| Syarat submit | A — ≥1 lingkup; setiap lingkup ≥1 baris; HPS hasil jumlah **> 0** |
| Penyimpanan | 1 — tabel anak `usulan_lingkup` + `usulan_lingkup_item` |
| Payload API | Nested `lingkup[]` pada `usulan_insert` / `usulan_update` (bukan action baru) |
| Cakupan | Tidak mengubah modul `paket` / `kontrak` (tetap baca `usulan_hps`) |

## 3. Model data

`usulan` 1—N `usulan_lingkup` 1—N `usulan_lingkup_item`

Skrip baru: `docs/database/script/082_create_usulan_lingkup_tables.sql` (idempoten, `DB_PG_SCHEMA`, PK/FK/audit mengikuti pola `040_create_usulan_tables.sql`).

### 3.1 `usulan_lingkup`

| Kolom | Tipe | Aturan |
|-------|------|--------|
| `usulan_lingkup_id` | UUID PK | `gen_random_uuid()` |
| `usulan_id` | UUID NOT NULL | FK → `usulan` `ON DELETE CASCADE` |
| `tenant_id` | UUID NOT NULL | Isolasi baris |
| `usulan_lingkup_nama` | VARCHAR(255) NULL | Nama pendek; wajib terisi saat submit |
| `usulan_lingkup_uraian` | TEXT NULL | Uraian lingkup pekerjaan |
| `usulan_lingkup_urutan` | INT NOT NULL DEFAULT 1 | Urutan tampil (1-based) |
| audit | `created_by` / `updated_by` / `approved_by` / `created_at` / `updated_at` | Pola §6.2 |

Indeks: `(tenant_id, usulan_id, usulan_lingkup_urutan)`.

### 3.2 `usulan_lingkup_item`

| Kolom | Tipe | Aturan |
|-------|------|--------|
| `usulan_lingkup_item_id` | UUID PK | `gen_random_uuid()` |
| `usulan_lingkup_id` | UUID NOT NULL | FK → `usulan_lingkup` `ON DELETE CASCADE` |
| `tenant_id` | UUID NOT NULL | Isolasi baris |
| `usulan_lingkup_item_nama` | VARCHAR(255) NULL | Barang/jasa; wajib saat submit |
| `usulan_lingkup_item_qty` | NUMERIC(18,4) NULL | Harus `> 0` saat submit |
| `usulan_lingkup_item_satuan` | VARCHAR(64) NULL | Teks bebas (Unit, Paket, …) |
| `usulan_lingkup_item_harga_satuan` | NUMERIC(18,2) NULL | `≥ 0` saat terisi; wajib saat submit |
| `usulan_lingkup_item_subtotal` | NUMERIC(18,2) NOT NULL DEFAULT 0 | Server: `qty × harga_satuan` bila keduanya angka; selain itu 0. Dibulatkan 2 desimal |
| `usulan_lingkup_item_urutan` | INT NOT NULL DEFAULT 1 | Urutan di dalam lingkup |
| audit | sama seperti induk | |

Indeks: `(usulan_lingkup_id, usulan_lingkup_item_urutan)`.

Tidak ada kolom `usulan_id` di item (hindari denormalisasi). Jumlah HPS lewat `JOIN usulan_lingkup`.

### 3.3 Kolom yang sudah ada

- `usulan.usulan_hps` — tetap ada; **hanya** diisi server dari SUM rincian. Payload klien `usulan_hps` **diabaikan**.
- `usulan_detail.usulan_justifikasi`, `usulan_penunjukan_ke`, `usulan_potensi_kenaikan_harga` — tidak berubah.
- `usulan_detail.usulan_ruang_lingkup` — **tidak di-drop**. Tidak ditulis lagi. Migrasi: tiap usulan yang masih punya teks non-kosong dan belum punya baris `usulan_lingkup` mendapat satu lingkup `nama = 'Lingkup 1'`, `uraian =` teks lama, **tanpa item**.

## 4. Alur simpan dan submit

### 4.1 Payload `lingkup` (insert/update)

Nama field = nama kolom DB. `usulan_lingkup_item_subtotal` dan `usulan_hps` tidak wajib (dihitung server).

```json
{
  "usulan_judul": "…",
  "detail": {
    "usulan_justifikasi": "…",
    "usulan_penunjukan_ke": "…",
    "usulan_potensi_kenaikan_harga": "…"
  },
  "lingkup": [
    {
      "usulan_lingkup_id": null,
      "usulan_lingkup_nama": "Perangkat end-user",
      "usulan_lingkup_uraian": "Laptop dan workstation kantor",
      "items": [
        {
          "usulan_lingkup_item_id": null,
          "usulan_lingkup_item_nama": "Laptop Business Class",
          "usulan_lingkup_item_qty": 20,
          "usulan_lingkup_item_satuan": "Unit",
          "usulan_lingkup_item_harga_satuan": 18500000
        }
      ]
    }
  ]
}
```

`usulan_lingkup_id` / `usulan_lingkup_item_id` diisi UUID yang sudah ada untuk baris yang dipertahankan; `null` = baris baru. ID yang tidak muncul di payload dihapus (replace-set dalam transaksi yang sama dengan header).

Urutan array = `usulan_lingkup_urutan` / `usulan_lingkup_item_urutan`.

### 4.2 Draf vs submit

| | Insert/update (draft / dikembalikan) | `usulan_submit` |
|--|--------------------------------------|-----------------|
| 0 lingkup | Diizinkan; `usulan_hps = 0` | Ditolak |
| Lingkup tanpa nama | Nama boleh kosong di draf | Setiap lingkup wajib nama (trim ≠ '') |
| Lingkup tanpa item | Diizinkan | Setiap lingkup ≥1 item |
| Item tidak lengkap | Diizinkan | Nama, satuan, `qty > 0`, `harga_satuan ≥ 0` |
| HPS | SUM (bisa 0) | SUM harus `> 0` |
| Justifikasi penunjukan | Tidak dicek di langkah ini | Tetap wajib jika metode penunjukan |
| Pagu / reserve / tim otomatis | Tidak | Tetap memakai `usulan_hps` hasil SUM |

Edit lingkup/item hanya jika status `draft` atau `dikembalikan` (sama dengan header).

### 4.3 `usulan_get`

Tambah `lingkup: UsulanLingkup[]` (terurut), tiap elemen berisi `items[]` terurut. Jangan mengandalkan `detail.usulan_ruang_lingkup` di UI baru.

### 4.4 Action RBAC

Tidak menambah `action_id`. Mutasi ikut `usulan_insert` / `usulan_update`. Baca ikut `usulan_get`.

## 5. UI

### 5.1 `usulan-edit` — Metode & anggaran

Field HPS menjadi **read-only** “Total HPS/OE” (format uang) + teks bahwa nilai dihitung dari rincian ruang lingkup.

### 5.2 `usulan-edit` — Lingkup dan justifikasi

1. Blok justifikasi (tidak pindah): justifikasi, penunjukan ke, potensi kenaikan harga; `Message` wajib jika metode penunjukan.
2. Kartu ruang lingkup (0..n). Tombol **Tambah ruang lingkup**. Per kartu: nama, uraian, hapus (Swal/konfirmasi).
3. Per kartu: `DataTable` rincian:

| No | Barang/Jasa | Qty | Satuan | Estimasi harga satuan | Subtotal |
|----|-------------|-----|--------|------------------------|----------|

Tambah baris / hapus baris. Qty & harga satuan numerik. Subtotal baris, subtotal kartu, dan **Total HPS/OE** dihitung di klien untuk tampilan; server yang berwenang saat simpan.

Validasi langkah (sebelum next): hanya justifikasi penunjukan (perilaku lama). Kelengkapan rincian dicek saat **Ajukan**.

### 5.3 Tinjau + `usulan-view`

- Tinjau: per lingkup — nama, jumlah baris, subtotal; plus total HPS; plus justifikasi.
- `usulan-view` tab Lingkup: kartu + tabel read-only + total.
- Daftar `usulan`: kolom HPS tetap dari header.

## 6. Error handling

Kode HTTP tetap `ERR_VALIDATE_422`. Pesan (tambah ke `USULAN_MSG`):

| Kunci | Pesan |
|-------|--------|
| `LINGKUP_REQUIRED` | Ruang lingkup wajib diisi sebelum pengajuan. |
| `LINGKUP_NAMA_REQUIRED` | Nama ruang lingkup wajib diisi. |
| `LINGKUP_ITEM_REQUIRED` | Setiap ruang lingkup wajib punya minimal satu rincian kebutuhan. |
| `LINGKUP_ITEM_INCOMPLETE` | Lengkapi nama, satuan, dan kuantitas rincian. |
| `LINGKUP_HARGA_INVALID` | Harga satuan tidak boleh negatif. |
| `HPS_ZERO` | Total HPS harus lebih besar dari nol. |

`requireHps` pada submit memakai nilai **hasil SUM di DB**, bukan payload. Ganti ambang: tolak jika tidak finite atau `≤ 0` (pesan `HPS_ZERO` / `HPS_INVALID`).

## 7. Tes

File utama: `apps/mod/usulan/helpers.test.ts` (helper murni: hitung subtotal/HPS, assert kelengkapan lingkup).

Kasus wajib:

1. `subtotal = qty × harga_satuan` (termasuk qty desimal, hasil 2 desimal).
2. HPS = jumlah subtotal lintas lingkup.
3. Submit helper lolos: 1 lingkup, 1 item valid, HPS > 0.
4. Gagal: 0 lingkup; lingkup tanpa item; nama/satuan/qty kosong atau qty ≤ 0; harga < 0; SUM = 0.
5. Justifikasi penunjukan tidak berubah.
6. Payload `usulan_hps` tidak dipakai untuk angka reserve (uji di helper: fungsi recalc mengabaikan angka luar).

## 8. Bukan tanggung jawab

- Membentuk paket dari rincian (hanya salin `usulan_hps` seperti sekarang).
- Master satuan / katalog barang.
- Justifikasi per lingkup.
- Menghapus kolom `usulan_detail.usulan_ruang_lingkup` di skrip ini.
- Action API terpisah per baris lingkup/item.

## 9. File yang tersentuh (rencana implementasi)

- `docs/database/script/082_create_usulan_lingkup_tables.sql`
- `docs/modules/usulan/SPEC.md` + `CHANGELOG.md` (dan edit/view)
- `docs/requirement/04-Technical-Specification.md` §6.1 katalog `usulan_lingkup` / `usulan_lingkup_item`
- `apps/mod/_shared/eprocUsulanHelpers.ts`
- `apps/mod/_shared/eprocUsulanService.ts`
- `apps/mod/usulan/helpers.test.ts`
- `apps/mod/usulan-edit/usulan-edit.vue` (+ css bila perlu)
- `apps/mod/usulan-view/usulan-view.vue`
- `apps/mod/usulan/usulan.vue` hanya jika daftar perlu ringkasan (default: tidak)
