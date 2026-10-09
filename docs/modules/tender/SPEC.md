# SPEC: tender

| Field | Nilai |
|-------|-------|
| Status | Implemented Task 2 (handler + UI; prasyarat DDL/RBAC Task 1) |
| Plan | `docs/plans/10-tender.md` |
| Requirement | FSD-5.1, FSD-5.3; PRD §5 (undangan vs apply, aanwijzing); Tech Spec §4 / §6.1 (`aanwijzing*`, `beauty_contest`) / §7 |

## Tujuan Modul

Modul ini adalah **sisi interaksi vendor non-harga**: daftar paket published (portal MVP di dalam modul), **undangan terbatas** vs **apply terbuka** (filter KBLI), **aanwijzing** (jadwal, presensi, Q&A, BA/notulen), dan **beauty contest** (pluggable — hanya bila tahap ada di `metode_tahap` paket).

Data meeting dan partisipasi hidup di tabel milik modul ini. Status tahap tetap SSOT di `paket_tahap` (`paket`); handler tender **boleh** update `paket_tahap` lewat Knex bila perlu (mis. sync status), **jangan** memanggil handler `paket` / `module('paket', …)`.

## Flow

### Portal / daftar paket (MVP)

1. Vendor atau panitia membuka modul → `data_list` / `paket_publik_list`.
2. Daftar paket berstatus **`published`** / **`berjalan`** (bukan HPS rahasia). Portal CMS terpisah / `fw-berita` **tidak wajib** di MVP — halaman daftar tender di modul ini cukup.
3. Vendor own-data: resolve `vendor_id` dari `vendor_user` + `ctx.currentUser.userId` (bukan `vendor_id` mentah dari client).

### Undangan terbatas vs apply terbuka

1. **Metode terbatas:** Tim Pengadaan mengirim undangan (`undangan_kirim`) ke vendor yang ada di `usulan_vendor` (usulan sumber paket) dan/atau yang dipilih untuk paket. Baris masuk `tender_undangan` dengan `tender_undangan_sumber = 'undangan'`. Vendor tanpa baris undangan **tidak** boleh apply.
2. **Apply terbuka:** Vendor `active` memanggil `apply_paket` → insert `tender_undangan` dengan `tender_undangan_sumber = 'apply'`.
3. **Filter KBLI** (`paket_detail.paket_kbli` — perluasan MVP, nullable):
   - `paket_kbli` null atau kosong → izinkan semua vendor `active`.
   - `paket_kbli` terisi → irisan non-kosong dengan `vendor_detail.vendor_kbli`; bila kosong → tolak apply / sembunyikan dari list vendor.
4. UNIQUE `(paket_id, vendor_id)` pada `tender_undangan` — undangan atau apply sekali per vendor per paket.

### Aanwijzing

1. Tahap `aanwijzing` dibuka di Stage Engine `paket` (`paket_tahap` → `ongoing`).
2. Panitia `aanwijzing_upsert`: satu meeting per `paket_tahap_id` (UNIQUE) — jadwal, lokasi, URL notulen/BA.
3. Vendor / panitia `aanwijzing_presensi_set` — hadir/tidak; UNIQUE `(aanwijzing_id, vendor_id)`.
4. Vendor `aanwijzing_tanya_insert`; panitia `aanwijzing_jawab` (isi `aanwijzing_jawaban`).
5. Tutup tahap tetap lewat `paket` stage close; data meeting tetap di tabel tender.

### Beauty contest (pluggable)

1. Hanya relevan jika `metode_tahap` paket memuat tahap beauty contest (`tahap_kode` sesuai seed).
2. Panitia `beauty_contest_upsert` / `beauty_contest_skor` per `(paket_tahap_id, vendor_id)`.
3. UI boleh menampilkan panel; bila tahap tidak ada di mapping metode → skip (tidak error keras di list utama).

### Status / state

Tidak ada state machine sendiri di header tender. Partisipasi = adanya baris `tender_undangan`. Tahap = status di `paket_tahap` (`pending` → `ongoing` → `closed` | `skipped`).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Undangan, kelola aanwijzing/BA, jawab Q&A, beauty contest, picklist |
| `vendor` | Own-data: list publik, apply, lihat undangan, presensi, tanya, baca aanwijzing/BC |
| `executive` | Baca opsional (list publik, get aanwijzing, list BC) |

## Requirement yang Dicakup

