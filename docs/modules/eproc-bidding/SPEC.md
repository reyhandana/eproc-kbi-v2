# SPEC: eproc-bidding

| Field | Nilai |
|-------|-------|
| Status | Implemented Task 2 (handler + UI + Stage hook e_bidding; prasyarat DDL/RBAC Task 1) |
| Plan | `docs/plans/11-eproc-bidding.md` |
| Requirement | FSD-5.2, FSD-5.7 (Fase 3); PRD §5 (e-Bidding multi-ronde); Tech Spec §4 / §6.1 (`bidding_*`, `lelang*`) / §7.2; Stage Architecture §6.3 |

## Tujuan Modul

Modul ini adalah **mesin ronde e-Bidding dinamis**: Tim Pengadaan mengonfigurasi rangkaian `bidding_ronde` per `paket_tahap` (tahap `e_bidding`), menyaring peserta, membuka/menutup ronde, dan Vendor mengirim submission tersegel (dokumen dan/atau harga). Perilaku ronde **data-driven** dari master `bidding_tipe_ronde` (sudah di seed 030) + flag per ronde — **bukan** enum hardcoded jumlah/label ronde di kode.

**Reverse Auction / lelang** (FSD-5.7) masuk kepemilikan modul yang sama (domain harga kompetitif), tetapi **Fase 3**: DDL `lelang` / `lelang_bid` disiapkan sekarang; action stub di Task 2 (tolak dengan pesan Fase 3 sampai diimplementasi).

Status tahap paket tetap SSOT di `paket_tahap` (`eproc-paket`). Handler bidding **boleh** baca/tulis tabel domain via Knex; **jangan** memanggil handler `eproc-paket` / `module('eproc-paket', …)`. Hook Stage (`onOpen` / `validateCanClose` / `getSummary`) di `eproc-paket/stages/bidding/` (Task 2).

## Flow

### Konfigurasi ronde (ilustrasi — bukan enum)

Jumlah dan label ronde bebas. Tiga contoh konfigurasi Tim Pengadaan:

1. **Satu ronde harga** — 1 baris `bidding_ronde`, tipe master `harga`, `bidding_ronde_wajib_harga = true` (setara SPH langsung).
2. **Dua amplop teknis + harga** — Ronde 1 tipe `dokumen` (`wajib_dokumen`, tanpa harga); Ronde 2 tipe `harga` (hanya setelah Ronde 1 `closed`, peserta di-filter).
3. **RFI–RFP–RFQ–BAFO** — 4 ronde: `informasi` → `dokumen` → `harga` (sering `ceiling_otomatis`) → `final` (`wajib_perbaikan_harga`).

### Alur utama

1. Tahap `e_bidding` dibuka di Stage Engine `eproc-paket` (`paket_tahap` → `ongoing`).
2. Panitia `bidding_ronde_konfigurasi` — insert/ubah ronde `draft` (urutan, label, tipe FK, flag, jadwal). Ronde berikutnya hanya boleh dibuka setelah ronde sebelumnya `closed`; boleh menambah ronde baru selama ronde berikutnya belum `ongoing`.
3. Panitia `bidding_ronde_peserta_filter` — set `included` / `excluded` / `withdrawn` per vendor (UNIQUE per ronde).
4. Panitia `bidding_ronde_buka` → status `ongoing` (jendela `mulai`/`selesai`).
5. Vendor `bidding_submission_submit` (own-data via `vendor_user`) — harga/TKDN/dokumen; harga disimpan `bidding_submission_disegel = true` sampai ronde ditutup.
6. Panitia `bidding_ronde_tutup` → `closed`; unseal via `bidding_submission_buka` (panitia setelah tutup).
7. Hasil harga/TKDN dibaca modul `eproc-evaluasi` (bukan ditulis di sini).

### Validasi submit (handler Task 2 — bukan hanya UI)

