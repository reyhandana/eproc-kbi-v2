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

## Tahap pengadaan interaktif (stage engine di dalam modul `paket`)

> Sejak 2026-10-08 semua tahap hidup di `apps/mod/paket/stages/<kode>/` (sub-handler `paket.ts`, dok. 05). Modul terpisah `paket-detail`, `beauty-contest`, dan `penawaran-harga` dihapus. Tulis: `stage/submit` `{paket_tahap_id, op, …}` (RBAC `stage_{kode}_submit`; `op` dibatasi grup oleh `ops` tahap). Baca: `stage/summary` `{paket_tahap_id, view}` (RBAC `stage_{kode}_summary`). Layar proses: `paket.proses_get`, `paket.tahap_get`. Nama aksi lama pada teks di bawah (`aanwijzing.upsert`, `penilaian.simpan`, dst.) kini menjadi `op`/`view` pada tahap terkait.

| Kode tahap | op (submit) | view (summary) |
|---|---|---|
| aanwijzing | upsert, presensi_set, presensi_verifikasi, tanya_insert, jawab, finalisasi_set, berkas_upload, berkas_delete | get |
| beauty_contest | upsert, presensi_set, presensi_verifikasi, skor_set, berkas_upload, berkas_delete | get |
| penawaran_harga | submission_buka, dokumen_verifikasi, rincian_set, harga_koreksi, periksa_set | get, periksa |
| evaluasi_teknis | simpan, final, buka | get |
| klarifikasi_negosiasi | simpan, ba_upload, ba_ajukan | get, detail |
| penetapan_pemenang | rekomendasi, spp_upload, tetapkan, batal | get |
| masa_sanggah | catat, dokumen_upload, dokumen_delete, putuskan | get, detail |
| po_spk | kontrak_buat, kontrak_ubah, simpan, dokumen_upload, dokumen_delete (grup: + legal) | get |

### Detail per tahap (dipindah dari SPEC paket-detail)

### Tujuan
Halaman satu paket pengadaan dengan stepper tahap (pengumuman, undangan, aanwijzing, penawaran harga, evaluasi teknis, klarifikasi/negosiasi, penetapan pemenang, masa sanggah, PO/SPK, kontrak). Tiap tahap menampilkan ringkasan data nyata, aksi tahap (Buka / Tutup / Lewati), dan tombol ke modul proses yang menangani tahap itu. UI proses lengkap tidak diduplikasi.

### Aktor
Tim pengadaan (kelola tahap), executive & pemeriksa BAST (baca), developer.

### Flow
1. Dibuka dari modul `paket` (aksi "Detail Proses") lewat `usePaketDetail().openPaketDetail(row)` — tab per paket, payload `paket_id`, opsional `initial_tahap`.
2. `proses.get` memuat header, tahapan, dan KPI; `tahap.get` memuat ringkasan tahap terpilih.
3. Aksi tahap dilayani stage engine bersama (`_shared/paketStages`, `eprocPaketStageService.handleStage`); tahap berikutnya tidak dibuka otomatis.
4. "Buka {modul}" membuka modul tahap yang ditautkan di `md_tahap_module` (Master Tahap; nama dari `fw_modules`), dengan payload `paket_id` dan `paket_tahap_id`; bila tahap belum punya tautan di DB dipakai peta bawaan di `proses-service.ts` (mis. `tender`, `bidding`, `penetapan`, `kontrak`). Modul tahap terpisah: `aanwijzing`, `beauty-contest`, `masa-sanggah`, `pemasukan-penawaran`, `prakualifikasi`, `pascakualifikasi`, `evaluasi-teknis`, `negosiasi`, `reverse-auction`.
5. Umumkan paket (`paket.publish`) memakai `eprocPaketProsesService.publishPaket`.

