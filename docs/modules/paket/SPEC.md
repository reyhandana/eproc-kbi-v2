# SPEC: paket

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 09 Task 2 — Stage registry + dispatcher + UI) |
| Plan | `docs/plans/09-paket.md` |
| Requirement | FSD-4.2–4.5, FSD-5.4.1 (resolusi profil evaluasi); Tech Spec §4 / §6.1 (`paket*`) / §7; Stage Architecture dok. 05 §1–4 |

## Tujuan Modul

> **Catatan istilah (2026-10-01):** sejak modul `procurement-request`, *Procurement Request* adalah dokumen tersendiri yang dibentuk tim pengadaan dari RUP/PR (lihat `docs/modules/procurement-request/SPEC.md`). Pembentukan Paket dari ProcReq disetujui (`paket_proc_req`) diimplementasikan 2026-10-01 — lihat bagian *Paket dari Procurement Request* di bawah. Jalur lama (PR `paket_request` / paket RUP) tetap dikenali oleh `paket_insert`.


Modul ini adalah **jantung siklus pengadaan**: membentuk **paket** (Procurement Request) dari **satu/banyak `request`** disetujui dan/atau **`plan_item` saja** (plan-only), menyimpan dokumen paket (TOR/KAK, HPS rahasia, undangan, BA, hasil evaluasi, penetapan), dan **mengorkestrasi tahap** lewat Stage Registry internal di dalam boundary `module_id = paket` (bukan `fw_modules` terpisah per tahap).

Plug-and-play tahap = sub-handler di `apps/mod/_shared/paketStages/` yang di-resolve lewat dispatcher `option=stage` + otorisasi granular `stage_{tahap_kode}_{open|submit|close|summary}`. Modul tetangga (tender/bidding/evaluasi/kontrak) berinteraksi lewat **tabel domain bersama** (`paket_tahap` sebagai SSOT status), bukan panggilan handler antar-modul.

## Paket dari Procurement Request (2026-10-01)

- **Wadah**: satu paket memuat satu atau beberapa ProcReq berstatus `disetujui` yang **metodenya sama**; satu ProcReq hanya berada di satu paket aktif (`paket_proc_req`, unik parsial `aktif`).
- **Bentuk Paket** (daftar → dialog pilih ProcReq → form tab `paket-edit`): `paket_insert` dengan `proc_req_ids[]` mengunci ProcReq (`FOR UPDATE`), menyalin header (judul, HPS = Σ, TKDN/KBLI, jenis, kategori, anggaran, lokasi), item (snapshot `paket_item`), tahap (`paket_tahap` + jadwal), persyaratan, tim, penyedia, dokumen; paket `draft`, ProcReq → `menjadi_paket` (+ riwayat), `paket_status_history`, audit.
- **Status** tetap (`draft, published, berjalan, evaluasi, selesai, dibatalkan, tender_ulang`). Ubah hanya saat `draft`; **Umumkan** (`paket_publish`) dari `draft`.
- **Batalkan** (`paket_cancel`, alasan wajib; dari draft/published/berjalan/evaluasi, tidak boleh bila sudah ada kontrak): paket `dibatalkan`, ProcReq dilepas kembali `disetujui`, penyedia diundang diberi tahu (gagal-diam).
- **Tender ulang** (`paket_retender`): paket baru `draft` (`paket_parent_id`, `paket_tender_ke + 1`) berisi data yang sama; ProcReq dipindah; paket lama `tender_ulang`.
- **Daftar** (`paket_list`): tab per metode + jumlah, 4 kartu (total, HPS, berjalan, draft), filter tahun/unit/status/pengumuman/kata kunci, urut server (whitelist), `summary` (status_counts, metode_counts, total_hps, opsi).
- **Detail** (`paket_get`): hero + informasi + ProcReq sumber + item + jadwal + persyaratan + dokumen + riwayat status + tim/penyedia + riwayat tender (induk/turunan) + aktivitas; bagian **Proses Pengadaan** = ruang kerja tahap lama (`PaketWorkspace.vue`, Stage Engine tidak berubah).
- **Penyedia diundang**: `tender_undangan` kini juga membaca `paket_vendor` selain `request_vendor`.
- DDL: `docs/database/script/143_alter_paket_proc_req.sql`; registrasi/RBAC: `144_insert_paket_edit_module.sql` (juga memperbaiki RBAC `stage_masa_sanggah_*`).
- Action baru: `paket_update`, `paket_cancel`, `paket_retender`, `paket_proc_req_picklist`. Event UI: `fw:paket-saved`.

