# SPEC: kontrak

> **Retired (2026-10-24).** Layar dan handler pindah ke modul **`contract-closure`** (`apps/mod/contract-closure/`, SPEC `docs/modules/contract-closure/SPEC.md`). Registrasi `fw_modules` / RBAC dan tautan `md_tahap_module` dicabut oleh `docs/database/script/292_retire_kontrak_module.sql` (**belum dieksekusi**). Tahap `bast` tetap di `contract-bast`. Isi di bawah ini arsip perilaku lama.

| Field | Nilai |
|-------|-------|
| Status | **Retired** — digantikan `contract-closure`. Skrip cabut: `292_retire_kontrak_module.sql` (belum dieksekusi) |
| Plan | `docs/plans/14-kontrak.md`; Contract Management: `docs/superpowers/plans/2026-10-23-contract-management.md` |
| Requirement | FSD-7.1–7.4; PRD §5.7 (kontrak); Tech Spec §4 / §6.1; Stage Architecture §6.2 / §8 (dual tulis tahap paket) |

## Tujuan Modul

Modul **`kontrak`** = **penutupan pengadaan** per paket menang: buat header kontrak, repository versioning, PO/SPK, Agreement, Kick Off, TTE internal, handoff Legal — **tanpa** pelaksanaan pasca tanda tangan (modul **`contract`**) dan **tanpa** BAST operasional pelaksanaan (modul **`contract-bast`**, Task Fase 0).

Tiga pola penutupan lewat flag tenant `contract_closure_pattern`. Pola B tetap PO/SPK + Agreement di modul ini. Aksi `bast_submit` / `bast_approve` / `bast_reject` **tidak lagi dijalankan** di handler: pemanggil mendapat pesan untuk memakai modul `contract-bast`. Tab BAST hanya membuka modul itu lewat shell (`openModule`), bukan `module('contract-bast')`.

**Rename tabel (planned migrasi Fase 0, Task 0.2–0.3):** `kontrak` → `contract`, `kontrak_versi` → `contract_version`, `kontrak_legal` → `contract_legal`; FK `kontrak_id` → `contract_id`. **Kode runtime dan DDL saat ini masih `kontrak*`** — SPEC mendeskripsikan target; jangan asumsikan rename sudah live.

Pelaksanaan (milestone, progres, termin, BAST execution, garansi, evaluasi): lihat `docs/modules/contract/SPEC.md` dan sibling `contract-*`.

## Flow

### Pola B — MVP (`po_spk_agreement_bast`)

1. Prasyarat: `penetapan` untuk paket berstatus `ditetapkan` (dibaca Knex; bukan `module('penetapan')`).
2. `kontrak_insert` — buat baris `kontrak` (UNIQUE `paket_id`): salin `vendor_id` pemenang + nilai dari penetapan/paket; set `kontrak_pola_penutupan` dari flag tenant (default MVP `po_spk_agreement_bast`); status awal `draft`; `log=1`.
3. `kontrak_versi_add` — unggah/daftar versi dokumen (`draft` / `revisi` / `addendum`); UNIQUE `(kontrak_id, kontrak_versi_nomor)`; `log=1`.
4. `po_spk_upsert` — isi PO/SPK: nominal, ruang lingkup, **ToP** di `po_spk_termin` (JSONB); hak ubah ToP dibatasi grup (config tenant / Task 2).
5. `agreement_upsert` — lampirkan Agreement + tanggal tanda tangan.
6. BAST — **bukan lagi aksi modul ini.** Handler menolak `bast_*` dengan pesan pengguna. UI mengarah ke `contract-bast`. Skrip `279` mencabut action RBAC kontrak dan menautkan tahap `bast` ke modul baru (belum otomatis diterapkan).
7. Stage hooks `po_spk` / `agreement` / **`bast` (relink ke `contract-bast`)** di `_shared/paketStages/`: orkestrasi tahap paket menulis ke tabel domain lewat Knex (dualitas kepemilikan — lihat Hubungan).

