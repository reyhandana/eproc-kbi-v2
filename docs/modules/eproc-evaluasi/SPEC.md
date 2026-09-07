# SPEC: eproc-evaluasi

| Field | Nilai |
|-------|-------|
| Status | Implemented Task 2 (handler + formulas + UI; Stage evaluasi_teknis soft-close) |
| Plan | `docs/plans/12-eproc-evaluasi.md` |
| Requirement | FSD-5.4.1; PRD §5 (evaluasi); Tech Spec §4 / §6.1 (`evaluasi_skor`, `evaluasi_hasil`, `mpv`, `fppmkl`, `negosiasi`, `sanggah`) / §7.3; Stage Architecture §7 Formula Registry |

## Tujuan Modul

Modul ini adalah **mesin evaluasi & penentuan pemenang**: Tim Pengadaan mengentri skor manual per komponen profil metode, memicu perhitungan formula (`lowest_price` / `weighted_scoring` di Task 2), dan menyimpan **snapshot** ranking di `evaluasi_hasil` (termasuk `evaluasi_hasil_detail` JSONB untuk audit). Komponen bersumber `harga_otomatis` **tidak boleh** diisi manual — skor dihitung sistem dari harga unsealed ronde harga terakhir (`bidding_submission`).

Profil metode (`evaluasi_metode` + komponen + katalog `evaluasi_formula`) sudah di master **030** — modul ini **hanya FK**, tidak recreate. Negosiasi + BA = MVP; MPV / FPPMKL / sanggah = **DDL + action stub Fase 2**. Hasil dibaca `eproc-penetapan` via Knex (bukan panggil handler evaluasi dari Vue penetapan).

## Flow

1. Paket punya `paket.evaluasi_metode_id` (resolusi/override di `eproc-paket`; **`paket_ubah_evaluasi_metode` milik eproc-paket** — hanya boleh sebelum tahap evaluasi berjalan).
2. Tahap evaluasi dibuka Stage Engine (`evaluasi_teknis` / terkait — hook Stage di `eproc-paket/stages/evaluasi`: **soft close** — `validateCanClose` selalu `ok: true`; alasan informatif jika skor/hasil belum ada, tidak memblokir tutup tahap).
3. Panitia `evaluasi_skor_submit` — skor manual per `(paket, vendor, evaluasi_metode_komponen_id)`; **tolak** jika komponen `sumber = harga_otomatis`.
4. Panitia `evaluasi_hasil_hitung` → `computeAndSnapshotResults` (Task 2):
   - Baca harga unsealed dari `bidding_submission` (ronde harga terakhir).
   - **Harga otomatis:** `skor = (harga_min / harga_vendor) * 100`.
   - **`lowest_price`:** rank naik (1 = termurah) berdasarkan harga unsealed.
   - **`weighted_scoring`:** `Σ(skor_komponen × bobot/100)`; komponen `pass_fail` yang gagal **menggugurkan**; total bobot komponen tipe `skor` = **100** (ditegakkan di master/handler, bukan hanya UI).
   - Tulis/overwrite `evaluasi_hasil` per `(paket_id, vendor_id)` + `evaluasi_hasil_detail` JSONB + `evaluasi_hasil_dihitung_pada`.
5. Baca hasil: `evaluasi_hasil_get` / list skor; `eproc-penetapan` membaca snapshot yang sama.
6. **Negosiasi (MVP):** `negosiasi_upsert` (ronde, penawaran, tawar-balik, harga akhir) + `negosiasi_submit_ba` (URL BA). Jika konfigurasi `require_ba_approval` (Task 2) → alur approval Tim Pemeriksa.
7. **Fase 2 stub:** `mpv_*`, `fppmkl_*`, `sanggah_*` — action terdaftar; runtime Task 2 menolak dengan pesan Fase 2 sampai diimplementasi.

### Rumus & snapshot (kontrak Task 2)

