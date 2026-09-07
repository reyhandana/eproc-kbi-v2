# Changelog: eproc-kontrak

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 14 Task 2

### Added

- Handler `apps/mod/eproc-kontrak/eproc-kontrak.ts` — pola B end-to-end: `kontrak_insert` (gate penetapan `ditetapkan`, salin vendor + nilai, pola dari `contract_closure_pattern`), list/get + filter jatuh tempo, `kontrak_versi_add`, `po_spk_upsert` (ToP JSONB + gate grup), `agreement_upsert`, `bast_submit` (+ optional `startApproval`), `bast_approve` / `bast_reject` (`eprocNotify`), picklist paket siap kontrak; stub Fase 2 handoff/return/kick_off.
- UI `eproc-kontrak.vue` + `eproc-kontrak.css` — list, buat kontrak, detail tab versi/PO/Agreement/BAST; hanya `module('eproc-kontrak')`.
- `helpers.ts` + `helpers.test.ts` — pesan domain, gate BAST/ToP, `isJatuhTempo`, severity UI.
- Stage hooks di `eproc-paket/stages/` — `po_spk`, `agreement`, `bast` (validateCanClose cek baris terkait) + bootstrap.

### Changed

- `SPEC.md` — status Implemented MVP pola B (Task 2).

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 14 Task 1

### Added

- `SPEC.md` — tiga pola penutupan; MVP pola B `po_spk_agreement_bast` (PO/SPK → Agreement → BAST); pola A/C + Kick Off + TTE Fase 2; gate `kontrak_insert` dari `penetapan` `ditetapkan`; dualitas tulis tabel closure dengan Stage `eproc-paket`; batas vs kinerja vendor (plan 05).
- Skrip `docs/database/script/053_create_kontrak_tables.sql` — DDL `kontrak`, `kontrak_versi`, `kontrak_legal`, `po_spk`, `agreement`, `bast`, `kick_off` (FK ke `paket` / `vendor` / `fw_users`; UNIQUE `paket_id` / ToP JSONB).
- Skrip `docs/database/script/054_insert_eproc-kontrak_module.sql` — registrasi modul + action MVP + stub Fase 2 + RBAC `developer` / `tim-pengadaan` / `legal` / `pemeriksa-bast` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
