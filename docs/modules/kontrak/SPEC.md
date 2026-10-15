# SPEC: kontrak

| Field | Nilai |
|-------|-------|
| Status | Implemented MVP pola B + Fase 2 pola A/C & Kick Off + Fase 3 TTE internal (Plan 14) |
| Plan | `docs/plans/14-kontrak.md` |
| Requirement | FSD-7.1–7.4; PRD §5.7 (kontrak); Tech Spec §4 / §6.1 (`kontrak*`, `po_spk`, `agreement`, `bast`, `kick_off`) / §7; Stage Architecture §6.2 / §8 (dual tulis tahap paket) |

## Tujuan Modul

Modul ini menyediakan **objek kontrak tunggal** per paket yang menang: repository versioning, tiga pola penutupan lewat flag tenant `contract_closure_pattern`, serta alur closure (PO/SPK → Agreement → BAST, handoff Legal, atau SPK sederhana). MVP mengimplementasikan **pola B** `po_spk_agreement_bast` end-to-end; **Fase 2** mengimplementasikan pola A `legal_handoff`, pola C `simple_spk` (+ `kontrak_tutup_simple`), dan Kick Off. **Fase 3** mencatat TTE internal di `tte_dokumen` (bukan PKI eksternal).

## Flow

### Pola B — MVP (`po_spk_agreement_bast`)

1. Prasyarat: `penetapan` untuk paket berstatus `ditetapkan` (dibaca Knex; bukan `module('penetapan')`).
2. `kontrak_insert` — buat baris `kontrak` (UNIQUE `paket_id`): salin `vendor_id` pemenang + nilai dari penetapan/paket; set `kontrak_pola_penutupan` dari flag tenant (default MVP `po_spk_agreement_bast`); status awal `draft`; `log=1`.
3. `kontrak_versi_add` — unggah/daftar versi dokumen (`draft` / `revisi` / `addendum`); UNIQUE `(kontrak_id, kontrak_versi_nomor)`; `log=1`.
4. `po_spk_upsert` — isi PO/SPK: nominal, ruang lingkup, **ToP** di `po_spk_termin` (JSONB); hak ubah ToP dibatasi grup (config tenant / Task 2).
5. `agreement_upsert` — lampirkan Agreement + tanggal tanda tangan.
6. `bast_submit` — ajukan BAST (`bast_status` → `submitted`); dokumen URL + pemeriksa.
7. `bast_approve` / `bast_reject` — grup `pemeriksa-bast`; `approved` \| `rejected`; `log=1`. Setelah **approved**, kinerja vendor (plan 05) menjadi next/batas — bukan tanggung jawab modul ini menulis skor.
8. Stage hooks `po_spk` / `agreement` / `bast` di `_shared/paketStages/` (Task 2): orkestrasi tahap paket menulis ke tabel domain yang sama lewat Knex (dualitas kepemilikan — lihat Hubungan).

### Pola A — Fase 2 (`legal_handoff`)

1. Prasyarat: `kontrak_pola_penutupan = legal_handoff` (dari flag tenant saat insert).
2. `kontrak_handoff_legal` — insert/update `kontrak_legal` status `handoff`; `kontrak_status` → `berjalan`; audit + `eprocNotify` ke grup `legal`.
3. `kontrak_return_legal` — set `kontrak_legal_alasan_kembali`, status `dikembalikan`; notifikasi grup `tim-pengadaan`.
4. Handoff ulang diizinkan setelah status `dikembalikan`.

### Pola C — Fase 2 (`simple_spk`)

1. Kontrak dibuat dengan pola `simple_spk` bila flag tenant `contract_closure_pattern = simple_spk`.
2. Cukup `kontrak_versi_add` (versi dokumen SPK); Agreement/BAST **opsional** (tidak wajib untuk penutupan).
3. `kontrak_tutup_simple` — set `kontrak_status` → `selesai` bila minimal satu versi ada; `log=1`.

### Kick Off — Fase 2

- `kick_off_upsert` / `kick_off_list` — jadwal (`kick_off_jadwal`) + notulen URL; satu baris umum per `kontrak_id`.
- `kontrak_tte_sign` — catat TTE internal (`tte_dokumen`, provider `internal`) bila flag `tte_enabled`; bukan integrasi PKI eksternal.

### Status / state

| Entitas | Nilai |
|---------|-------|
| `kontrak_pola_penutupan` | `legal_handoff` \| `po_spk_agreement_bast` \| `simple_spk` (flag `contract_closure_pattern`) |
| `kontrak_status` | `draft` → `berjalan` → `selesai` \| `dibatalkan` |
| `kontrak_versi_tipe` | `draft` \| `revisi` \| `addendum` |
| `kontrak_legal_status` | `draft` → `handoff` → `dikembalikan` \| `selesai` |
| `bast_status` | `draft` → `submitted` → `approved` \| `rejected` |