- FSD-5.1 — Halaman publik & vendor invitation; apply terbuka filter KBLI; terbatas wajib undangan
- FSD-5.3 — Aanwijzing (inti: jadwal, presensi, BA); beauty contest konfigurabel
- PRD — Undangan vs apply terbuka (Must Have)
- Tech Spec §6.1 — `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `beauty_contest`; perluasan `tender_undangan` + `paket_detail.paket_kbli` (MVP, bukan katalog §6.1 lama)

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `tender_undangan` | Partisipasi paket: undangan atau apply; UNIQUE `(paket_id, vendor_id)` | `tenant_id` |
| `aanwijzing` | Meeting per `paket_tahap_id` (1:1 UNIQUE) — jadwal, lokasi, notulen URL | `tenant_id` |
| `aanwijzing_presensi` | Kehadiran vendor per meeting | `tenant_id` |
| `aanwijzing_tanya_jawab` | Q&A vendor ↔ panitia | `tenant_id` |
| `beauty_contest` | Jadwal/skor/catatan per vendor per tahap BC | `tenant_id` |

### Ditulis kolom (perluasan tabel milik `paket`)

| Tabel.kolom | Fungsi |
|-------------|--------|
| `paket_detail.paket_kbli` | Array KBLI untuk filter apply terbuka; null/empty = tanpa filter |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket`, `paket_detail`, `paket_tahap` | `paket` | List publik; FK tahap; filter KBLI; opsional update status tahap via Knex |
| `usulan`, `usulan_vendor` | `usulan` | Sumber undangan terbatas |
| `vendor`, `vendor_detail`, `vendor_user` | `vendor` | Status active, KBLI, resolve own-data |
| `metode_tahap`, `tahap` | `master-data` | Cek tahap beauty contest pluggable |
| `fw_users` | framework | Audit FK |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket` | baca `paket*` / tulis status `paket_tahap` bila perlu | Knex di handler tender — **bukan** panggil handler mereka |
| `usulan` | baca `usulan_vendor` | Knex — sumber kandidat undangan |
| `vendor` | baca profil / KBLI / `vendor_user` | Knex — own-data + filter apply |
| `bidding` | tidak menulis submission | Batas: harga/ronde di bidding |
| `master-data` | baca `tahap` / `metode_tahap` | Pluggable beauty contest |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `paket_publik_list` | Vendor / panitia / executive | Proxy baca paket published (tanpa HPS rahasia) — bukan panggil `paket` |
| `tender_paket_picklist` | Panitia | Picklist paket untuk undangan/aanwijzing |
| `tender_vendor_picklist` | Panitia | Picklist vendor aktif (undangan) |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul tender | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `paket_publik_list` | `paket_publik` | `list` | Daftar paket published (portal MVP) | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `undangan_kirim` | `undangan` | `kirim` | Kirim undangan terbatas → `tender_undangan` | `developer`, `tim-pengadaan` | 1 |
| `apply_paket` | `apply` | `paket` | Vendor apply terbuka (+ cek KBLI) | `developer`, `vendor` | 1 |
| `aanwijzing_get` | `aanwijzing` | `get` | Detail meeting + ringkas presensi/Q&A | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `aanwijzing_upsert` | `aanwijzing` | `upsert` | Buat/ubah jadwal, lokasi, notulen | `developer`, `tim-pengadaan` | 1 |
| `aanwijzing_presensi_set` | `aanwijzing_presensi` | `set` | Set kehadiran (vendor own / panitia) | `developer`, `tim-pengadaan`, `vendor` | 1 |
| `aanwijzing_tanya_insert` | `aanwijzing_tanya` | `insert` | Vendor ajukan pertanyaan | `developer`, `vendor` | 1 |
| `aanwijzing_jawab` | `aanwijzing` | `jawab` | Panitia jawab Q&A | `developer`, `tim-pengadaan` | 1 |
| `beauty_contest_list` | `beauty_contest` | `list` | Daftar BC per tahap/paket | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `beauty_contest_upsert` | `beauty_contest` | `upsert` | Jadwal/catatan BC per vendor | `developer`, `tim-pengadaan` | 1 |
| `beauty_contest_skor` | `beauty_contest` | `skor` | Isi skor BC | `developer`, `tim-pengadaan` | 1 |
| `tender_paket_picklist` | `tender` | `paket_picklist` | Picklist paket | `developer`, `tim-pengadaan` | 0 |
| `tender_vendor_picklist` | `tender` | `vendor_picklist` | Picklist vendor aktif | `developer`, `tim-pengadaan` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Undangan dikirim | `fw-notifikasi` (Task 2) | Vendor terundang |
| Apply diterima | `fw_log_activity` (`log=1`) | Audit |
| Jawaban Q&A aanwijzing | `fw-notifikasi` (opsional Task 2) | Vendor penanya |
| Skor / jadwal BC | `fw_log_activity` (`log=1`) | Audit |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi
- `fwUserFacingErrors` — pesan validasi apply/undangan/KBLI
- (Task 2) pola notifikasi domain bila sudah ada helper eproc notify
- UI: `EprocDomainCard` (chrome Card), `AppTable` / `AppTableToolbar` (portal, partisipasi, detail)

## Bukan Tanggung Jawab Modul Ini

- Orkestrasi open/close tahap (`paket` Stage Engine)
- Submission harga / ronde e-Bidding / lelang (`bidding`)
- Evaluasi teknis/biaya, MPV, FPPMKL (`evaluasi`)
- Pembentukan paket, TOR/HPS, materialisasi `paket_tahap` (`paket`)
- Profil vendor / onboarding (`vendor`)
- CMS portal publik wajib lewat `fw-berita` (MVP: list di modul ini)

## Catatan: modul paket-pekerjaan (2026-10-09)
Antarmuka penyedia untuk melihat pengumuman dan Apply (wizard persyaratan + pakta integritas) kini ada di modul `paket-pekerjaan`. Modul itu juga menulis `tender_undangan` (`sumber='apply'`) — tabel ini ditulis dua modul. Fungsi kelayakan (`isMetodeTerbuka`, `kbliIntersects`, `isPaketStatusPublik`) dipindah ke `_shared/eprocTenderEligibility.ts`; `isMetodeTerbuka` kini mengenali metode baku "Tender" sebagai terbuka.
