# SPEC: stage-bidding

| Field | Nilai |
|-------|-------|
| Status | Implemented Task 2 (handler + UI + Stage hook e_bidding; prasyarat DDL/RBAC Task 1) |
| Plan | `docs/plans/11-bidding.md` |
| Requirement | FSD-5.2, FSD-5.7 (Fase 3); PRD §5 (e-Bidding multi-ronde); Tech Spec §4 / §6.1 (`bidding_*`, `lelang*`) / §7.2; Stage Architecture §6.3 |

## Tujuan Modul

Modul ini adalah **mesin ronde e-Bidding dinamis**: Tim Pengadaan mengonfigurasi rangkaian `bidding_ronde` per `paket_tahap` (tahap `e_bidding`), menyaring peserta, membuka/menutup ronde, dan Vendor mengirim submission tersegel (dokumen dan/atau harga). Perilaku ronde **data-driven** dari master `bidding_tipe_ronde` (sudah di seed 030) + flag per ronde — **bukan** enum hardcoded jumlah/label ronde di kode.

**Reverse Auction / lelang** (FSD-5.7) masuk kepemilikan modul yang sama (domain harga kompetitif). **Fase 3 implemented**: English Reverse Auction, validasi penurunan, anti-sniping, leaderboard visibilitas, Stage `reverse_auction`.

Status tahap paket tetap SSOT di `paket_tahap` (`paket`). Handler bidding **boleh** baca/tulis tabel domain via Knex; **jangan** memanggil handler `paket` / `module('paket', …)`. Hook Stage (`onOpen` / `validateCanClose` / `getSummary`) di `_shared/paketStages/bidding/` (Task 2).

## Flow

### Konfigurasi ronde (ilustrasi — bukan enum)

Jumlah dan label ronde bebas. Tiga contoh konfigurasi Tim Pengadaan:

1. **Satu ronde harga** — 1 baris `bidding_ronde`, tipe master `harga`, `bidding_ronde_wajib_harga = true` (setara SPH langsung).
2. **Dua amplop teknis + harga** — Ronde 1 tipe `dokumen` (`wajib_dokumen`, tanpa harga); Ronde 2 tipe `harga` (hanya setelah Ronde 1 `closed`, peserta di-filter).
3. **RFI–RFP–RFQ–BAFO** — 4 ronde: `informasi` → `dokumen` → `harga` (sering `ceiling_otomatis`) → `final` (`wajib_perbaikan_harga`).

### Alur utama

1. Tahap `e_bidding` dibuka di Stage Engine `paket` (`paket_tahap` → `ongoing`).
2. Panitia `bidding_ronde_konfigurasi` — insert/ubah ronde `draft` (urutan, label, tipe FK, flag, jadwal). Ronde berikutnya hanya boleh dibuka setelah ronde sebelumnya `closed`; boleh menambah ronde baru selama ronde berikutnya belum `ongoing`.
3. Panitia `bidding_ronde_peserta_filter` — set `included` / `excluded` / `withdrawn` per vendor (UNIQUE per ronde).
4. Panitia `bidding_ronde_buka` → status `ongoing` (jendela `mulai`/`selesai`).
5. Vendor `bidding_submission_submit` (own-data via `vendor_user`) — harga/TKDN/dokumen; harga disimpan `bidding_submission_disegel = true` sampai ronde ditutup.
6. Panitia `bidding_ronde_tutup` → `closed`; unseal via `bidding_submission_buka` (panitia setelah tutup).
7. Hasil harga/TKDN dibaca modul `evaluasi` (bukan ditulis di sini).

### Validasi submit (handler Task 2 — bukan hanya UI)

1. User ∈ `bidding_ronde_peserta` dengan status `included`.
2. Ronde `bidding_ronde_status = ongoing` dan dalam jendela waktu.
3. Jika `bidding_ronde_ceiling_otomatis`: harga ≤ min harga ronde sebelumnya (yang `closed`).
4. Jika `bidding_ronde_wajib_perbaikan_harga`: harga < harga sendiri di ronde sebelumnya.
5. Jika `bidding_ronde_wajib_dokumen` / `wajib_harga`: dokumen / harga wajib ada.
6. Sealed sampai tutup ronde.

