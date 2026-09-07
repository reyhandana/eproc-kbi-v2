# SPEC: eproc-penetapan

| Field | Nilai |
|-------|-------|
| Status | Draft Task 1 (SPEC + DDL + RBAC; handler/Vue/Stage di Task 2) |
| Plan | `docs/plans/13-eproc-penetapan.md` |
| Requirement | FSD-6.1, FSD-6.2; PRD §5 (penetapan); Tech Spec §4 / §6.1 (`penetapan`, `pic`) / §7; Stage Architecture `penetapan_pemenang` / `assign_pic` |

## Tujuan Modul

Modul ini menangani **rekomendasi & penetapan pemenang** berdasarkan snapshot ranking `evaluasi_hasil` (bukan harga lelang otomatis), serta **Assign PIC** pelaksana paket (FSD-6.2). Tim Pengadaan meninjau ranking, menyimpan dasar ranking ringkas, mengajukan rekomendasi, lalu menetapkan pemenang (dengan approval opsional per flag tenant / Fase 2). Setelah ditetapkan, PIC dapat ditugaskan. Modul `eproc-kontrak` membaca baris `penetapan` berstatus `ditetapkan` lewat Knex sendiri.

## Flow

1. Baca `evaluasi_hasil` ranking untuk paket (Knex di handler modul ini) → tampilkan banding ranking di UI (Task 2).
2. `penetapan_rekomendasi` — buat/ubah baris `penetapan`: status `direkomendasikan`; salin ringkas ranking ke `penetapan_dasar_ranking` (JSONB); set `vendor_id_pemenang` dari pilihan panitia (wajib ada baris `evaluasi_hasil` untuk vendor tersebut).
3. **Approval opsional** (flag tenant / Fase 2): status `pending_approval` → `penetapan_approve` / `penetapan_reject` (action terdaftar; runtime stub sampai diimplementasi). MVP tanpa flag: panitia boleh langsung ke langkah 4.
4. `penetapan_tetapkan` — **wajib** ada minimal satu `evaluasi_hasil` untuk paket; status → `ditetapkan`; `log=1`; notifikasi internal (Task 2). Tidak boleh otomatis dari harga lelang/bidding saja.
5. `pic_assign` — setelah atau bersamaan dengan penetapan: tugaskan `user_id` sebagai PIC paket (`pic_status=aktif`); nonaktifkan PIC aktif sebelumnya bila diganti.
6. Stage hook `penetapan_pemenang` (dan opsional `assign_pic`) di `eproc-paket/stages/` — **Task 2**; modul ini menyediakan data + aturan bisnis.

### Status / state

| Entitas | Nilai |
|---------|-------|
| `penetapan_status` | `draft` → `direkomendasikan` → (`pending_approval`) → `ditetapkan` \| `dibatalkan` |
| `pic_status` | `aktif` \| `nonaktif` |

**Isolasi penetapan (MVP):** UNIQUE `paket_id` — satu baris penetapan aktif per paket (history multi-baris ditunda).

**PIC (MVP):** UNIQUE `(paket_id, user_id)`; runtime Task 2 menegakkan **paling banyak satu** baris `pic_status = aktif` per paket (saat assign baru, nonaktifkan yang lama).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Rekomendasi, tetapkan, assign PIC, list/get, picklist |
| `approver` | Baca penetapan + approve/reject (Fase 2 stub) |
| `executive` | Baca opsional (list/get penetapan, list PIC) |

## Requirement yang Dicakup

- FSD-6.1 — penetapan pemenang dari hasil evaluasi + rekomendasi + approval berjenjang (opsional)
- FSD-6.2 — Assign PIC (pluggable)
- Tech Spec §6.1 — tabel `penetapan`, `pic`; mutasi sensitif `log=1`
- Business rule: penetapan **tidak** otomatis murni dari harga terendah lelang

## Tabel DB

### Ditulis (milik modul ini) — DDL `051`

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `penetapan` | Rekomendasi/penetapan pemenang + dasar ranking JSONB; UNIQUE `paket_id` (MVP) | `tenant_id` |
| `pic` | Assign PIC per paket; UNIQUE `(paket_id, user_id)` | `tenant_id` |

