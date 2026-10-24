# Changelog: kontrak

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — modul retired

### Removed

- Folder `apps/mod/kontrak/` dihapus. Penutupan hidup di `contract-closure` (`eprocContractClosureService` / `eprocContractClosureHelpers`). Tes helper pindah ke `apps/mod/_shared/eprocContractClosureHelpers.test.ts`.
- Skrip `292_retire_kontrak_module.sql` menyiapkan cabut `fw_*` modul `kontrak` dan memindahkan tautan tahap `po_spk` / `agreement` / `kontrak` / `kick_off` ke `contract-closure`. **Belum dieksekusi.** Tahap `bast` tidak diubah.

## 2026-10-24 — BAST pindah ke contract-bast

### Changed

- Handler menolak `bast_submit` / `bast_approve` / `bast_reject` dengan pesan ke modul Berita Acara Serah Terima. Logika domain pindah ke `eprocBastService`.
- Tab BAST di UI tidak lagi mengajukan atau memutuskan; tombol membuka modul `contract-bast`.
- SPEC: aksi BAST bukan tanggung jawab modul ini. Pencabutan RBAC dan relink tahap ada di skrip `279` (belum dieksekusi di tugas ini).

## 2026-10-24 — CM Fase 0 fondasi (Task 0.1, docs only)

### Changed

- `SPEC.md` — batas modul = penutupan pengadaan (PO/SPK, Agreement, Kick Off, TTE, Legal); BAST aksi/tahap **planned pindah** ke `contract-bast`; rename tabel `kontrak*` → `contract*` dicatat sebagai migrasi planned (runtime masih `kontrak*`); hub pelaksanaan → modul `contract`; link plan Contract Management.

### Added

- (tidak ada perubahan kode)

## 2026-10-15 — akses penyedia (hanya baca)

### Added
- Action `kontrak_saya_list` / `kontrak_saya_get` (grup `vendor`): penyedia melihat kontrak/SPK miliknya — dokumen versi, PO/SPK + termin, agreement, kick off, BAST — tanpa HPS, data Legal, dan identitas internal. Kontrak penyedia lain dijawab "tidak ditemukan". Tampilan `components/KontrakSayaView.vue` dipakai otomatis bila akun hanya punya aksi `kontrak_saya_*`. Skrip `182_kontrak_akses_penyedia.sql` (vendor tidak diberi `data_list`/`kontrak_list`/`kontrak_get` karena jalur staf membaca semua kontrak).

## 2026-10-14

### Changed
- Tahap `po_spk`, `kontrak`, `agreement`, `bast`, dan `kick_off` ditautkan ke modul ini lewat `md_tahap_module` (skrip `178_link_tahap_penetapan_kontrak.sql`); tombol "Buka" di panel tahap detail paket kini bersumber dari data master. Tidak ada perubahan kode modul, aksi, atau hak.

## 2026-10-06

### Changed
- `kontrak_versi` kini punya kolom nama dan keterangan dokumen; kontrak, PO/SPK, termin, dan dokumen SPK juga dapat dikelola dari panel tahap PO/SPK di `paket-detail` (aksi `kontrak_*`/`po_spk_*` di modul ini tetap berlaku).


## 2026-09-08

### Changed

- UI: chrome `EprocDomainCard` + `AppTable` (pola `master-metode`); master–detail 2 kolom (daftar kiri / detail kanan) tetap di dalam kartu.

## 2026-09-07

### Added
- TTE internal (Fase 3): action `kontrak_tte_sign`, tabel `tte_dokumen`, flag `tte_enabled`, tombol di tab Kick Off.

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

- (Handler/Vue MVP pola B + Fase 2 pola A/C/Kick Off + TTE internal Fase 3)

## 2026-09-07 — Plan 14 Fase 2

### Added

- Handler Fase 2: `kontrak_handoff_legal`, `kontrak_return_legal`, `kick_off_list`, `kick_off_upsert`, `kontrak_tutup_simple` (pola C).
- Helper gates: `canHandoffLegal`, `canReturnLegal`, `canTutupSimpleSpk`, `kontrakPolaLabel`, `parseOptionalDateTime`.
- UI: tab Legal (pola A), Kick Off, badge pola, tombol handoff/return/tutup SPK; catatan Agreement/BAST opsional pola C.
- Skrip `docs/database/script/058_kontrak_fase2_tutup_simple_rbac.sql` — action + RBAC `kontrak_tutup_simple`.

### Changed

- `kontrak_get` menyertakan `kontrak_legal` dan `kick_off`.
- `SPEC.md` — status Fase 2 implemented.

## 2026-09-07 — Plan 14 Task 2

### Added

- Handler `apps/mod/kontrak/kontrak.ts` — pola B end-to-end: `kontrak_insert` (gate penetapan `ditetapkan`, salin vendor + nilai, pola dari `contract_closure_pattern`), list/get + filter jatuh tempo, `kontrak_versi_add`, `po_spk_upsert` (ToP JSONB + gate grup), `agreement_upsert`, `bast_submit` (+ optional `startApproval`), `bast_approve` / `bast_reject` (`eprocNotify`), picklist paket siap kontrak; stub Fase 2 handoff/return/kick_off.
- UI `kontrak.vue` + `kontrak.css` — list, buat kontrak, detail tab versi/PO/Agreement/BAST; hanya `module('kontrak')`.
- `helpers.ts` + `helpers.test.ts` — pesan domain, gate BAST/ToP, `isJatuhTempo`, severity UI.
- Stage hooks di `_shared/paketStages/` — `po_spk`, `agreement`, `bast` (validateCanClose cek baris terkait) + bootstrap.

### Changed

- `SPEC.md` — status Implemented MVP pola B (Task 2).

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 14 Task 1

### Added

- `SPEC.md` — tiga pola penutupan; MVP pola B `po_spk_agreement_bast` (PO/SPK → Agreement → BAST); pola A/C + Kick Off + TTE Fase 2; gate `kontrak_insert` dari `penetapan` `ditetapkan`; dualitas tulis tabel closure dengan Stage `paket`; batas vs kinerja vendor (plan 05).
- Skrip `docs/database/script/053_create_kontrak_tables.sql` — DDL `kontrak`, `kontrak_versi`, `kontrak_legal`, `po_spk`, `agreement`, `bast`, `kick_off` (FK ke `paket` / `vendor` / `fw_users`; UNIQUE `paket_id` / ToP JSONB).
- Skrip `docs/database/script/054_insert_kontrak_module.sql` — registrasi modul + action MVP + stub Fase 2 + RBAC `developer` / `tim-pengadaan` / `legal` / `pemeriksa-bast` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