### Lelang (Fase 3)

1. Tahap `reverse_auction` — satu baris `lelang` per `paket_tahap`.
2. Panitia `lelang_konfigurasi` (scheduled) → `lelang_buka` → vendor `lelang_bid_submit` (row-lock, penurunan minimal, anti-sniping) → `lelang_tutup` atau auto-close saat waktu habis.
3. `lelang_leaderboard` menyesuaikan `lelang_mode_visibilitas`; harga reserve tidak dikirim ke vendor.
4. Hanya vendor yang punya baris `evaluasi_hasil` (jika snapshot sudah ada) yang boleh bid.

### Status / state

| Entitas | Nilai |
|---------|-------|
| `bidding_ronde_status` | `draft` → `ongoing` → `closed` |
| `bidding_ronde_peserta_status` | `included` \| `excluded` \| `withdrawn` |
| `lelang_status` (Fase 3) | `scheduled` → `ongoing` → `closed` |

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Konfigurasi/buka/tutup ronde, filter peserta, list/unseal submission, picklist, lelang panitia |
| `vendor` | Own-data: list ronde/submission, submit, leaderboard lelang |
| `executive` | Baca opsional (list ronde/submission, leaderboard) |

## Requirement yang Dicakup

- FSD-5.2 — e-Bidding multi-ronde dinamis (konfigurasi, filter peserta, sealed, ceiling, wajib perbaikan harga)
- FSD-5.7 — Reverse Auction / lelang (runtime Fase 3 implemented)
- Tech Spec §6.1 / §7.2 — katalog tabel + matriks action bidding/lelang
- Stage Architecture §6.3 — flow ronde data-driven; Stage hook di Task 2

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `bidding_ronde` | Ronde per `paket_tahap`; UNIQUE `(paket_tahap_id, bidding_ronde_urutan)` | `tenant_id` |
| `bidding_ronde_peserta` | Include/exclude/withdrawn per vendor per ronde | `tenant_id` |
| `bidding_submission` | Satu submission per vendor per ronde (harga/TKDN sealed) | `tenant_id` |
| `bidding_submission_dokumen` | Lampiran dokumen submission | `tenant_id` |
| `lelang` | Konfigurasi reverse auction per `paket_tahap` (Fase 3) | `tenant_id` |
| `lelang_bid` | Bid vendor pada lelang (Fase 3) | `tenant_id` |