### Pola A — Fase 2 (`legal_handoff`)

1. Prasyarat: `kontrak_pola_penutupan = legal_handoff` (dari flag tenant saat insert).
2. `kontrak_handoff_legal` — insert/update `kontrak_legal` status `handoff`; `kontrak_status` → `berjalan`; audit + `eprocNotify` ke grup `legal`.
3. `kontrak_return_legal` — set `kontrak_legal_alasan_kembali`, status `dikembalikan`; notifikasi grup `tim-pengadaan`.
4. Handoff ulang diizinkan setelah status `dikembalikan`.

### Pola C — Fase 2 (`simple_spk`)

1. Kontrak dibuat dengan pola `simple_spk` bila flag tenant `contract_closure_pattern = simple_spk`.
2. Cukup `kontrak_versi_add` (versi dokumen SPK); Agreement **opsional**; BAST closure **bukan** tanggung jawab modul ini setelah pemisahan `contract-bast`.
3. `kontrak_tutup_simple` — set `kontrak_status` → `selesai` bila minimal satu versi ada; `log=1`.

### Kick Off — Fase 2

- `kick_off_upsert` / `kick_off_list` — jadwal (`kick_off_jadwal`) + notulen URL; satu baris umum per `kontrak_id`.
- `kontrak_tte_sign` — catat TTE internal (`tte_dokumen`, provider `internal`) bila flag `tte_enabled`; bukan integrasi PKI eksternal.

### Status / state

| Entitas | Nilai |
|---------|-------|
| `kontrak_pola_penutupan` | `legal_handoff` \| `po_spk_agreement_bast` \| `simple_spk` (flag `contract_closure_pattern`) |
| `kontrak_status` (runtime) / `contract_status` (target) | Runtime: `draft` → `berjalan` → `selesai` \| `dibatalkan`. Target CM: lihat `docs/modules/contract/SPEC.md` (`active`, `completed`, …) |
| `kontrak_versi_tipe` | `draft` \| `revisi` \| `addendum` |
| `kontrak_legal_status` | `draft` → `handoff` → `dikembalikan` \| `selesai` |
| `bast_status` | `draft` → `submitted` → `approved` \| `rejected` — aksi di `contract-bast`; tabel `bast` tetap domain bersama. `bast_jenis` default `closure` untuk baris lama |

**Isolasi kontrak (MVP):** UNIQUE `paket_id` — satu kontrak per paket.

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Insert kontrak, versi, PO/SPK, Agreement, picklist, baca (pola B/C). Submit BAST ada di `contract-bast` |
| `legal` | Handoff / return Legal (pola A) + baca |
| `pemeriksa-bast` | Tidak lagi memutuskan BAST di modul ini — approve/reject ada di `contract-bast` |
| `executive` | Baca opsional (list/get) |

## Requirement yang Dicakup

- FSD-7.1 — pola A handoff Legal [Fase 2 implemented]
- FSD-7.2 — pola B PO/SPK + Agreement + BAST (+ Kick Off) [MVP + Kick Off Fase 2]
- FSD-7.3 — pola C SPK sederhana [Fase 2 implemented]
- FSD-7.4 — repository versioning, daftar kontrak, TTE internal opsional (Fase 3, flag `tte_enabled`)
- Tech Spec §6.1 — tabel closure; mutasi sensitif `log=1`
- Stage Architecture §8 — tabel milik `kontrak`; tahap paket boleh menulis Knex ke tabel yang sama

## Tabel DB

### Ditulis (milik modul ini) — DDL `053`; **nama target pasca rename (planned)**