### Tahap Aanwijzing (interaktif)
Panel `components/stages/aanwijzing/AanwijzingPanel.vue` menggantikan ringkasan baca-saja. Tab: **Detail** (BA: nomor AANW-{tahun}-{urut}, waktu, metode, tempat, PIC, catatan, status), **Daftar Hadir** (penyedia diundang ∪ kandidat ∪ presensi; kirim kehadiran + bukti oleh penyedia, verifikasi hadir/tidak hadir/ditolak + alasan oleh panitia), **Forum** (tanya penyedia, jawab panitia, cari, ekspor CSV), **Finalisasi** (butir tanya-jawab final), **Berkas** (berita acara/materi/notulen). Dialog memakai `AppFormDialog` + `AppFileDropzone`. Logika di `paket/stages/aanwijzing/service.ts` + `paket/stages/aanwijzing/helpers.ts` (tes murni). Aanwijzing berstatus `selesai` tidak menerima presensi/pertanyaan baru. Aktor penyedia (grup `vendor` tanpa grup internal) hanya mengelola data penyedianya sendiri; hak modul ini belum diberikan ke penyedia karena `tahap_get` memuat data penyedia lain.
Tabel ditulis: `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `aanwijzing_berkas` (skrip `154_alter_aanwijzing_lengkap.sql`). Modul `tender` tetap memakai aksi lamanya (kolom lama tetap sinkron: `aanwijzing_jadwal` = waktu mulai).

### Tahap Beauty Contest (interaktif)
Panel `components/stages/beauty_contest/BcSesiBody.vue` (tab Detail, Daftar Hadir, Berita Acara) memakai layanan `paket/stages/beauty_contest/service.ts`; spesifikasi lengkap di `docs/modules/beauty-contest/SPEC.md`. Komponen tab/dialog disalin dari modul `beauty-contest` (isolasi modul).

### Tahap Pemasukan SPH (interaktif)
Panel `components/stages/penawaran_harga/SphBody.vue` + wizard pemeriksaan memakai `paket/stages/penawaran_harga/service.ts`; spesifikasi lengkap di `docs/modules/penawaran-harga/SPEC.md` (penawaran tetap tersegel sampai dibuka).

### Tahap Evaluasi Teknis — penilaian teknis dinamis (acuan eproc-pid `EvaluasiTeknisTender`)
Panel `components/stages/evaluasi_teknis/PenilaianBody.vue` menampilkan **matriks penilaian**: parameter berbobot % → sub-penilaian (nilai referensi) → nilai 0–100 per penyedia, dengan baris **Hasil Akhir** dan **Rekomendasi** (I, II, …). Toolbar: Tambah Parameter, Template Harga Penawaran (bobot 40: >11% di bawah HPS=30, 1–10% di bawah=25, =HPS=20, 1–10% di atas=15, >11% di atas=10), Refresh, Ekspor CSV, Simpan (draf), Finalisasi, Buka Kembali.
- **Rumus** (`paket/stages/evaluasi_teknis/math.ts`, dipakai server dan browser): nilai parameter = rata-rata nilai sub terisi; skor parameter = nilai parameter × bobot ÷ 100; hasil akhir = jumlah skor parameter; peringkat 1 = tertinggi (nilai sama berperingkat sama). Berbeda dari acuan bila satu parameter punya banyak sub (acuan menjumlahkan semua sub × bobot parameter).
- **Peserta**: penyedia yang mengirim penawaran dan tidak dinyatakan "tidak lengkap" pada pemeriksaan SPH (hanya nama; harga tersegel tidak dibaca).
- **Finalisasi** (draf → final) mensyaratkan total bobot 100%, tiap parameter punya sub, dan semua nilai terisi; data terkunci dan peringkat + hasil akhir disalin ke `evaluasi_hasil` (detail `sumber = penilaian_teknis`). **Buka Kembali** menghapus snapshot tersebut dan ditolak bila pemenang sudah ditetapkan. Catatan: aksi Hitung di modul `evaluasi` menimpa snapshot `evaluasi_hasil`.
- Tabel: `evaluasi_penilaian`, `evaluasi_penilaian_head`, `evaluasi_penilaian_sub`, `evaluasi_penilaian_nilai` (skrip `157_create_evaluasi_penilaian_teknis.sql`); aksi `penilaian.get|simpan|final|buka` (RBAC `penilaian_*`). Penilaian per pemeriksa dan approval BA di luar cakupan.

### Tahap Klarifikasi/Negosiasi — detail negosiasi per penyedia (acuan eproc-pid `EventPresensiView`)
Panel `components/stages/klarifikasi_negosiasi/NegoBody.vue` menampilkan peserta negosiasi (peringkat, ronde terakhir, penawaran, harga setelah nego, hemat %, status penyedia, status berita acara). Dialog `NegoDialog.vue` (`AppFormDialog`) memuat: **Info Dokumen & Harga** (tanggal BA, status Menunggu/Tidak hadir/Ditunda/Ke tahap selanjutnya, penawaran awal, tawar balik, **harga setelah nego** wajib kecuali tidak hadir, pajak PPN/PPh 4 pilihan, kontrak harga satuan), **Jangka Waktu** (ikatan kerja sama dan/atau pekerjaan/pengiriman), **Garansi & Pemeliharaan**, **Lingkup & Korespondensi**, **Rincian Harga** (Before = penawaran penyedia bila sudah dibuka, selain itu rincian HPS; After diedit — Salin dari Before, Tambah, Hapus Semua; selisih total vs harga hanya peringatan) dan **Berita Acara** (unggah berkas). Panel Ringkasan menampilkan penghematan (Rp dan %).
- **Ronde**: satu baris `negosiasi` per (paket, penyedia, ronde); dialog dapat pindah ronde dan menambah ronde baru.
- **Peserta**: penyedia yang punya hasil evaluasi (urut peringkat) ∪ yang sudah ber-negosiasi; bila kosong, penyedia lengkap pada pemeriksaan SPH.
- **Berita acara**: unggah → tersimpan di `negosiasi_ba_url` saat Simpan; **Ajukan BA** memakai logika `negosiasi_submit_ba` modul `evaluasi` (status `pending_ba`/`approved` menurut flag `require_ba_approval` + `startApproval`); setelah itu data terkunci.
- Status penyedia hanya penanda (tidak membuat tahap/penetapan otomatis). Tabel: kolom detail pada `negosiasi` + `negosiasi_rincian` (skrip `158_alter_negosiasi_detail.sql`); aksi `nego.get|detail|simpan|ba_upload|ba_ajukan` (RBAC `nego_*`). Impor Excel rincian, modul approval/rekap, dan cetak BA di luar cakupan.

### Tahap Penetapan Pemenang — ranking, penetapan, detail pemenang (acuan eproc-pid `final-evaluation`)
Panel `components/stages/penetapan_pemenang/PenetapanBody.vue` menampilkan **ranking hasil evaluasi** (`evaluasi_hasil`; harga tidak dibaca/ditampilkan, mengikuti acuan) dengan tombol **Rekomendasikan**; bila sudah direkomendasikan muncul kartu calon pemenang + **Tetapkan Pemenang**; bila `ditetapkan` tampil **kartu pemenang** (piala, lencana Pemenang Terpilih) dengan rincian pekerjaan, lingkup, penyedia, alamat, NPWP, PIC, email, telepon, **Unduh SPP** (+ nomor/tanggal surat), tanggal penetapan, dan penetap (nama + jabatan).
- Dialog `PenetapanDialog.vue` (`AppFormDialog` + `AppFileDropzone`): nomor surat, tanggal surat, **berkas SPP (wajib)**, nama + jabatan penetap, catatan; tanggal penetapan dicatat otomatis.
- Aturan: rekomendasi hanya untuk penyedia yang ada di hasil evaluasi (boleh dari draft/direkomendasikan/pending_approval/dibatalkan); penetapan wajib setelah rekomendasi dan hasil evaluasi ada; **Batalkan Penetapan** (alasan wajib; ditolak bila paket sudah punya kontrak) mengubah status ke `dibatalkan` sehingga pemenang dapat dipilih ulang dan penilaian teknis dapat dibuka kembali.
- Logika: `paket/stages/penetapan_pemenang/service.ts` + `eprocPenetapanHelpers.ts` (tes murni). Tabel: kolom surat/penetap/pembatalan pada `penetapan` (skrip `159_alter_penetapan_detail.sql`); aksi `penetapan.get|rekomendasi|tetapkan|spp_upload|batal` (RBAC `penetapan_*`). Assign PIC dan stub approval tetap di modul `penetapan`; Nota Dinas/Laporan Penetapan di luar cakupan.

### Tahap Masa Sanggah — pencatatan, dokumen, keputusan (acuan eproc-pid `BiddingSanggahAdd` + `EvaluasiSanggah`)
Panel `components/stages/masa_sanggah/SanggahBody.vue` menampilkan penanda masa sanggah (berjalan/tidak), hitungan sanggah per status, dan tabel sanggah (penyedia, NIB, alasan, jumlah dokumen, tanggal, status, tombol **Tinjau**) beserta tombol **Catat Sanggah**. Dialog `SanggahDialog.vue` (`AppFormDialog` + `AppFileDropzone`): mode **catat baru** (penyedia + alasan) lalu lanjut ke mode **tinjau** dengan **Informasi Penyedia** (identitas + klasifikasi usaha: KBLI/bidang/wilayah), **Alasan & Dokumen Sanggah** (daftar dokumen, tambah/hapus: jenis, keterangan, nomor, tanggal, berkas) dan **Keputusan**.
- **Alur status**: `diajukan` → (opsional **Mulai tinjau** = `diproses`) → **Diterima (sesuai)** atau **Ditolak (tidak sesuai)**; keterangan keputusan wajib untuk diterima/ditolak; setelah diputuskan data (alasan, dokumen, keputusan) terkunci; penyedia diberi notifikasi.
- **Aturan**: sanggah baru hanya dapat dicatat saat tahap Masa Sanggah berstatus berjalan dan penyedia adalah peserta pengadaan (hasil evaluasi ∪ negosiasi ∪ pernah menyanggah). Opsi **Batalkan penetapan pemenang** pada keputusan *diterima* membatalkan penetapan `ditetapkan` paket (alasan terisi otomatis) bila belum ada kontrak; tender ulang tetap manual dari modul Paket. Berbeda dari acuan yang menggagalkan seluruh kegiatan.
- Logika: `paket/stages/masa_sanggah/service.ts` + `eprocSanggahHelpers.ts` (tes murni). Tabel: kolom keputusan pada `sanggah` + `sanggah_dokumen` (skrip `160_alter_sanggah_dokumen.sql`); aksi `sanggah.get|detail|catat|dokumen_upload|dokumen_delete|putuskan` (RBAC `sanggah_*`). Antarmuka penyedia, banding berjenjang, dan cetak jawaban sanggah di luar cakupan.

### Tahap PO/SPK — kontrak, PO/SPK, termin, dokumen SPK (acuan eproc-pid tahap `contract`)
Panel `components/stages/po_spk/SpkBody.vue` menampilkan empat kartu ringkas (Dokumen, Kontrak, Termin, Status PO/SPK), catatan akses (aksi SPK hanya untuk tim pengadaan/legal), kartu **Detail Kontrak** (penyedia pemenang, nomor, pekerjaan, lingkup, nilai, mulai/selesai, status), kartu **PO/SPK** dengan tabel **Termin** pembayaran, dan daftar **Dokumen SPK** (versi, tipe, nama, lihat, hapus). Dialog `AppFormDialog`: `SpkKontrakDialog` (nomor, nilai, tanggal), `SpkPoDialog` (nominal, status, lingkup, tabel termin dengan total/selisih), `SpkDokumenDialog` (tipe, nama, keterangan, berkas).
- **Alur**: *Buat Kontrak* dari penetapan `ditetapkan` (nilai awal = HPS paket, pola penutupan dari flag tenant, seperti `kontrak_insert`) → *Ubah Data Kontrak* → *PO/SPK* (menaikkan kontrak draft → berjalan) → *Dokumen SPK* (versi kontrak draft/revisi/addendum, nomor otomatis). Data terkunci bila kontrak `selesai`/`dibatalkan`.
- **Termin** (`po_spk_termin` JSONB): nama wajib, persen 0–100, total persen ≤ 100%, total nominal ≤ nominal PO/SPK; hanya `developer`/`tim-pengadaan` yang boleh mengubah (selaras modul `kontrak`). Aksi SPK (`spk_*`) juga diberikan ke grup `legal` bila ada; `executive` hanya baca.
- Logika: `paket/stages/po_spk/service.ts` + `eprocSpkHelpers.ts` (tes murni). Tabel: kolom `kontrak_versi_nama/ket` (skrip `161_alter_kontrak_spk_detail.sql`); aksi `spk.get|kontrak_buat|kontrak_ubah|simpan|dokumen_upload|dokumen_delete` (RBAC `spk_*`). Agreement/BAST/Kick Off/TTE tetap di modul `kontrak`; jenis dokumen dinamis, akta direksi, adendum bernilai, dan cetak SPK di luar cakupan.

### Option / action
`aanwijzing.get|upsert|presensi_set|presensi_verifikasi|tanya_insert|jawab|finalisasi_set|berkas_upload|berkas_delete` (RBAC `aanwijzing_*`), `data.list`, `proses.get`, `tahap.get`, `paket.publish`, `stage.open|close|submit|summary` (RBAC granular `stage_{kode}_{aksi}`).

### Tabel
Dibaca: `paket`, `paket_detail`, `paket_tahap`, `md_tahap`, `md_metode_tahap`, `paket_persyaratan`, `paket_dokumen`, `paket_vendor`, `tender_undangan`, `aanwijzing*`, `bidding_ronde`, `bidding_submission` (harga hanya bila tidak disegel), `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `penetapan`, `sanggah`, `kontrak`, `po_spk`. Ditulis: `paket`, `paket_detail`, `paket_status_history`, `paket_tahap` (lewat stage engine), `audit_log`.