## Flow

### Pembentukan paket (`paket_insert`)

1. Tim Pengadaan memilih **`request_ids[]`** (0..N, status `disetujui`) dan/atau **`plan_item_id`** (status `disetujui`). Wajib minimal satu sumber. Picklist: `paket_request_picklist`, `paket_plan_item_picklist`.
2. Handler mengunci `metode_id`: payload Tim, else metode request pertama, else metode plan_item. Kosong → `422`. Insert `paket` (+ `plan_item_id` bila ada) dan baris **`paket_request`** per request; status awal `draft`.
3. **Resolusi `evaluasi_metode_id`** (urutan wajib):
   1. `metode.evaluasi_metode_id` bila terisi;
   2. else `jenis_pengadaan.evaluasi_metode_id` bila `jenis_pengadaan_id` diberikan di payload insert;
   3. else params `evaluasi_metode_id`; else **null** (boleh dilengkapi lewat `paket_ubah_evaluasi_metode` sebelum evaluasi).
4. **Materialisasi `paket_tahap`**: salin baris `metode_tahap` dengan **`metode_tahap_default = true`** untuk `metode_id` paket, urut `metode_tahap_urutan` → `paket_tahap_urutan`, status awal `pending`. Tahap non-default tidak ikut otomatis. Bila 0 baris default → `422` (pesan: tidak ada tahap default pada metode).
5. Buat baris `paket_detail` 1:1 (tanggal mulai/publish/selesai masih kosong sampai publish/selesai).

**Aturan N:M:** satu request boleh masuk beberapa paket; satu paket boleh banyak request; paket boleh tanpa request (hanya `plan_item_id`).
### Publish & jalankan tahap

1. `paket_publish`: set `paket_status = published`, isi `paket_detail.paket_tanggal_publish` (+ mulai).
2. `stage.open` (authorize `stage_{kode}_open`): hanya dari `pending` → `ongoing` + `paket_tahap_dibuka_pada`; paket `published`/`draft` → `berjalan`; buka `evaluasi_teknis` → `paket_status = evaluasi`. Panggil `StageModule.onOpen` (stub no-op di MVP).
3. `stage.submit` — payload echo di stub MVP.
4. `stage.close` (`log=1`): `validateCanClose` → `onClose` → `closed` + `paket_tahap_ditutup_pada`; notifikasi `eprocNotify`; **`activateNextStage`** = kembalikan info tahap `pending` berikutnya **tanpa auto-open**.
5. **Skip opsional:** `stage.close` dengan `skip=true` pada tahap `metode_tahap_wajib=false` yang masih `pending` → status `skipped` (tanpa wajib open). Flag wajib/tampil dibaca lewat join `metode_tahap` (kolom tidak diduplikasi ke `paket_tahap`).
6. Bila semua tahap **wajib** `closed` dan opsional tidak `pending`/`ongoing` → `paket_status = selesai` + tanggal selesai.
7. Akhir alur lain: `dibatalkan` | `tender_ulang` (belum di MVP Task 2).

### Dokumen paket

1. Tim mengunggah TOR/KAK, HPS, undangan, BA, hasil evaluasi, dokumen penetapan (`paket_dokumen_*`).
2. **HPS**: `paket_dokumen_jenis = hps` → wajib `paket_dokumen_rahasia = true`.
3. Versi dokumen dicatat di `paket_dokumen_versi` (auto-increment per jenis).

### Ubah profil evaluasi

- `paket_ubah_evaluasi_metode` ditolak `422` bila `paket_status` ∈ `{evaluasi, selesai}` **atau** ada tahap `evaluasi_teknis` berstatus `ongoing`/`closed`.

### Mapping stub Stage (Task 2) ↔ `tahap.tahap_kode` seed FSD-4.2

Stub registry memakai **kode underscore seed**, bukan kebab:

| Stub | `tahap_kode` | `action_id` contoh | `uiComponent` |
|------|--------------|-------------------|---------------|
| aanwijzing | `aanwijzing` | `stage_aanwijzing_*` | `StageStubPanel` |
| e-bidding | `e_bidding` | `stage_e_bidding_*` | `StageStubPanel` |
| reverse auction | `reverse_auction` | `stage_reverse_auction_*` | `StageStubPanel` (hook nyata: ringkasan/validasi lelang) |
| evaluasi teknis | `evaluasi_teknis` | `stage_evaluasi_teknis_*` | `StageStubPanel` |
| klarifikasi / negosiasi | `klarifikasi_negosiasi` | `stage_klarifikasi_negosiasi_*` | `StageStubPanel` |
| penetapan pemenang | `penetapan_pemenang` | `stage_penetapan_pemenang_*` | `StageStubPanel` (hook nyata: hard-close bila `penetapan` status `ditetapkan`) |
| po / spk | `po_spk` | `stage_po_spk_*` | `StageStubPanel` (hook nyata: hard-close bila baris `po_spk` ada untuk kontrak paket) |
| agreement | `agreement` | `stage_agreement_*` | `StageStubPanel` (hook nyata: hard-close bila baris `agreement` ada) |
| bast | `bast` | `stage_bast_*` | `StageStubPanel` (hook nyata: hard-close bila BAST `approved`) |

Katalog penuh seed tetap di `tahap`; materialisasi per paket hanya yang terpetakan di `metode_tahap`. Action RBAC = sembilan kode di atas (skrip 044 + `074` untuk `reverse_auction`).

### Status / state

**Paket:** `draft` → `published` → `berjalan` → `evaluasi` → `selesai` \| `dibatalkan` \| `tender_ulang`

**Tahap (`paket_tahap`):** `pending` → `ongoing` → `closed` \| `skipped`

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Bentuk/publish paket, dokumen, orkestrasi tahap (hampir semua stage_*) |
| `pemeriksa-bast` | BAST: open/submit/close/summary (selain developer) |
| `executive` | Baca daftar/detail/dokumen (opsional monitoring) |

## Requirement yang Dicakup

- FSD-4.2 — katalog tahap & pemetaan metode–tahap (materialisasi `paket_tahap`)
- FSD-4.3 — pembentukan paket dari request disetujui + status paket
- FSD-4.4 — dokumen paket; HPS rahasia
- FSD-4.5 — monitoring (baca untuk executive; dashboard di modul lain)
- FSD-5.4.1 — resolusi default `evaluasi_metode` metode → jenis → manual
- Tech Spec §4 / §6.1 / §7 — tabel `paket*` + matriks grup
- dok. 05 §1–4 — Stage Registry, kontrak StageModule, dispatcher `option=stage`, RBAC granular

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `paket` | Header paket + status + HPS + FK request/metode/evaluasi + PIC | `tenant_id` |
| `paket_detail` | Tanggal mulai/publish/selesai (1:1) | `tenant_id`; PK = `paket_id` |
| `paket_tahap` | Instance tahap per paket (SSOT status) | `tenant_id`; UNIQUE `(paket_id, tahap_id)`, `(paket_id, paket_tahap_urutan)` |
| `paket_dokumen` | TOR/KAK, HPS (rahasia), undangan, BA, hasil evaluasi, penetapan | `tenant_id` |

