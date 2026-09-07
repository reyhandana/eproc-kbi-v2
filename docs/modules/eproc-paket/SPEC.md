# SPEC: eproc-paket

| Field | Nilai |
|-------|-------|
| Status | Draft (Plan 09 Task 1 — SPEC + DDL) |
| Plan | `docs/plans/09-eproc-paket.md` |
| Requirement | FSD-4.2–4.5, FSD-5.4.1 (resolusi profil evaluasi); Tech Spec §4 / §6.1 (`paket*`) / §7; Stage Architecture dok. 05 §1–3 |

## Tujuan Modul

Modul ini adalah **jantung siklus pengadaan**: membentuk **paket** dari usulan yang sudah `disetujui`, menyimpan dokumen paket (TOR/KAK, HPS rahasia, undangan, BA, hasil evaluasi, penetapan), dan **mengorkestrasi tahap** lewat Stage Registry internal di dalam boundary `module_id = eproc-paket` (bukan `fw_modules` terpisah per tahap).

Plug-and-play tahap = sub-handler di `apps/mod/eproc-paket/stages/` yang di-resolve lewat dispatcher `option=stage` + otorisasi granular `stage_{tahap_kode}_{open|submit|close|summary}`. Modul tetangga (tender/bidding/evaluasi/kontrak) berinteraksi lewat **tabel domain bersama** (`paket_tahap` sebagai SSOT status), bukan panggilan handler antar-modul.

## Flow

### Pembentukan paket (`paket_insert`)

1. Tim Pengadaan memilih usulan berstatus **`disetujui`** (baca tabel `usulan` — bukan `module('eproc-usulan')`).
2. Handler menyalin data terkunci: judul → `paket_judul`, HPS → `paket_hps`, `metode_id`, `tenant_id`, `usulan_id`; status awal `draft`.
3. **Resolusi `evaluasi_metode_id`** (urutan wajib):
   1. `metode.evaluasi_metode_id` bila terisi;
   2. else `jenis_pengadaan.evaluasi_metode_id` bila `jenis_pengadaan_id` diberikan di payload insert (usulan MVP belum punya kolom jenis — opsional di payload);
   3. else **null** → wajib dipilih manual (`paket_ubah_evaluasi_metode` atau isi saat insert) sebelum evaluasi berjalan / sebelum publish bila bisnis mengharuskan profil terpasang.
4. **Materialisasi `paket_tahap`**: salin baris `metode_tahap` untuk `metode_id` paket, urut `metode_tahap_urutan` → `paket_tahap_urutan`, status awal `pending`. Tahap opsional (`metode_tahap_wajib=false`) boleh di-`skipped` di Task 2.
5. Buat baris `paket_detail` 1:1 (tanggal mulai/publish/selesai masih kosong sampai publish/selesai).

### Publish & jalankan tahap

1. `paket_publish`: set `paket_status = published`, isi `paket_detail.paket_tanggal_publish` (+ mulai bila relevan).
2. Saat tahap pertama dibuka (`stage.open` + authorize `stage_{kode}_open`): `paket_tahap_status = ongoing`, `paket_tahap_dibuka_pada`; status paket → `berjalan`.
3. `stage.submit` — payload sesuai kontrak StageModule (stub no-op di Task 2).
4. `stage.close` (`log=1`): validasi `validateCanClose`; `closed` + `paket_tahap_ditutup_pada`; notifikasi; `activateNextStage` (hormati wajib/opsional). Saat masuk tahap evaluasi → `paket_status = evaluasi`.
5. Akhir alur: `selesai` | cabang `dibatalkan` | `tender_ulang`.

### Dokumen paket

1. Tim mengunggah TOR/KAK, HPS, undangan, BA, hasil evaluasi, dokumen penetapan (`paket_dokumen_*`).
2. **HPS**: `paket_dokumen_jenis = hps` → wajib `paket_dokumen_rahasia = true` (tidak terlihat vendor).
3. Versi dokumen dicatat di `paket_dokumen_versi`.

### Ubah profil evaluasi

- `paket_ubah_evaluasi_metode` hanya sebelum paket masuk `evaluasi` / penetapan — tolak `422` bila sudah evaluasi berjalan (Tech Spec §7.3).

### Mapping stub Stage (Task 2) ↔ `tahap.tahap_kode` seed FSD-4.2

Stub registry memakai **kode underscore seed**, bukan kebab Vue-folder saja:

| Stub / folder konsep | `tahap_kode` (seed 030) | `action_id` contoh |
|----------------------|-------------------------|-------------------|
| aanwijzing | `aanwijzing` | `stage_aanwijzing_*` |
| e-bidding / bidding | `e_bidding` | `stage_e_bidding_*` |
| evaluasi teknis | `evaluasi_teknis` | `stage_evaluasi_teknis_*` |
| klarifikasi / negosiasi | `klarifikasi_negosiasi` | `stage_klarifikasi_negosiasi_*` |
| penetapan pemenang | `penetapan_pemenang` | `stage_penetapan_pemenang_*` |
| po / spk | `po_spk` | `stage_po_spk_*` |
| agreement | `agreement` | `stage_agreement_*` |
| bast | `bast` | `stage_bast_*` |