### Hubungan modul
Layanan di `apps/mod/_shared/eprocPaketProsesService.ts` dan `eprocPaketStageService.ts`; modul tidak mengimpor modul lain. Skrip registrasi: `docs/database/script/153_insert_paket_detail_module.sql`.

### Batas tanggung jawab
Entri skor, konfigurasi ronde, keputusan sanggah, pembuatan SPK/kontrak tetap di modul masing-masing.


### Beauty Contest (dipindah dari SPEC beauty-contest)

### Tujuan
Mengelola sesi beauty contest per paket mengikuti konsep eproc-pid: jadwal & acara, kehadiran penyedia yang diverifikasi panitia, penilaian opsional per penyedia, dan berita acara. Tersedia sebagai modul mandiri (daftar lintas paket + detail) dan sebagai panel tahap Beauty Contest di `paket-detail`.

### Aktor
Tim pengadaan (kelola), executive (baca), developer. Penyedia belum diberi hak di modul ini (layanan sudah membatasi penyedia ke datanya sendiri).

### Flow
1. Tahap `beauty_contest` ada pada paket (dari metode). Panitia memilih tahap → **Setup Beauty Contest** (nomor `BC-{tahun}-{urut}`, waktu mulai/selesai, metode, tempat, PIC + WhatsApp, catatan, status).
2. **Daftar Hadir**: peserta = penyedia diundang ∪ kandidat paket ∪ baris beauty contest. Penyedia (atau panitia atas namanya) mengirim kehadiran + keterangan + bukti → status "menunggu"; panitia memverifikasi hadir / tidak hadir / ditolak (alasan wajib untuk tidak hadir/ditolak). Skor, slot presentasi, dan catatan per penyedia diisi panitia (opsional).
3. **Berita Acara**: unggah/hapus berkas (berita acara, materi, notulen).
4. Sesi berstatus `selesai` mengunci kehadiran baru. Daftar modul menampilkan kartu ringkasan, filter tahun/status/kata kunci, urut server (whitelist), paginasi.