**Tidak** ada `vendor_id` di `paket` (penetapan pemenang = Plan 13). **Tidak** membuat tabel `aanwijzing` / `bidding_*` di skrip ini.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `request` | `request` | Sumber pembentukan (status `disetujui`) |
| `metode` / `metode_tahap` / `tahap` | `master-data` | Salin metode + materialisasi tahap + flag wajib |
| `evaluasi_metode` / `jenis_pengadaan` | `master-data` | Resolusi & override profil evaluasi |
| `fw_users` / `fw_group_has_users` | framework | FK PIC / audit / groups di StageContext |
| `fw_notifikasi` | framework | via `eprocNotify` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` | baca | Knex `request` status `disetujui` |
| `master-data` | baca | `metode`, `metode_tahap`, `tahap`, `evaluasi_metode`, `jenis_pengadaan` |
| `tender` | tulis tabel anak | Neighbor tulis `aanwijzing*` dari handler mereka; baca `paket_tahap` |
| `bidding` | tulis tabel anak | `bidding_*` / `lelang*` — bukan UI submit harga di modul ini |
| `evaluasi` | tulis / baca | `evaluasi_*`; hormati `evaluasi_metode_id` paket |
| `penetapan` | tulis | `penetapan`, `pic` (Plan 13) |
| `kontrak` | tulis | `kontrak`, `bast` document rows; close BAST lewat stage di sini |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tetangga baca/tulis `paket` / `paket_tahap` langsung dari handler mereka. Tidak ada proxy Vue antar-modul. |

## Daftar option/action

### Inti paket (skrip 043)

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | `developer`, `tim-pengadaan`, `executive`, `pemeriksa-bast` | 0 |
| `paket_list` | `paket` | `list` | Daftar paket | sama baca + `tim-pengadaan` | 0 |
| `paket_get` | `paket` | `get` | Detail + tahap + dokumen | sama | 0 |
| `paket_insert` | `paket` | `insert` | Bentuk paket dari request + materialisasi tahap | `developer`, `tim-pengadaan` | 1 |
| `paket_publish` | `paket` | `publish` | Terbitkan paket | `developer`, `tim-pengadaan` | 1 |
| `paket_ubah_evaluasi_metode` | `paket` | `ubah_evaluasi_metode` | Override profil evaluasi (sebelum evaluasi) | `developer`, `tim-pengadaan` | 1 |
| `paket_request_picklist` | `paket` | `request_picklist` | Request `disetujui` tanpa paket | `developer`, `tim-pengadaan` | 0 |
| `paket_metode_picklist` | `paket` | `metode_picklist` | Metode pengadaan saat insert | `developer`, `tim-pengadaan` | 0 |
| `paket_evaluasi_metode_picklist` | `paket` | `evaluasi_metode_picklist` | Profil evaluasi | `developer`, `tim-pengadaan` | 0 |
| `paket_dokumen_list` | `paket_dokumen` | `list` | Daftar dokumen paket | baca groups | 0 |
| `paket_dokumen_insert` | `paket_dokumen` | `insert` | Unggah dokumen (HPS → rahasia) | `developer`, `tim-pengadaan` | 1 |
| `paket_dokumen_delete` | `paket_dokumen` | `delete` | Hapus dokumen | `developer`, `tim-pengadaan` | 1 |

### Stage granular (skrip 044)

Routing HTTP: `POST /api/m/paket/stage/{open\|submit\|close\|summary}` dengan `paket_tahap_id` di `data`. Otorisasi memakai `action_id = stage_{tahap_kode}_{action}` (resolve kode dari join `tahap` — **bukan** `stage_open` generik).

| action_id pattern | option | action | Group | log |
|-------------------|--------|--------|-------|-----|
| `stage_{kode}_open` | `stage` | `open` | `developer`, `tim-pengadaan` (+ `pemeriksa-bast` untuk `bast`) | 0 |
| `stage_{kode}_submit` | `stage` | `submit` | sama | 0 |
| `stage_{kode}_close` | `stage` | `close` | sama | **1** |
| `stage_{kode}_summary` | `stage` | `summary` | sama | 0 |

`{kode}` MVP + Fase 3: `aanwijzing`, `e_bidding`, `reverse_auction`, `evaluasi_teknis`, `klarifikasi_negosiasi`, `penetapan_pemenang`, `po_spk`, `agreement`, `bast`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Paket dipublish | `eprocNotify` → `fw_notifikasi` | PIC paket / aktor |
| Tahap ditutup / dilewati (`stage_*_close`, `log=1`) | `fw_log_activity` + `eprocNotify` | PIC / aktor |
| BAST ditutup | notifikasi + approval bila dikonfigurasi (stub `producesApproval`) | `pemeriksa-bast`, PIC |

## Dependensi Helper `_shared`

- `EprocDomainCard.vue` — chrome Card list/workspace (pola `master-metode`)
- `fwModuleHelpers` (`listResponse`, `applyKeywordIlike`, `parsePageLimit`)
- `fwUserFacingErrors` / `errValidate`
- `eprocNotify`, `eprocAudit`, `eprocTenant`
- **Bukan** Stage Registry di `_shared` — registry hidup di `apps/mod/_shared/paketStages/`

## Bukan Tanggung Jawab Modul Ini

- UI/API submit harga / ronde bidding vendor → `bidding`
- Skoring komponen & hitung `evaluasi_hasil` → `evaluasi`
- Penetapan pemenang + `vendor_id` pemenang → `penetapan` (Plan 13)
- Dokumen kontrak legal / pola closure penuh → `kontrak`
- CRUD master metode/tahap/profil evaluasi → `master-data`
- Approval request & reserve saldo → `request`
- Tabel anak tahap (`aanwijzing`, `bidding_ronde`, `bast`, …) — dibuat di plan modul pemiliknya; stub Task 2 hanya lifecycle SSOT di `paket_tahap`