1. User ∈ `bidding_ronde_peserta` dengan status `included`.
2. Ronde `bidding_ronde_status = ongoing` dan dalam jendela waktu.
3. Jika `bidding_ronde_ceiling_otomatis`: harga ≤ min harga ronde sebelumnya (yang `closed`).
4. Jika `bidding_ronde_wajib_perbaikan_harga`: harga < harga sendiri di ronde sebelumnya.
5. Jika `bidding_ronde_wajib_dokumen` / `wajib_harga`: dokumen / harga wajib ada.
6. Sealed sampai tutup ronde.

### Lelang (Fase 3 stub)

1. Tahap `reverse_auction` — tabel `lelang` (1 per `paket_tahap`) + `lelang_bid`.
2. Action `lelang_*` didaftarkan di RBAC sekarang; Task 2 stub → `ERR_VALIDATE_422` "Lelang belum aktif (Fase 3)" kecuali implementasi Fase 3.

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
| `tim-pengadaan` | Konfigurasi/buka/tutup ronde, filter peserta, list/unseal submission, picklist, lelang panitia (stub) |
| `vendor` | Own-data: list ronde/submission, submit, leaderboard lelang stub |
| `executive` | Baca opsional (list ronde/submission, leaderboard stub) |

## Requirement yang Dicakup

- FSD-5.2 — e-Bidding multi-ronde dinamis (konfigurasi, filter peserta, sealed, ceiling, wajib perbaikan harga)
- FSD-5.7 — Reverse Auction / lelang (DDL sekarang; runtime Fase 3)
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
| `bidding_tipe_ronde` | `eproc-master-data` (DDL 030) | FK tipe ronde; picklist |
| `paket`, `paket_tahap` | `eproc-paket` | FK tahap `e_bidding` / `reverse_auction`; Stage hook |
| `tender_undangan` | `eproc-tender` | Kandidat peserta awal (opsional) |
| `vendor`, `vendor_user` | `eproc-vendor` | Own-data vendor |
| `fw_users` | framework | Audit FK |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-paket` | baca `paket_tahap`; Stage hook Task 2 | Knex + file `stages/bidding/*` di paket — **bukan** panggil handler paket dari Vue bidding |
| `eproc-master-data` | baca `bidding_tipe_ronde` | Knex / picklist lokal |
| `eproc-tender` | baca undangan (kandidat) | Knex — bukan submission harga |
| `eproc-vendor` | baca `vendor_user` | Own-data |
| `eproc-evaluasi` | evaluasi **membaca** `bidding_submission` | Evaluasi tidak menulis submission |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `bidding_tipe_ronde_picklist` | Panitia | Proxy baca master tipe ronde (bukan panggil `eproc-master-data`) |
| `bidding_paket_tahap_picklist` | Panitia | Picklist `paket_tahap` tahap bidding untuk konfigurasi |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul bidding | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |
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
| `lelang_konfigurasi` | `lelang` | `konfigurasi` | Konfigurasi lelang (Fase 3 stub) | `developer`, `tim-pengadaan` | 1 |
| `lelang_buka` | `lelang` | `buka` | Buka lelang (Fase 3 stub) | `developer`, `tim-pengadaan` | 1 |
| `lelang_tutup` | `lelang` | `tutup` | Tutup lelang (Fase 3 stub) | `developer`, `tim-pengadaan` | 1 |
| `lelang_bid_submit` | `lelang_bid` | `submit` | Submit bid (Fase 3 stub; vendor own-data) | `developer`, `vendor` | 1 |
| `lelang_leaderboard_get` | `lelang` | `leaderboard` | Leaderboard (Fase 3 stub) | `developer`, `tim-pengadaan`, `vendor`, `executive` | 0 |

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

## Bukan Tanggung Jawab Modul Ini

- Orkestrasi open/close tahap paket (`eproc-paket` Stage Engine) — modul ini hanya data ronde + hook Stage di folder paket
- Evaluasi teknis/biaya, MPV, FPPMKL, penetapan (`eproc-evaluasi`)
- Aanwijzing, undangan/apply, beauty contest (`eproc-tender`)
- Master tipe ronde CRUD admin (`eproc-master-data` — tabel `bidding_tipe_ronde` sudah di 030)
- Membuat ulang tabel `bidding_tipe_ronde`
- Implementasi runtime Reverse Auction penuh (Fase 3 — hanya DDL + action stub)