| Tabel runtime | Target rename | Fungsi | Isolasi |
|---------------|---------------|--------|---------|
| `kontrak` | `contract` | Header kontrak per paket; UNIQUE `paket_id`; pola + status + nilai/periode | `tenant_id` |
| `kontrak_versi` | `contract_version` | Versioning dokumen; UNIQUE `(kontrak_id, kontrak_versi_nomor)` → `(contract_id, …)` | `tenant_id` |
| `kontrak_legal` | `contract_legal` | Jejak handoff/return Legal (Fase 2 DDL) | `tenant_id` |
| `po_spk` | (nama tetap) | PO/SPK + ToP JSONB; FK → `contract_id` | `tenant_id` |
| `agreement` | (nama tetap) | Dokumen Agreement; FK → `contract_id` | `tenant_id` |
| `bast` | (nama tetap; perluasan kolom CM) | Serah terima; **aksi approve/submit pindah ke `contract-bast`** | `tenant_id` |
| `kick_off` | (nama tetap) | Jadwal & notulen Kick Off (Fase 2 DDL) | `tenant_id` |
| `tte_dokumen` | (nama tetap) | Jejak TTE internal (Fase 3, DDL `074`) | `tenant_id` |

### Dibaca (milik modul lain / fw) — **tidak** di-CREATE di 053

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `penetapan` | `penetapan` (DDL **051**) | Gate `kontrak_insert`: status `ditetapkan`; salin vendor/nilai |
| `paket`, `paket_tahap` | `paket` | Konteks paket; Stage hooks closure |
| `vendor` | `vendor` | FK `kontrak.vendor_id` |
| `tenant_config` / flag | `config-engine` | `contract_closure_pattern` |
| `fw_users` | framework | Audit + `bast_pemeriksa_user_id` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `penetapan` | baca `penetapan` `ditetapkan` | Knex di handler kontrak — **bukan** `module('penetapan')` |
| `paket` | baca paket/tahap; Stage `po_spk`/`agreement`/`bast` **juga menulis** tabel closure | Knex + stages di paket (dual tulis — dokumentasikan di SPEC paket) |
| `contract` | sibling hub pelaksanaan | Navigasi `modulesStore`; baca tabel header yang sama setelah rename |
| `contract-bast` | sibling; pemilik aksi BAST | Tahap `bast` di-relink `md_tahap_module` oleh skrip `279` |
| `vendor` | baca vendor; setelah BAST approved → kinerja (plan 05) | FK; skor kinerja **bukan** ditulis di sini |
| `config-engine` | baca flag pola penutupan | Konfigurasi tenant |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

**Dualitas tabel closure:** tabel `po_spk` / `agreement` / `bast` / `kick_off` dimiliki domain `kontrak`, tetapi alur tahap di `_shared/paketStages/` boleh menulis ke tabel yang sama via Knex. Jangan asumsikan hanya modul ini yang menulis.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `kontrak_paket_picklist` | Panitia / baca | Picklist paket dengan penetapan `ditetapkan` siap kontrak |