### Option / action
Modul `beauty-contest`: `data.list`, `sesi.list|get|upsert`, `presensi.set|verifikasi`, `skor.set`, `berkas.upload|delete`. Panel di `paket-detail`: `beauty_contest.get|upsert|presensi_set|presensi_verifikasi|skor_set|berkas_upload|berkas_delete`. Logika: `paket/stages/beauty_contest/service.ts` + `eprocBeautyContestHelpers.ts` (tes murni).

### Tabel
`beauty_contest_sesi` (baru), `beauty_contest` (+kolom presensi; jadwal/skor/catatan tetap), `beauty_contest_berkas` (baru); dibaca: `paket_tahap`, `paket`, `md_tahap`, `vendor`, `vendor_detail`, `tender_undangan`, `paket_vendor`. Skrip: `155_create_beauty_contest_sesi.sql`.

### Hubungan modul
Tombol "Buka Beauty Contest" dari `paket-detail` (payload `paket_id`, `paket_tahap_id`). Modul `tender` tetap memiliki aksi `beauty_contest_*` lama (per penyedia) yang bekerja pada tabel yang sama.

### Batas tanggung jawab
Tidak mencakup partisipan internal berbasis jabatan, cetak berita acara, atau pembatasan penutupan tahap menurut kehadiran.