Katalog penuh seed (prakualifikasi, beauty_contest, reverse_auction, mpv, …) tetap di `tahap`; materialisasi per paket hanya yang terpetakan di `metode_tahap`. Action RBAC MVP Task 1 = delapan kode di atas (skrip 044).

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
- FSD-4.3 — pembentukan paket dari usulan disetujui + status paket
- FSD-4.4 — dokumen paket; HPS rahasia
- FSD-4.5 — monitoring (baca untuk executive; dashboard di modul lain)
- FSD-5.4.1 — resolusi default `evaluasi_metode` metode → jenis → manual
- Tech Spec §4 / §6.1 / §7 — tabel `paket*` + matriks grup
- dok. 05 §1–3 — Stage Registry internal, kontrak StageModule, RBAC granular

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `paket` | Header paket + status + HPS + FK usulan/metode/evaluasi + PIC | `tenant_id` |
| `paket_detail` | Tanggal mulai/publish/selesai (1:1) | `tenant_id`; PK = `paket_id` |
| `paket_tahap` | Instance tahap per paket (SSOT status) | `tenant_id`; UNIQUE `(paket_id, tahap_id)`, `(paket_id, paket_tahap_urutan)` |
| `paket_dokumen` | TOR/KAK, HPS (rahasia), undangan, BA, hasil evaluasi, penetapan | `tenant_id` |

**Tidak** ada `vendor_id` di `paket` (penetapan pemenang = Plan 13). **Tidak** membuat tabel `aanwijzing` / `bidding_*` di skrip ini.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `usulan` | `eproc-usulan` | Sumber pembentukan (status `disetujui`) |
| `metode` / `metode_tahap` / `tahap` | `eproc-master-data` | Salin metode + materialisasi tahap |
| `evaluasi_metode` / `jenis_pengadaan` | `eproc-master-data` | Resolusi & override profil evaluasi |
| `fw_users` | framework | FK PIC / audit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-usulan` | baca | Knex `usulan` status `disetujui` |
| `eproc-master-data` | baca | `metode`, `metode_tahap`, `tahap`, `evaluasi_metode`, `jenis_pengadaan` |
| `eproc-tender` | tulis tabel anak | Neighbor tulis `aanwijzing*` dari handler mereka; baca `paket_tahap` |
| `eproc-bidding` | tulis tabel anak | `bidding_*` / `lelang*` — bukan UI submit harga di modul ini |
| `eproc-evaluasi` | tulis / baca | `evaluasi_*`; hormati `evaluasi_metode_id` paket |
| `eproc-penetapan` | tulis | `penetapan`, `pic` (Plan 13) |
| `eproc-kontrak` | tulis | `kontrak`, `bast` document rows; close BAST lewat stage di sini |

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
| `paket_insert` | `paket` | `insert` | Bentuk paket dari usulan + materialisasi tahap | `developer`, `tim-pengadaan` | 1 |
| `paket_publish` | `paket` | `publish` | Terbitkan paket | `developer`, `tim-pengadaan` | 1 |
| `paket_ubah_evaluasi_metode` | `paket` | `ubah_evaluasi_metode` | Override profil evaluasi (sebelum evaluasi) | `developer`, `tim-pengadaan` | 1 |
| `paket_dokumen_list` | `paket_dokumen` | `list` | Daftar dokumen paket | baca groups | 0 |
| `paket_dokumen_insert` | `paket_dokumen` | `insert` | Unggah dokumen (HPS → rahasia) | `developer`, `tim-pengadaan` | 1 |
| `paket_dokumen_delete` | `paket_dokumen` | `delete` | Hapus dokumen | `developer`, `tim-pengadaan` | 1 |

### Stage granular (skrip 044)

Routing HTTP: `POST /api/m/eproc-paket/stage/{open\|submit\|close\|summary}` dengan `stage_code` / `paket_tahap_id` di `data`. Otorisasi memakai `action_id = stage_{tahap_kode}_{action}`.

| action_id pattern | option | action | Group | log |
|-------------------|--------|--------|-------|-----|
| `stage_{kode}_open` | `stage` | `open` | `developer`, `tim-pengadaan` (+ `pemeriksa-bast` untuk `bast`) | 0 |
| `stage_{kode}_submit` | `stage` | `submit` | sama | 0 |
| `stage_{kode}_close` | `stage` | `close` | sama | **1** |
| `stage_{kode}_summary` | `stage` | `summary` | sama | 0 |

`{kode}` MVP: `aanwijzing`, `e_bidding`, `evaluasi_teknis`, `klarifikasi_negosiasi`, `penetapan_pemenang`, `po_spk`, `agreement`, `bast`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Paket dipublish | `fw-notifikasi` (Task 2) | Tim terkait / PIC |
| Tahap ditutup (`stage_*_close`, `log=1`) | `fw_log_activity` + notifikasi | Aktor tahap berikutnya / vendor bila visible |
| BAST ditutup | notifikasi + approval bila dikonfigurasi | `pemeriksa-bast`, PIC |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — Task 2
- `fwUserFacingErrors` / `FW_MSG` — pesan validasi
- Notifikasi domain (`eprocNotify` bila ada) — Task 2
- **Bukan** Stage Registry di `_shared` — registry hidup di `apps/mod/eproc-paket/stages/`

## Bukan Tanggung Jawab Modul Ini

- UI/API submit harga / ronde bidding vendor → `eproc-bidding`
- Skoring komponen & hitung `evaluasi_hasil` → `eproc-evaluasi`
- Penetapan pemenang + `vendor_id` pemenang → `eproc-penetapan` (Plan 13)
- Dokumen kontrak legal / pola closure penuh → `eproc-kontrak`
- CRUD master metode/tahap/profil evaluasi → `eproc-master-data`
- Approval usulan & reserve saldo → `eproc-usulan`
- Tabel anak tahap (`aanwijzing`, `bidding_ronde`, `bast`, …) — dibuat di plan modul pemiliknya; Task 1 hanya `paket*`
