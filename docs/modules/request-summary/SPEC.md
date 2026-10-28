# SPEC: request-summary

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (kebutuhan unit → pengadaan) |
| Requirement | FSD-3.2–3.3 — pantau rincian kebutuhan lintas PR |

## Tujuan Modul

**Menu:** section **Pre Procurement** (`010;Pre Procurement`), di bawah Request Masuk.

**Summary Kebutuhan (`request-summary`)** menampilkan **satu baris per item kebutuhan** (`request_lingkup_item`) dari seluruh Purchase Request — baik kontrak **lumpsum** maupun rincian barang/jasa — lengkap dengan kolom identitas **PR** (nomor, unit, status, jenis kontrak). Digunakan tim pengadaan untuk melihat agregat kebutuhan lintas unit sebelum/saat konsolidasi.

Bukan pengganti `request-inbox` (antrian review PR) maupun form PR unit.

## Flow

1. Pengguna membuka modul → `summary_list` (paginasi, filter, urut server).
2. Setiap baris = satu `request_lingkup_item` + header PR + lingkup + jenis kontrak.
3. **Hanya PR `request_status = disetujui`** pada unit se-`instansi_id` actor (lintas unit; bukan scope jabatan pribadi).
4. Filter: tahun, unit, jenis kontrak (lumpsum / non-lumpsum), kata kunci.
5. Klik nomor/judul PR atau tombol **Detail** (kolom Aksi) membuka detail di modul `request-view` (tab).
6. Ekspor CSV sesuai filter aktif (UI).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Baca daftar + ekspor |
| `approver`, `executive` | Baca |

## Requirement yang Dicakup

- Ringkasan kebutuhan lintas PR untuk pengadaan
- FSD-3.2 — request sebagai sumber item pengadaan

## Tabel DB

### Ditulis

Tidak ada.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `request_lingkup_item`, `request_lingkup` | `request` | Baris kebutuhan |
| `request`, `request_detail` | `request` | Nomor PR, status, jenis kontrak |
| `organisasi` | struktur | Nama unit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` / `request-view` | baca | Knex; buka detail lewat `openModule` |
| `request-inbox` | tetangga menu | Tidak saling panggil API |

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | `data` | `list` | Bootstrap | 0 |
| `summary_list` | `summary` | `list` | Daftar item + summary kartu | 0 |

## Dependensi Helper `_shared`

`eprocTenant`, `eprocStruktur`, `eprocRequestHelpers` (`isJenisKontrakLumpsum`), `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Review / tandai siap / buat ProcReq (`request-inbox`, `procurement-request-edit`)
- CRUD PR (`request`, `request-edit`)