| Formula / helper | Perilaku |
|------------------|----------|
| `harga_otomatis` | `(harga_min / harga_vendor) * 100`; sumber harga = submission unsealed ronde harga terakhir |
| `lowest_price` | Ranking naik by harga; tidak butuh skor manual komponen |
| `weighted_scoring` | Σ skor×bobot/100; pass_fail menggugurkan; bobot skor total 100 |
| Snapshot | `evaluasi_hasil_detail` JSONB menyimpan rincian per komponen + meta hitung untuk audit; recompute **overwrite** baris UNIQUE `(paket_id, vendor_id)` |

### Status / state

| Entitas | Nilai (indikatif) |
|---------|-------------------|
| `negosiasi_status_approval` | `draft` → `pending_ba` → `approved` \| `rejected` |
| `mpv_status` / `fppmkl_status` (Fase 2) | `draft` \| `submitted` \| `final` |
| `sanggah_status` (Fase 2) | `diajukan` \| `diproses` \| `ditolak` \| `diterima` |

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Skor submit/list, hitung hasil, negosiasi mutasi + BA, picklist, stub Fase 2 panitia |
| `tim-pemeriksa` | Baca hasil + list negosiasi (BA approval — runtime Task 2) |
| `approver` | Baca hasil (`evaluasi_hasil_get`) |
| `executive` | Baca opsional (hasil / list skor) |

## Requirement yang Dicakup

- FSD-5.4.1 — mesin metode evaluasi dinamis (harga otomatis, bobot 100, lowest_price / weighted_scoring)
- Tech Spec §6.1 / §7.3 — katalog tabel transaksi evaluasi + matriks action
- Stage Architecture §7 — Formula Registry hidup di modul ini (plugin Task 2); dikonsumsi penetapan
- Negosiasi + BA (MVP); MPV / FPPMKL / sanggah Fase 2

## Tabel DB

### Ditulis (milik modul ini) — DDL `049`

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `evaluasi_skor` | Skor manual per komponen; UNIQUE `(paket_id, vendor_id, evaluasi_metode_komponen_id)` | `tenant_id` |
| `evaluasi_hasil` | Snapshot nilai akhir + rank + detail JSONB; UNIQUE `(paket_id, vendor_id)` | `tenant_id` |
| `negosiasi` | Ronde negosiasi harga + BA (MVP) | `tenant_id` |
| `mpv` | Matriks MPV (Fase 2 DDL); UNIQUE `(paket_id, vendor_id)` | `tenant_id` |
| `fppmkl` | Kuesioner FPPMKL (Fase 2 DDL) | `tenant_id` |
| `sanggah` | Sanggahan vendor (Fase 2 DDL) | `tenant_id` |