Konsumen lain membaca tabel `kontrak` / `bast` langsung lewat Knex di handler mereka (bukan wajib action proxy).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul kontrak | `developer`, `tim-pengadaan`, `legal`, `pemeriksa-bast`, `executive` | 0 |
| `kontrak_list` | `kontrak` | `list` | Daftar kontrak | `developer`, `tim-pengadaan`, `legal`, `pemeriksa-bast`, `executive` | 0 |
| `kontrak_get` | `kontrak` | `get` | Detail kontrak + versi/closure | `developer`, `tim-pengadaan`, `legal`, `pemeriksa-bast`, `executive` | 0 |
| `kontrak_insert` | `kontrak` | `insert` | Buat kontrak dari penetapan ditetapkan | `developer`, `tim-pengadaan` | 1 |
| `kontrak_versi_add` | `kontrak` | `versi_add` | Tambah versi dokumen | `developer`, `tim-pengadaan` | 1 |
| `po_spk_upsert` | `po_spk` | `upsert` | Buat/ubah PO/SPK + ToP | `developer`, `tim-pengadaan` | 0 |
| `agreement_upsert` | `agreement` | `upsert` | Buat/ubah Agreement | `developer`, `tim-pengadaan` | 0 |
| `bast_submit` | `bast` | `submit` | Ditolak — arahkan ke `contract-bast`. Action dicabut skrip `279` | — | 0 |
| `bast_approve` | `bast` | `approve` | Ditolak — arahkan ke `contract-bast`. Action dicabut skrip `279` | — | 1 |
| `bast_reject` | `bast` | `reject` | Ditolak — arahkan ke `contract-bast`. Action dicabut skrip `279` | — | 1 |
| `kontrak_paket_picklist` | `kontrak` | `paket_picklist` | Picklist paket siap kontrak | `developer`, `tim-pengadaan` | 0 |
| `kontrak_handoff_legal` | `kontrak` | `handoff_legal` | Handoff ke Legal (pola A) | `developer`, `tim-pengadaan`, `legal` | 1 |
| `kontrak_return_legal` | `kontrak` | `return_legal` | Kembalikan ke pengadaan (pola A) | `developer`, `legal` | 1 |
| `kontrak_tutup_simple` | `kontrak` | `tutup_simple` | Tutup kontrak pola SPK sederhana (pola C) | `developer`, `tim-pengadaan` | 1 |
| `kick_off_upsert` | `kick_off` | `upsert` | Buat/ubah Kick Off | `developer`, `tim-pengadaan` | 0 |
| `kick_off_list` | `kick_off` | `list` | Daftar Kick Off | `developer`, `tim-pengadaan`, `executive` | 0 |
| `kontrak_tte_sign` | `kontrak_tte` | `sign` | Catat TTE internal dokumen kontrak | `developer`, `tim-pengadaan`, `legal` | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Kontrak dibuat / versi ditambah | `fw_log_activity` (`log=1`) | Audit internal |
| BAST approve / reject | Pindah ke `contract-bast` (`eprocNotify` + audit) | Pemeriksa, PIC |
| Handoff / return Legal (Fase 2) | `fw_log_activity` (`log=1`) + `eprocNotify` ke grup `legal` / `tim-pengadaan` | Legal / Tim Pengadaan |
| Tutup kontrak pola C | `fw_log_activity` (`log=1`) | Audit internal |
| Reminder jatuh tempo | Filter UI (MVP) / job opsional | Tim Pengadaan |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi (Task 2)
- `fwUserFacingErrors` — gate penetapan, status ilegal
- `eprocNotify` — notifikasi handoff Legal
- `eprocAudit` — jejak domain bila dipakai
- `EprocDomainCard` — chrome Card UI (pola `master-metode`)

## UI

- Kartu `EprocDomainCard` + `AppTable` daftar kiri / detail kanan; tab versi / PO / Agreement / BAST (pengarah) / Legal / Kick Off. Vue hanya `module('kontrak')`. Tab BAST membuka `contract-bast` lewat `modulesStore.openModule`.

## Bukan Tanggung Jawab Modul Ini

- **Pelaksanaan kontrak** (milestone, progres, termin, tagihan, BAST execution, garansi, evaluasi vendor) — modul **`contract`** / **`contract-*`**
- **BAST** (submit/approve/reject) setelah pemisahan CM — modul **`contract-bast`**
- Menulis `penetapan` / Assign PIC (`penetapan`)
- Orkestrasi open/close tahap paket (Stage Engine di `paket`); hook Stage di folder stages paket (Task 2)
- Integrasi TTE penyedia PKI eksternal (Fase 3 hanya pencatatan internal `tte_dokumen`)
- Penilaian kinerja vendor setelah BAST approved (plan 05 / modul kinerja)
- History multi-kontrak per paket (MVP: UNIQUE `paket_id`)

## Akses penyedia (hanya baca)
`kontrak_saya_list` dan `kontrak_saya_get` hanya untuk aktor penyedia (`vendor` tanpa grup staf) dengan `vendor_id` dari `vendor_user`; filter `kontrak.vendor_id` ditegakkan di handler (`saya.ts`). Detail tidak memuat `paket_hps`, `kontrak_legal`, kolom `created_by/updated_by/approved_by`, maupun pemeriksa BAST.