### Pemasukan SPH (dipindah dari SPEC penawaran-harga)

### Tujuan
Memeriksa surat penawaran harga (SPH) tiap penyedia mengikuti konsep eproc-pid (`propose` + wizard `EvaluasiTeknis`): informasi vendor, verifikasi dokumen, dokumen penawaran, rincian harga (HPS "sebelum" vs penawaran "sesudah"), lalu keputusan lengkap / revisi / tolak. Tersedia sebagai modul mandiri (daftar lintas paket + detail) dan panel tahap `penawaran_harga` di `paket-detail`.

### Aktor
Tim pengadaan (kelola), executive (baca), developer. Penyedia tidak punya hak di modul ini; antarmuka pengiriman penawaran penyedia di luar cakupan.

### Prinsip: penawaran tersegel
Harga, TKDN, % HPS, rincian, dan tautan dokumen **tidak** tampil sebelum ronde ditutup (di modul `bidding`) dan penawaran dibuka lewat aksi **Buka Penawaran** (unseal, semantik sama dengan `bidding_submission_buka`). Semua aksi pemeriksaan menolak bila penawaran masih tersegel.

### Flow
1. Ronde dikelola di `bidding` (konfigurasi, filter peserta, buka/tutup). Penyedia mengirim penawaran tersegel.
2. Setelah ronde `closed`, panitia **Buka Penawaran**.
3. Per penyedia (penawaran terbaru lintas ronde paket): **Verifikasi Dokumen** (terverifikasi / tolak + alasan / batal), **Isi Rincian** (salin dari HPS atau tambah baris; total dibandingkan dengan harga), **Koreksi Harga/TKDN** (tercatat di audit).
4. Keputusan: **Tandai Lengkap** (semua dokumen terverifikasi dan harga terisi), **Revisi** / **Tolak** (alasan wajib), **Batalkan Keputusan**. Penyedia diberi notifikasi. Status `lengkap` mengunci perubahan.
5. Status tahap pada daftar: belum ada penawaran → sedang diperiksa → selesai (semua penawaran masuk dinyatakan lengkap).

