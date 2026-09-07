# SPEC: eproc-kontrak

| Field | Nilai |
|-------|-------|
| Status | Implemented MVP pola B (Plan 14 Task 2 — handler + UI + stages) |
| Plan | `docs/plans/14-eproc-kontrak.md` |
| Requirement | FSD-7.1–7.4; PRD §5.7 (kontrak); Tech Spec §4 / §6.1 (`kontrak*`, `po_spk`, `agreement`, `bast`, `kick_off`) / §7; Stage Architecture §6.2 / §8 (dual tulis tahap paket) |

## Tujuan Modul

Modul ini menyediakan **objek kontrak tunggal** per paket yang menang: repository versioning, tiga pola penutupan lewat flag tenant `contract_closure_pattern`, serta alur closure (PO/SPK → Agreement → BAST, handoff Legal, atau SPK sederhana). MVP mengimplementasikan **pola B** `po_spk_agreement_bast` end-to-end; pola A `legal_handoff` dan pola C `simple_spk` plus Kick Off & TTE = **Fase 2** (DDL + stub action). BAST dengan approval grup `pemeriksa-bast` adalah kapabilitas Inti.

## Flow

### Pola B — MVP (`po_spk_agreement_bast`)

1. Prasyarat: `penetapan` untuk paket berstatus `ditetapkan` (dibaca Knex; bukan `module('eproc-penetapan')`).
2. `kontrak_insert` — buat baris `kontrak` (UNIQUE `paket_id`): salin `vendor_id` pemenang + nilai dari penetapan/paket; set `kontrak_pola_penutupan` dari flag tenant (default MVP `po_spk_agreement_bast`); status awal `draft`; `log=1`.
3. `kontrak_versi_add` — unggah/daftar versi dokumen (`draft` / `revisi` / `addendum`); UNIQUE `(kontrak_id, kontrak_versi_nomor)`; `log=1`.
4. `po_spk_upsert` — isi PO/SPK: nominal, ruang lingkup, **ToP** di `po_spk_termin` (JSONB); hak ubah ToP dibatasi grup (config tenant / Task 2).
5. `agreement_upsert` — lampirkan Agreement + tanggal tanda tangan.
6. `bast_submit` — ajukan BAST (`bast_status` → `submitted`); dokumen URL + pemeriksa.
7. `bast_approve` / `bast_reject` — grup `pemeriksa-bast`; `approved` \| `rejected`; `log=1`. Setelah **approved**, kinerja vendor (plan 05) menjadi next/batas — bukan tanggung jawab modul ini menulis skor.
8. Stage hooks `po_spk` / `agreement` / `bast` di `eproc-paket/stages/` (Task 2): orkestrasi tahap paket menulis ke tabel domain yang sama lewat Knex (dualitas kepemilikan — lihat Hubungan).

### Pola A — Fase 2 stub (`legal_handoff`)

1. Setelah kontrak/SPK awal: `kontrak_handoff_legal` → catat di `kontrak_legal`.
2. Legal dapat `kontrak_return_legal` (alasan kembali) ke Tim Pengadaan.
3. Runtime Task 2: stub `FASE2_STUB` sampai diimplementasi.

### Pola C — Fase 2 stub (`simple_spk`)

- Upload SPK sederhana pada ruang kerja paket tanpa Agreement/BAST terpisah; DDL mendukung `kontrak_pola_penutupan = simple_spk`; action khusus ditunda.

### Kick Off & TTE — Fase 2

- `kick_off_upsert` / `kick_off_list` — jadwal + notulen; TTE dokumen = stub.

### Status / state

| Entitas | Nilai |
|---------|-------|
| `kontrak_pola_penutupan` | `legal_handoff` \| `po_spk_agreement_bast` \| `simple_spk` (flag `contract_closure_pattern`) |
| `kontrak_status` | `draft` → `berjalan` → `selesai` \| `dibatalkan` |
| `kontrak_versi_tipe` | `draft` \| `revisi` \| `addendum` |
| `bast_status` | `draft` → `submitted` → `approved` \| `rejected` |

**Isolasi kontrak (MVP):** UNIQUE `paket_id` — satu kontrak per paket.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Insert kontrak, versi, PO/SPK, Agreement, submit BAST, picklist, baca (pola B/C) |
| `legal` | Handoff / return Legal (pola A stub) + baca |
| `pemeriksa-bast` | Approve/reject BAST + baca |
| `executive` | Baca opsional (list/get) |

