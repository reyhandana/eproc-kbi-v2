# Changelog: evaluasi

## 2026-10-06 (3)

### Changed
- Tabel `sanggah` kini punya data keputusan (`sanggah_diputuskan_oleh/pada`) dan tabel `sanggah_dokumen`, diisi dari `paket-detail`; aksi `sanggah_*` di modul ini tetap berlaku.

## 2026-10-06 (2)

### Changed
- Tabel `negosiasi` kini punya kolom detail (pajak, jangka waktu, garansi, lingkup, korespondensi, status penyedia) dan tabel `negosiasi_rincian`, diisi dari `paket-detail`; aksi `negosiasi_*` di modul ini tetap berlaku.

## 2026-10-06

### Changed
- Penilaian teknis dinamis di `paket-detail` menulis peringkat final ke `evaluasi_hasil` (detail `sumber = penilaian_teknis`); aksi Hitung di modul ini menimpa snapshot tersebut.


## 2026-09-08

### Changed

- UI: chrome `EprocDomainCard` + `AppTable` (pola `master-metode`); tab skor / hasil / negosiasi / MPV / FPPMKL / sanggah tetap.

## 2026-09-07 — Reverse Auction adapter

### Added
- Formula `reverse_auction_lowest` (`formulas/reverseAuctionAdapter.ts`) — ranking dari bid terendah `lelang_bid`.

### Changed
- `registry.ts` — daftar adapter lelang.

## 2026-09-07 — Fase 2 formulas (HEA / MPV / FPPMKL)

### Added

- Formula `hea_tkdn` (`formulas/heaTkdn.ts`) — KP dari TKDN × preferensi maks; HEA = (1−KP)×harga; sumber harga+TKDN dari `bidding_submission` unsealed.
- Adapter registry `mpv` / `fppmkl` (`mpvAdapter.ts`, `fppmklAdapter.ts`) — map `skor_total` ke `FormulaResult`.
- Handler `mpv_list` / `mpv_upsert`, `fppmkl_list` / `fppmkl_upsert` (tenant-scoped, validasi paket, status DDL).
- Unit test HEA di `helpers.test.ts`; tab MPV/FPPMKL di `evaluasi.vue`.

### Changed

- `registry.ts` — bootstrap `hea_tkdn`, `mpv`, `fppmkl`.
- `SPEC.md` — dokumentasi formula Fase 2; action MPV/FPPMKL bukan stub.

## 2026-09-07 — Fase 2 sanggah

### Added

- Handler `sanggah_list` / `sanggah_upsert` di `evaluasi.ts` — filter tenant + paket; own-data vendor; audit log.
- Helper validasi sanggah + own-data vendor di `helpers.ts` (`requireSanggahStatus`, `resolveSanggahVendorScope`, dll.).
- Tab **Sanggah** di `evaluasi.vue` — DataTable + `AppModalDialog` form (alasan, status, tindak lanjut).
- Stage `_shared/paketStages/sanggah` — tahap `masa_sanggah` soft-close (catatan sanggah aktif).

### Changed

- `SPEC.md` — dokumentasi flow sanggah Fase 2.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 12 Task 2

### Added

- Handler `apps/mod/evaluasi/evaluasi.ts` — semua action 050; `computeAndSnapshotResults` overwrite `evaluasi_hasil`; tolak skor manual `harga_otomatis`; stub Fase 2 `mpv_*` / `fppmkl_*` / `sanggah_*`; negosiasi + BA (`startApproval` bila `require_ba_approval`).
- Formula plugins: `formulas/hargaOtomatis.ts`, `lowestPrice.ts`, `weightedScoring.ts`, `registry.ts` + unit test di `helpers.test.ts`.
- UI `evaluasi.vue` + CSS — matriks skor, hitung hasil, ranking, negosiasi/BA; hanya `module('evaluasi')`.
- Stage `_shared/paketStages/evaluasi` — `evaluasi_teknis` soft-close (tidak blokir keras tanpa hasil).

### Changed

- `SPEC.md` — status Implemented Task 2; dokumentasi soft-close tahap evaluasi.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 12 Task 1

### Added

- `SPEC.md` — flow evaluasi (skor manual, hitung snapshot, rumus `harga_otomatis` / `lowest_price` / `weighted_scoring`), negosiasi MVP + BA, stub MPV/FPPMKL/sanggah Fase 2; batas vs master 030, `paket` (`paket_ubah_evaluasi_metode`), bidding, penetapan.
- Skrip `docs/database/script/049_create_evaluasi_tables.sql` — DDL `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `mpv`, `fppmkl`, `sanggah` (FK ke `evaluasi_metode_komponen` / `paket` / `vendor` yang sudah ada — **tidak** recreate master 030).
- Skrip `docs/database/script/050_insert_evaluasi_module.sql` — registrasi modul + action MVP + stub Fase 2 + RBAC `developer` / `tim-pengadaan` / `tim-pemeriksa` / `approver` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