### Option / action
Modul `penawaran-harga`: `data.list`, `tahap.list|get`, `submission.buka`, `periksa.get|set`, `dokumen.verifikasi`, `rincian.set`, `harga.koreksi`. Panel di `paket-detail`: `penawaran.get|submission_buka|periksa_get|dokumen_verifikasi|rincian_set|harga_koreksi|periksa_set`. Logika: `paket/stages/penawaran_harga/service.ts` + `eprocPenawaranHelpers.ts` (tes murni).

### Tabel
Baru: `penawaran_pemeriksaan` (unik per tahap × penyedia), `penawaran_rincian` (per submission). Diubah: `bidding_submission_dokumen` (+kolom verifikasi). Dibaca/ditulis terbatas: `bidding_submission` (unseal, koreksi harga), `bidding_ronde`, `paket_item`, `paket_tahap`, `paket`, `vendor`, `vendor_detail`, `tender_undangan`, `paket_vendor`. Skrip: `156_create_penawaran_pemeriksaan.sql`.

### Hubungan modul
`bidding` tetap pemilik ronde dan pengiriman penawaran; tahap `penawaran_harga` di `paket-detail` menautkan ke modul ini. Komponen UI disalin ke `paket-detail` (isolasi modul); logika tunggal di `_shared`.