### Dibaca (milik modul lain / fw) — **tidak** di-CREATE di 049

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `evaluasi_formula`, `evaluasi_metode`, `evaluasi_metode_komponen` | `eproc-master-data` (DDL **030**) | Profil + sumber komponen; FK skor |
| `paket`, `paket_tahap` | `eproc-paket` | `evaluasi_metode_id`; tahap evaluasi / Stage hook |
| `bidding_submission`, `bidding_ronde` | `eproc-bidding` | Harga unsealed untuk `harga_otomatis` / `lowest_price` |
| `vendor` | `eproc-vendor` | FK vendor dinilai |
| `fw_users` | framework | Audit + `evaluasi_skor_evaluator_user_id` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-paket` | baca `paket` / tahap; Stage hook `evaluasi_teknis` (Task 2) | Knex + file stages di paket — **bukan** `module('eproc-paket')` dari Vue |
| `eproc-master-data` | baca formula/metode/komponen | Knex — CRUD profil di master, bukan di modul ini |
| `eproc-bidding` | baca `bidding_submission` (unsealed) | Knex |
| `eproc-penetapan` | **membaca** `evaluasi_hasil` | Penetapan query Knex sendiri — bukan panggil handler evaluasi dari Vue penetapan |
| `eproc-vendor` | baca vendor | FK |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `evaluasi_paket_picklist` | Panitia / baca | Picklist paket yang relevan untuk evaluasi (bukan panggil `eproc-paket`) |

Hasil ranking dikonsumsi penetapan lewat **tabel** `evaluasi_hasil` (bukan action proxy wajib di Task 1).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul evaluasi | `developer`, `tim-pengadaan`, `tim-pemeriksa`, `approver`, `executive` | 0 |
| `evaluasi_skor_list` | `evaluasi_skor` | `list` | Daftar skor per paket/vendor | `developer`, `tim-pengadaan`, `executive` | 0 |
| `evaluasi_skor_submit` | `evaluasi_skor` | `submit` | Submit/upsert skor manual (tolak `harga_otomatis`) | `developer`, `tim-pengadaan` | 1 |
| `evaluasi_hasil_hitung` | `evaluasi_hasil` | `hitung` | Hitung + snapshot hasil | `developer`, `tim-pengadaan` | 1 |
| `evaluasi_hasil_get` | `evaluasi_hasil` | `get` | Ambil ranking/snapshot | `developer`, `tim-pengadaan`, `tim-pemeriksa`, `approver`, `executive` | 0 |
| `negosiasi_list` | `negosiasi` | `list` | Daftar negosiasi | `developer`, `tim-pengadaan`, `tim-pemeriksa` | 0 |
| `negosiasi_upsert` | `negosiasi` | `upsert` | Buat/ubah ronde negosiasi | `developer`, `tim-pengadaan` | 1 |
| `negosiasi_submit_ba` | `negosiasi` | `submit_ba` | Unggah/simpan URL BA | `developer`, `tim-pengadaan` | 1 |
| `evaluasi_paket_picklist` | `evaluasi` | `paket_picklist` | Picklist paket evaluasi | `developer`, `tim-pengadaan` | 0 |
| `mpv_list` | `mpv` | `list` | List MPV (Fase 2 stub) | `developer`, `tim-pengadaan` | 0 |
| `mpv_upsert` | `mpv` | `upsert` | Upsert MPV (Fase 2 stub) | `developer`, `tim-pengadaan` | 1 |
| `fppmkl_list` | `fppmkl` | `list` | List FPPMKL (Fase 2 stub) | `developer`, `tim-pengadaan` | 0 |
| `fppmkl_upsert` | `fppmkl` | `upsert` | Upsert FPPMKL (Fase 2 stub) | `developer`, `tim-pengadaan` | 1 |
| `sanggah_list` | `sanggah` | `list` | List sanggah (Fase 2 stub) | `developer`, `tim-pengadaan` | 0 |
| `sanggah_upsert` | `sanggah` | `upsert` | Upsert sanggah (Fase 2 stub) | `developer`, `tim-pengadaan` | 1 |

> Action CRUD master formula/metode/komponen dan `paket_ubah_evaluasi_metode` **bukan** milik modul ini (lihat § Bukan Tanggung Jawab).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Hasil dihitung | `fw_log_activity` (`log=1`) | Audit |
| Skor disubmit | `fw_log_activity` (`log=1`) | Audit |
| BA negosiasi / approval | `fw-notifikasi` (Task 2) | Tim Pemeriksa / panitia |
| MPV/FPPMKL/sanggah (Fase 2) | TBD | — |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi (Task 2)
- `fwUserFacingErrors` — tolak skor `harga_otomatis`, validasi bobot/hitung
- Formula plugins lokal di `apps/mod/eproc-evaluasi/formulas/` (Task 2 — bukan `_shared`)

## Bukan Tanggung Jawab Modul Ini

- Recreate / CRUD master `evaluasi_formula`, `evaluasi_metode`, `evaluasi_metode_komponen` (`eproc-master-data` / skrip **030**)
- Action `paket_ubah_evaluasi_metode` — milik **`eproc-paket`** (batas: hanya sebelum evaluasi berjalan)
- Orkestrasi open/close tahap paket (Stage Engine di `eproc-paket`); modul ini menyediakan data + hook Stage Task 2
- Menulis `bidding_submission` / membuka ronde (`eproc-bidding`)
- Penetapan pemenang formal / SPK (`eproc-penetapan`)
- Runtime penuh MPV / FPPMKL / sanggah / HEA-TKDN (Fase 2+)
- Handler/Vue/formulas di Task 1 — hanya SPEC + DDL + RBAC