### Dibaca (milik modul lain / fw) — **tidak** di-CREATE di 051

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `evaluasi_hasil` | `eproc-evaluasi` (DDL **049**) | Ranking/snapshot wajib sebelum rekomendasi & tetapkan |
| `paket`, `paket_tahap` | `eproc-paket` | Konteks paket; Stage `penetapan_pemenang` (Task 2) |
| `vendor` | `eproc-vendor` | FK `vendor_id_pemenang` |
| `fw_users` | framework | Audit + `pic.user_id` + `approved_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-evaluasi` | baca `evaluasi_hasil` | Knex di handler penetapan — **bukan** `module('eproc-evaluasi')` dari Vue |
| `eproc-paket` | baca paket/tahap; Stage hook Task 2 | Knex + file stages di paket |
| `eproc-kontrak` | **membaca** `penetapan` status `ditetapkan` | Handler kontrak query Knex sendiri |
| `eproc-vendor` | baca vendor | FK |
| Tender / dashboard vendor | pengumuman pemenang | Vendor lihat lewat modul tender/dashboard — bukan action vendor di modul ini |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `penetapan_paket_picklist` | Panitia / baca | Picklist paket relevan untuk penetapan |
| `penetapan_hasil_picklist` | Panitia | Picklist ringkas ranking `evaluasi_hasil` per paket (hindari panggil modul evaluasi dari Vue) |

Konsumen kontrak membaca tabel `penetapan` langsung (bukan wajib lewat action proxy modul ini).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul penetapan | `developer`, `tim-pengadaan`, `approver`, `executive` | 0 |
| `penetapan_list` | `penetapan` | `list` | Daftar penetapan | `developer`, `tim-pengadaan`, `approver`, `executive` | 0 |
| `penetapan_get` | `penetapan` | `get` | Detail penetapan + dasar ranking | `developer`, `tim-pengadaan`, `approver`, `executive` | 0 |
| `penetapan_rekomendasi` | `penetapan` | `rekomendasi` | Ajukan/ubah rekomendasi pemenang | `developer`, `tim-pengadaan` | 1 |
| `penetapan_tetapkan` | `penetapan` | `tetapkan` | Tetapkan pemenang (wajib ada `evaluasi_hasil`) | `developer`, `tim-pengadaan` | 1 |
| `penetapan_approve` | `penetapan` | `approve` | Setujui penetapan (Fase 2 stub) | `developer`, `approver` | 1 |
| `penetapan_reject` | `penetapan` | `reject` | Tolak penetapan (Fase 2 stub) | `developer`, `approver` | 1 |
| `pic_list` | `pic` | `list` | Daftar PIC per paket | `developer`, `tim-pengadaan`, `executive` | 0 |
| `pic_assign` | `pic` | `assign` | Assign / ganti PIC aktif | `developer`, `tim-pengadaan` | 1 |
| `penetapan_paket_picklist` | `penetapan` | `paket_picklist` | Picklist paket | `developer`, `tim-pengadaan` | 0 |
| `penetapan_hasil_picklist` | `penetapan` | `hasil_picklist` | Picklist ranking evaluasi | `developer`, `tim-pengadaan` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Pemenang ditetapkan | `fw_log_activity` (`log=1`) + `fw-notifikasi` (Task 2) | Internal (panitia / approver / PIC) |
| Rekomendasi / assign PIC | `fw_log_activity` (`log=1`) | Audit |
| Approval approve/reject (Fase 2) | `fw-notifikasi` | Panitia / approver |
| Pengumuman ke vendor | Tender / dashboard (bukan kanal langsung modul ini) | Vendor |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi (Task 2)
- `fwUserFacingErrors` — validasi tanpa `evaluasi_hasil`, status ilegal
- `eprocApproval` (opsional Fase 2) — approval berjenjang bila flag tenant aktif

## Bukan Tanggung Jawab Modul Ini

- Menghitung / menulis `evaluasi_hasil` / skor (`eproc-evaluasi`)
- Orkestrasi open/close tahap paket (Stage Engine di `eproc-paket`); hook Stage ditulis di Task 2
- Membuat kontrak / SPK (`eproc-kontrak`)
- Pengumuman publik vendor (tender/dashboard)
- History multi-penetapan per paket (MVP: UNIQUE `paket_id`)
- Handler/Vue/Stage di Task 1 — hanya SPEC + DDL + RBAC
