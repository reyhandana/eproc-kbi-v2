# SPEC: request-inbox

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3 — pembentukan ProcReq) |
| Requirement | FSD-3.2–3.3; flow PR disetujui → review pengadaan → konsolidasi/pemecahan ke ProcReq |

## Tujuan Modul

**Menu:** section **Pre Procurement** (`010;Pre Procurement`).

**Request Masuk (request-inbox)** adalah pusat penerimaan untuk **tim pengadaan**: menampung semua Purchase Request (`request`) yang sudah **disetujui** lewat approval internal unit/keuangan, menampilkan ringkasan kebutuhan (qty, nilai, prioritas, progres alokasi), memverifikasi PR (tandai siap dikonsolidasi), lalu membuka pembentukan **Procurement Request** (langsung / konsolidasi) di modul `procurement-request-edit`.

Modul ini **bukan** form PR unit (`request` / `request-edit`) dan **bukan** daftar ProcReq (`procurement-request`).

## Flow

1. PR unit berstatus `disetujui` muncul di inbox untuk seluruh unit pada **`instansi_id` yang sama** dengan penempatan jabatan pengguna (bukan hanya unit/jabatan sendiri; filter server: `request_status = disetujui` + `organisasi.instansi_id`).
2. Klik judul / ikon mata membuka modul **`request-view`** (tab baru) untuk review spesifikasi, item, lampiran.
3. **Tandai siap dikonsolidasi** (`inbox_mark_ready`) dari daftar (ikon centang pada status `menunggu_review`) mengisi `request_reviewed_at` / `request_reviewed_by`.
4. PR siap dapat dipilih (checkbox) atau tombol **Buat Paket** per baris; membuka `procurement-request-edit` dengan objek PR penuh (`request_seed`) + pola `pr_langsung` / `konsolidasi`. Form menempatkan objek itu di Select dan memilihnya langsung.
5. Setelah item dialokasikan ke ProcReq aktif, status inbox turunan menjadi **Diproses** (hitung dari `proc_req_item_source`, bukan ubah `request_status`).

### Status inbox (turunan UI)

| Kode | Arti |
|------|------|
| `menunggu_review` | Disetujui, belum ditinjau pengadaan, belum ada alokasi aktif |
| `siap_dikonsolidasi` | Sudah ditinjau (`request_reviewed_at` terisi), masih ada sisa qty |
| `diproses` | Ada alokasi aktif ke ProcReq (`sebagian` / `penuh`) |

Hanya baris `siap_dikonsolidasi` yang boleh dicentang untuk konsolidasi.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | List, detail, tandai siap, ekspor |
| `approver-pengadaan`, `executive` | Baca daftar/detail (tanpa tandai siap / buat paket) |
| `approver` | Baca daftar/detail (opsional pantau) |

## Requirement yang Dicakup

- Flow pengadaan Tahap 3 — PR disetujui → ProcReq (konsolidasi / pemecahan / langsung)
- FSD-3.2 — request disetujui sebagai sumber pengadaan
- FSD-3.3 — monitoring status / progres alokasi

## Tabel DB

### Ditulis

| Tabel / kolom | Fungsi |
|---------------|--------|
| `request.request_reviewed_at` | Waktu verifikasi pengadaan |
| `request.request_reviewed_by` | `fw_users.user_id` yang menandai siap |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `request`, `request_detail`, `request_lingkup`, `request_lingkup_item`, `request_dokumen` | `request` | Daftar & detail inbox |
| `organisasi` | struktur | Nama unit |
| `proc_req`, `proc_req_item`, `proc_req_item_source` | `procurement-request` | Progres alokasi qty |
| `fw_users` | framework | Nama reviewer / pemohon |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` / `request-view` | baca PR disetujui; buka detail | Knex di handler inbox; UI buka tab `request-view` via `useRequestView` |
| `procurement-request-edit` | buka form draft | `modulesStore.openModule` + payload `request_seed` / `pola` (bukan `module('…')` API) |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue untuk data bisnis.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Bootstrap modul | developer, tim-pengadaan, approver, executive | 0 |
| `inbox_list` | `inbox` | `list` | Daftar PR disetujui + summary | sama | 0 |
| `inbox_get` | `inbox` | `get` | Detail + item + progres | sama | 0 |
| `inbox_mark_ready` | `inbox` | `mark_ready` | Tandai siap dikonsolidasi | developer, tim-pengadaan | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| (MVP) tidak mengirim notifikasi khusus | — | — |

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocProcReqHelpers` (`alokasiStatus`, `PROC_REQ_STATUS_LEPAS_ALOKASI`)
- `eprocStruktur` (organisasi), `fwModuleHelpers`, `fwUserFacingErrors`
- `eprocAudit` (jejak `inbox_mark_ready` bila `audit_log` ada)

## Bukan Tanggung Jawab Modul Ini

- CRUD / submit / approval PR unit (`request`, `request-edit`, `request-approval`)
- Simpan ProcReq / alokasi qty (`procurement-request-edit`)
- Pembentukan paket dari ProcReq (`paket`)