**Isolasi kontrak (MVP):** UNIQUE `paket_id` — satu kontrak per paket.

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Insert kontrak, versi, PO/SPK, Agreement, submit BAST, picklist, baca (pola B/C) |
| `legal` | Handoff / return Legal (pola A) + baca |
| `pemeriksa-bast` | Approve/reject BAST + baca |
| `executive` | Baca opsional (list/get) |

## Requirement yang Dicakup

- FSD-7.1 — pola A handoff Legal [Fase 2 implemented]
- FSD-7.2 — pola B PO/SPK + Agreement + BAST (+ Kick Off) [MVP + Kick Off Fase 2]
- FSD-7.3 — pola C SPK sederhana [Fase 2 implemented]
- FSD-7.4 — repository versioning, daftar kontrak, TTE internal opsional (Fase 3, flag `tte_enabled`)
- Tech Spec §6.1 — tabel closure; mutasi sensitif `log=1`
- Stage Architecture §8 — tabel milik `kontrak`; tahap paket boleh menulis Knex ke tabel yang sama

## Tabel DB

### Ditulis (milik modul ini) — DDL `053`

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `kontrak` | Objek kontrak per paket; UNIQUE `paket_id`; pola + status + nilai/periode | `tenant_id` |
| `kontrak_versi` | Versioning dokumen; UNIQUE `(kontrak_id, kontrak_versi_nomor)` | `tenant_id` |
| `kontrak_legal` | Jejak handoff/return Legal (Fase 2 DDL) | `tenant_id` |
| `po_spk` | PO/SPK + ToP JSONB; UNIQUE `kontrak_id` | `tenant_id` |
| `agreement` | Dokumen Agreement; UNIQUE `kontrak_id` | `tenant_id` |
| `bast` | Serah terima + status approval; FK pemeriksa → `fw_users` | `tenant_id` |
| `kick_off` | Jadwal & notulen Kick Off (Fase 2 DDL) | `tenant_id` |
| `tte_dokumen` | Jejak TTE internal (Fase 3, DDL `074`) | `tenant_id` |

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
| `bast_submit` | `bast` | `submit` | Ajukan BAST | `developer`, `tim-pengadaan` | 0 |
| `bast_approve` | `bast` | `approve` | Setujui BAST | `developer`, `pemeriksa-bast` | 1 |
| `bast_reject` | `bast` | `reject` | Tolak BAST | `developer`, `pemeriksa-bast` | 1 |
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
| BAST approve / reject | `fw_log_activity` (`log=1`) + `eprocNotify` / `fw-notifikasi` (Task 2) | Pemeriksa, PIC, Tim Pengadaan |
| Handoff / return Legal (Fase 2) | `fw_log_activity` (`log=1`) + `eprocNotify` ke grup `legal` / `tim-pengadaan` | Legal / Tim Pengadaan |
| Tutup kontrak pola C | `fw_log_activity` (`log=1`) | Audit internal |
| Reminder jatuh tempo | Filter UI (MVP) / job opsional | Tim Pengadaan |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi (Task 2)
- `fwUserFacingErrors` — gate penetapan, status ilegal
- `eprocNotify` — notifikasi BAST / handoff (Task 2)
- `eprocAudit` — jejak domain bila dipakai
- `eprocApproval` — opsional bila approval matrix dipakai untuk BAST di kemudian hari
- `EprocDomainCard` — chrome Card UI (pola `master-metode`)

## UI

- Kartu `EprocDomainCard` + `AppTable` daftar kiri / detail kanan (2 kolom di dalam kartu); tab versi / PO / Agreement / BAST / Legal / Kick Off. Vue hanya `module('kontrak')`.

## Bukan Tanggung Jawab Modul Ini

- Menulis `penetapan` / Assign PIC (`penetapan`)
- Orkestrasi open/close tahap paket (Stage Engine di `paket`); hook Stage di folder stages paket (Task 2)
- Integrasi TTE penyedia PKI eksternal (Fase 3 hanya pencatatan internal `tte_dokumen`)
- Penilaian kinerja vendor setelah BAST approved (plan 05 / modul kinerja)
- History multi-kontrak per paket (MVP: UNIQUE `paket_id`)

## Akses penyedia (hanya baca)
`kontrak_saya_list` dan `kontrak_saya_get` hanya untuk aktor penyedia (`vendor` tanpa grup staf) dengan `vendor_id` dari `vendor_user`; filter `kontrak.vendor_id` ditegakkan di handler (`saya.ts`). Detail tidak memuat `paket_hps`, `kontrak_legal`, kolom `created_by/updated_by/approved_by`, maupun pemeriksa BAST.