## Requirement yang Dicakup

- FSD-7.1 — pola A handoff Legal [Pluggable / Fase 2]
- FSD-7.2 — pola B PO/SPK + Agreement + BAST (+ Kick Off Fase 2) [MVP inti alur B]
- FSD-7.3 — pola C SPK sederhana [Pluggable / Fase 2]
- FSD-7.4 — repository versioning, daftar kontrak, TTE opsional (TTE Fase 2)
- Tech Spec §6.1 — tabel closure; mutasi sensitif `log=1`
- Stage Architecture §8 — tabel milik `eproc-kontrak`; tahap paket boleh menulis Knex ke tabel yang sama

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

### Dibaca (milik modul lain / fw) — **tidak** di-CREATE di 053

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `penetapan` | `eproc-penetapan` (DDL **051**) | Gate `kontrak_insert`: status `ditetapkan`; salin vendor/nilai |
| `paket`, `paket_tahap` | `eproc-paket` | Konteks paket; Stage hooks closure |
| `vendor` | `eproc-vendor` | FK `kontrak.vendor_id` |
| `tenant_config` / flag | `eproc-config-engine` | `contract_closure_pattern` |
| `fw_users` | framework | Audit + `bast_pemeriksa_user_id` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `eproc-penetapan` | baca `penetapan` `ditetapkan` | Knex di handler kontrak — **bukan** `module('eproc-penetapan')` |
| `eproc-paket` | baca paket/tahap; Stage `po_spk`/`agreement`/`bast` **juga menulis** tabel closure | Knex + stages di paket (dual tulis — dokumentasikan di SPEC paket) |
| `eproc-vendor` | baca vendor; setelah BAST approved → kinerja (plan 05) | FK; skor kinerja **bukan** ditulis di sini |
| `eproc-config-engine` | baca flag pola penutupan | Konfigurasi tenant |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue.

**Dualitas tabel closure:** tabel `po_spk` / `agreement` / `bast` / `kick_off` dimiliki domain `eproc-kontrak`, tetapi alur tahap di `eproc-paket/stages/` boleh menulis ke tabel yang sama via Knex. Jangan asumsikan hanya modul ini yang menulis.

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
| `kontrak_handoff_legal` | `kontrak` | `handoff_legal` | Handoff ke Legal (Fase 2 stub) | `developer`, `tim-pengadaan`, `legal` | 1 |
| `kontrak_return_legal` | `kontrak` | `return_legal` | Kembalikan ke pengadaan (Fase 2 stub) | `developer`, `legal` | 1 |
| `kick_off_upsert` | `kick_off` | `upsert` | Buat/ubah Kick Off (Fase 2 stub) | `developer`, `tim-pengadaan` | 0 |
| `kick_off_list` | `kick_off` | `list` | Daftar Kick Off (Fase 2 stub) | `developer`, `tim-pengadaan`, `executive` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Kontrak dibuat / versi ditambah | `fw_log_activity` (`log=1`) | Audit internal |
| BAST approve / reject | `fw_log_activity` (`log=1`) + `eprocNotify` / `fw-notifikasi` (Task 2) | Pemeriksa, PIC, Tim Pengadaan |
| Handoff / return Legal (Fase 2) | `fw_log_activity` (`log=1`) + notifikasi | Legal / Tim Pengadaan |
| Reminder jatuh tempo | Filter UI (MVP) / job opsional | Tim Pengadaan |

## Dependensi Helper `_shared`

- `fwModuleHelpers` (`listResponse`) — list paginasi (Task 2)
- `fwUserFacingErrors` — gate penetapan, status ilegal
- `eprocNotify` — notifikasi BAST / handoff (Task 2)
- `eprocAudit` — jejak domain bila dipakai
- `eprocApproval` — opsional bila approval matrix dipakai untuk BAST di kemudian hari

## Bukan Tanggung Jawab Modul Ini

- Menulis `penetapan` / Assign PIC (`eproc-penetapan`)
- Orkestrasi open/close tahap paket (Stage Engine di `eproc-paket`); hook Stage di folder stages paket (Task 2)
- Implementasi penuh pola A/C, Kick Off runtime, TTE (Fase 2)
- Penilaian kinerja vendor setelah BAST approved (plan 05 / modul kinerja)
- History multi-kontrak per paket (MVP: UNIQUE `paket_id`)
- (Handler/Vue MVP pola B selesai di Task 2; pola A/C + Kick Off + TTE tetap Fase 2)