### Dibaca (milik modul lain / fw) — tidak di-CREATE di 047

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `bidding_tipe_ronde` | `master-data` (DDL 030) | FK tipe ronde; picklist |
| `paket`, `paket_tahap` | `paket` | FK tahap `e_bidding` / `reverse_auction`; Stage hook |
| `tender_undangan` | `tender` | Kandidat peserta awal (opsional) |
| `vendor`, `vendor_user` | `vendor` | Own-data vendor |
| `fw_users` | framework | Audit FK |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket` | baca `paket_tahap`; Stage hook Task 2 | Knex + file `stages/bidding/*` di paket — **bukan** panggil handler paket dari Vue stage-bidding |
| `master-data` | baca `bidding_tipe_ronde` | Knex / picklist lokal |
| `tender` | baca undangan (kandidat) | Knex — bukan submission harga |
| `vendor` | baca `vendor_user` | Own-data |
| `evaluasi` | evaluasi **membaca** `bidding_submission` | Evaluasi tidak menulis submission |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `bidding_tipe_ronde_picklist` | Panitia | Proxy baca master tipe ronde (bukan panggil `master-data`) |
| `bidding_paket_tahap_picklist` | Panitia | Picklist `paket_tahap` tahap bidding untuk konfigurasi |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul stage-bidding | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `bidding_ronde_list` | `bidding_ronde` | `list` | Daftar ronde per tahap/paket | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `bidding_ronde_konfigurasi` | `bidding_ronde` | `konfigurasi` | Buat/ubah ronde draft | `developer`, `tim-pengadaan` | 1 |
| `bidding_ronde_buka` | `bidding_ronde` | `buka` | Buka ronde → ongoing | `developer`, `tim-pengadaan` | 1 |
| `bidding_ronde_tutup` | `bidding_ronde` | `tutup` | Tutup ronde → closed | `developer`, `tim-pengadaan` | 1 |
| `bidding_ronde_peserta_filter` | `bidding_ronde_peserta` | `filter` | Include/exclude/withdrawn peserta | `developer`, `tim-pengadaan` | 1 |
| `bidding_submission_submit` | `bidding_submission` | `submit` | Vendor submit sealed (own-data) | `developer`, `vendor` | 1 |
| `bidding_submission_list` | `bidding_submission` | `list` | Daftar submission (vendor: own) | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `bidding_submission_buka` | `bidding_submission` | `buka` | Unseal submission setelah ronde closed | `developer`, `tim-pengadaan` | 1 |
| `bidding_tipe_ronde_picklist` | `bidding_tipe_ronde` | `picklist` | Picklist tipe ronde master | `developer`, `tim-pengadaan` | 0 |
| `bidding_paket_tahap_picklist` | `bidding` | `paket_tahap_picklist` | Picklist tahap paket bidding | `developer`, `tim-pengadaan` | 0 |
| `lelang_konfigurasi` | `lelang` | `konfigurasi` | Konfigurasi lelang | `developer`, `tim-pengadaan` | 1 |
| `lelang_buka` | `lelang` | `buka` | Buka lelang | `developer`, `tim-pengadaan` | 1 |
| `lelang_tutup` | `lelang` | `tutup` | Tutup lelang | `developer`, `tim-pengadaan` | 1 |
| `lelang_bid_submit` | `lelang_bid` | `submit` | Submit bid (vendor own-data) | `developer`, `vendor` | 1 |
| `lelang_leaderboard` | `lelang` | `leaderboard` | Leaderboard | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Ronde dibuka | `fw-notifikasi` (Task 2) | Vendor `included` |
| Ronde ditutup / unseal | `fw_log_activity` (`log=1`) | Audit |
| Submission diterima | `fw_log_activity` (`log=1`) | Audit |
| Lelang (Fase 3) | TBD realtime / polling | Vendor + panitia |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi
- `fwUserFacingErrors` — pesan validasi submit/ceiling/jendela waktu
- (Task 2) pola notifikasi domain bila sudah ada helper eproc notify
- UI: `EprocDomainCard` (chrome Card), `AppTable` / `AppTableToolbar` (ronde, lelang, detail)

## Bukan Tanggung Jawab Modul Ini

- Orkestrasi open/close tahap paket (`paket` Stage Engine) — modul ini hanya data ronde + hook Stage di folder paket
- Evaluasi teknis/biaya, MPV, FPPMKL, penetapan (`evaluasi`)
- Aanwijzing, undangan/apply, beauty contest (`tender`)
- Master tipe ronde CRUD admin (`master-data` — tabel `bidding_tipe_ronde` sudah di 030)
- Membuat ulang tabel `bidding_tipe_ronde`
- Penetapan pemenang otomatis dari harga lelang (tetap lewat `penetapan`)

## Catatan (2026-10-12)
Aturan murni harga/jendela ronde (`isWithinRoundWindow`, `validateCeilingHarga`, `validatePerbaikanHarga`, parse harga/TKDN) dipindah ke `_shared/eprocBiddingRules.ts` karena dipakai juga modul `paket-pekerjaan` (penyedia mengirim penawaran SPH ke `bidding_submission`). Tabel `bidding_submission` ditulis dua modul; ronde pada tahap `penawaran_harga` dibuat otomatis oleh tahap SPH di `paket`.