### Batas tanggung jawab
Tidak mencakup antarmuka penyedia, ekspor Excel rincian, SPH II/negosiasi (modul evaluasi), atau pembatasan penutupan tahap menurut kelengkapan.

## Tahap Pengumuman (interaktif)
Panel `components/stages/pengumuman/PengumumanBody.vue` (+ `PengumumanFormDialog`, `LampiranDialog`, `TarikDialog`); backend `stages/pengumuman/{index,schema,service,helpers}.ts` (+ tes). Satu pengumuman resmi per tahap (`paket_pengumuman`): nomor otomatis `PENG-{tahun}-{urut}`, judul, uraian, periode (mulai–batas akhir), kontak, status `draf → diterbitkan ⇄ ditarik`, `revisi` naik bila diterbitkan ulang setelah ditarik.
- **Isian awal** dari paket: judul ← judul paket, uraian ← deskripsi, mulai ← tanggal mulai paket, batas akhir ← akhir jadwal tahap.
- **Ubah / lampiran** hanya saat draf atau ditarik dan tahap berjalan; diterbitkan harus ditarik dulu (alasan wajib). **Terbitkan** wajib judul, uraian, periode lengkap (batas akhir ≥ mulai); persyaratan/dokumen kosong hanya peringatan; notifikasi non-kritis ke PIC paket.
- **Lampiran** disimpan di `paket_dokumen` (jenis `lainnya`, publik) dengan `paket_pengumuman_id`; hanya lampiran milik pengumuman yang bisa dihapus dari tahap ini. Dokumen dari form paket tampil read-only (tabel `paket_dokumen` ditulis dua jalur: form paket dan tahap ini; `tender` hanya membaca).
- **Syarat tutup tahap (keras)**: pengumuman ada, berstatus diterbitkan, periode terisi.
- **Tampilan untuk penyedia**: pratinjau tanpa HPS dan dokumen rahasia. Portal `tender` tidak berubah (tetap menyaring dari status paket).
- Op `stage/submit`: `simpan`, `terbitkan`, `tarik`, `lampiran_upload`, `lampiran_delete`; view `stage/summary`: `get`. RBAC `stage_pengumuman_*` (skrip 162); DDL skrip `164_create_paket_pengumuman.sql`.
- Di luar cakupan: notifikasi ke penyedia, addendum/riwayat revisi rinci, template dokumen otomatis.

### Pemasukan SPH: ronde standar otomatis (2026-10-12)
Saat tahap `penawaran_harga` dibuka (`stage/open`), bila belum ada ronde dibuat satu `bidding_ronde` standar (tipe `harga`, wajib harga + dokumen, jadwal dari `paket_tahap_mulai/selesai`, status `ongoing`) beserta `bidding_ronde_peserta` `included` untuk penyedia di `tender_undangan` ∪ `paket_vendor`; saat tahap ditutup ronde `ongoing` ikut ditutup. Penyedia mengirim penawaran lewat modul `paket-pekerjaan` (`bidding_submission`, tersegel); layar pemeriksaan SPH panitia membaca data yang sama.

### RBAC dua lapis untuk `stage/*` (2026-10-12)
Dispatcher memeriksa `{option}_{action}` sebelum handler, jadi `stage/{open|submit|close|summary}` butuh aksi gerbang `stage_open|submit|close|summary` (skrip 169) selain hak granular per tahap `stage_{kode}_*` yang dicek di `handleStage`. Menambah tahap baru: aksi granular (162) sudah cukup bila gerbang sudah diberikan ke grupnya.

