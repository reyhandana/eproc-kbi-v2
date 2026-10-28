# Changelog: paket

## 2026-10-29 — tab metode daftar paket

### Fixed
- `paket_list` / `summary.metode_options`: filter `md_metode` memakai `instansi_id` actor (bukan `config_tenant_id`) agar strip tab metode terisi di modul `paket`.

## 2026-10-28 — drop `tenant_id` (isolasi instansi)

### Changed
- Header `paket` memakai `instansi_id` + stempel jabatan actor (pola request 386 / plan 437). Daftar/get staf se-instansi.
- Anak `paket_*` tidak lagi menyimpan `tenant_id`; isolasi lewat `paket_id`.
- Skrip `docs/database/script/443_paket_drop_tenant_add_instansi.sql` (eksekusi setelah konfirmasi).

## 2026-10-28 — picklist RUP longgar

### Changed
- Picklist / validasi `plan_item` menerima status **`draft` atau `disetujui`** (approval RUP tidak wajib).

## 2026-10-23 — tautan modul Bidding

### Changed
- Fallback tautan tahap `penawaran_harga` dan `e_bidding` → satu modul **`stage-bidding`**. Modul mesin ronde e-Bidding lama dihapus.

## 2026-10-23 — nama tahap Bidding

### Changed
- Label tahap `penawaran_harga` (Pemasukan SPH) diganti **Bidding**; fallback tautan modul dan ronde standar memakai nama yang sama.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar paket diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-23 — tombol play ke kertas kerja

### Added
- Ikon **play** di kolom Aksi daftar paket → membuka `procurement-process` untuk paket (tidak untuk draft; hanya bila user punya akses modul kertas kerja).

## 2026-10-22 — kolom Progress (donut) di daftar

### Added
- Kolom **Progress** di daftar Semua Pengadaan: donut persen tahap selesai/dilewati dari total tahap (`ProgressDonut.vue`, SVG tanpa dependensi; tooltip "n dari m tahap selesai"; "—" bila paket belum punya tahapan).
- Daftar paket (`paketList`) mengembalikan `tahap_total` dan `tahap_selesai`.

## 2026-10-22 — detail dibuka di procurement-paket-view

### Changed
- Klik **Lihat detail** / judul paket di daftar membuka tab baru `procurement-paket-view` (`paket_id` = `proc_req_id`), bukan layar detail di modul ini. Berlaku juga untuk "Simpan & Lanjutkan" dan paket tender ulang baru.
- `paket-tender` / `paket-tender-terbatas` / `paket-penunjukan`: detail langsung ke `procurement-paket-view`; tender ulang membuka `paket` dengan `view: 'retender'` (dialog alasan).
- Payload `view: 'detail'` ke modul `paket` meneruskan ke `procurement-paket-view`.

### Removed
- `PaketDetailView.vue` dan `PaketWorkspace.vue` (layar detail + ruang kerja tahap di dalam detail). Layar **Detail proses** (`ProsesView`) tetap ada.

## 2026-10-22 — query setelah drop proc_req*

### Fixed
- Daftar/detail paket tidak lagi query `paket_proc_req` / `proc_req*` (sudah di-drop); sumber PR lewat `paket_item_source` → `request_lingkup*`.
- Retender menyalin anak lewat `paket_item` + `paket_item_source` (bukan junction usang).
- Label detail: **Sumber Purchase Request**.

## 2026-10-22 — edit data hanya di procurement-request

### Changed
- Tombol **Bentuk Paket** / **Ubah** di katalog `paket*` dihapus/diblokir; pembentukan & ubah data lewat **Paket Pengadaan** (`procurement-request` → `procurement-paket-edit`).
- `usePaketEdit` dan `paket_update` mengalihkan/menolak dengan pesan yang sama.

## 2026-10-22 — katalog hanya published+ + status_nomor

### Changed
- Daftar modul `paket` / `paket-tender` / dll. hanya status **`status_nomor` ≥ 6** (`published` … `tender_ulang`); draft–disetujui tetap di `procurement-request`.
- Konstanta `PAKET_STATUS_NOMOR` / `STATUS_NOMOR` (draft=1 … published=6 …).

## 2026-10-22 — merge ProcReq + status publish dari disetujui

### Changed
- Status `paket_status` digabung dengan fase approval (`pending`, `disetujui`, …); **publish** dari `disetujui` (draft legacy masih diterima).
- Pembentukan dari ProcReq terpisah dinonaktifkan — pakai `procurement-paket-edit` + `paket_item_source`.
- Migrasi data: skrip `221` (wipe paket* lalu isi dari proc_req*); drop `proc_req*` di `223` (konfirmasi terpisah).

## 2026-10-21 — buka dari modul metode

### Changed
- Menerima `payload.paket_id` (+ `view`) dari modul `paket-tender` / `paket-tender-terbatas` / `paket-penunjukan` untuk membuka detail/proses.

## 2026-10-21 — nama menu Semua Pengadaan

### Changed
- Label menu `fw_modules.name` → **Semua Pengadaan** (skrip `211`); `module_id` tetap `paket`.

## 2026-10-14 (2)

### Changed
- Tautan tombol "Buka modul" di panel tahap kini dibaca dari `md_tahap_module` (+ nama modul aktif dari `fw_modules`), dengan peta bawaan di kode sebagai cadangan; `kick_off` ditambahkan ke peta bawaan (`proses-service.ts`: `loadModuleLinks`, `buildModuleLinks`, dengan tes). Admin dapat mengganti modul tujuan tahap dari Master Tahap tanpa mengubah kode.

## 2026-10-14

### Added
- Tahap Evaluasi, Klarifikasi/Negosiasi, dan Reverse Auction punya modul sendiri (`evaluasi-teknis`, `negosiasi`, `reverse-auction`); logika penilaian/negosiasi dipindah ke `_shared` (`stages/evaluasi`, `stages/klarifikasi_negosiasi` kini re-export) dan tautan panel tahap diarahkan ke modul baru. Buka/tutup tahap tetap di modul ini.
- StageModule `prakualifikasi` dan `pascakualifikasi` (`stages/kualifikasi`): lifecycle ringan; tutup tahap mensyaratkan semua penyedia dinilai sudah diputuskan (`cekBisaTutup` dari `_shared/eprocKualifikasiService.ts`). Modul sendiri `prakualifikasi` dan `pascakualifikasi`; tautan di panel tahap.

### Changed
- Logika tahap Pemasukan SPH (panitia) dipindah ke `_shared/eprocPenawaranService.ts` + `eprocPenawaranHelpers.ts` (`stages/penawaran_harga/{service,helpers}.ts` kini re-export); modul sendiri `pemasukan-penawaran`, tautan panel tahap kini ke modul itu (sebelumnya `bidding`). Ronde standar (`ronde.ts`) tetap di modul ini.
- Logika tahap Masa Sanggah dipindah ke `_shared/eprocSanggahService.ts` + `eprocSanggahHelpers.ts` (`stages/masa_sanggah/{service,helpers}.ts` kini re-export); modul sendiri `masa-sanggah`, tautan panel tahap kini ke modul itu (sebelumnya `evaluasi`).
- Logika tahap Beauty Contest dipindah ke `_shared/eprocBeautyContestService.ts` + `eprocBeautyContestHelpers.ts` (`stages/beauty_contest/{service,helpers}.ts` kini re-export); modul sendiri `beauty-contest`, tautan "Buka Beauty Contest" di panel tahap.
- Logika tahap Aanwijzing dipindah ke `_shared/eprocAanwijzingService.ts` + `eprocAanwijzingHelpers.ts` (`stages/aanwijzing/{service,helpers}.ts` kini re-export; perilaku tidak berubah). Tahap Aanwijzing punya modul sendiri `aanwijzing`; panel tahap menampilkan tautan "Buka Aanwijzing" (`proses-service.ts` `moduleLinkFor`). Buka/tutup tahap tetap di modul ini. Lihat `docs/plans/20-modul-tahap-terpisah.md`.

## 2026-10-12 (3)

### Fixed
- Dispatcher memeriksa RBAC `{option}_{action}` sebelum handler, sehingga `stage/{open|submit|close|summary}` memerlukan aksi gerbang `stage_open|submit|close|summary` (skrip `169_register_aksi_gerbang_stage_tahap.sql`); sebelumnya semua panel tahap menampilkan "Akses ditolak". Hak per tahap (`stage_{kode}_*`) tetap dicek di handler.

## 2026-10-12 (2)

### Added
- Tahap SPH membuat ronde standar otomatis saat dibuka dan menutupnya saat tahap ditutup (`stages/penawaran_harga/ronde.ts`).

## 2026-10-08 (2)

### Added
- Tahap Pengumuman interaktif: pengumuman resmi (nomor otomatis, uraian, periode, kontak), lampiran, terbit/tarik/terbit ulang (revisi), pratinjau tampilan penyedia; syarat tutup tahap keras (harus diterbitkan).
- Stage `pengumuman` (`stages/pengumuman/`), tabel `paket_pengumuman` dan kolom `paket_dokumen.paket_pengumuman_id` (skrip `164_create_paket_pengumuman.sql`).

### Changed
- Stub `pengumuman` di bootstrap diganti stage penuh; ringkasan baca-saja pengumuman di `TahapRingkasan.vue` dihapus.

## 2026-10-08

### Changed
- Arsitektur tahap diselaraskan dengan dok. 05: mesin tahap (`types/registry/bootstrap`), layanan, helper, dan tes tiap tahap dipindah dari `_shared` ke `apps/mod/paket/stages/<kode>/`; `_shared` kembali hanya berisi fungsi reusable.
- Semua tahap interaktif (aanwijzing, beauty_contest, penawaran_harga, evaluasi, klarifikasi_negosiasi, penetapan_pemenang, masa_sanggah, po_spk) memakai `StageModule` penuh dengan `ops`/`views`; tulis lewat `stage/submit` (`op`), baca lewat `stage/summary` (`view`).
- RBAC pola dokumen: `stage_{kode}_{open|submit|close|summary}` untuk semua `md_tahap` (skrip `162_register_paket_stage_actions_all.sql`); operasi dalam `submit` dibatasi per grup di kode tahap.
- Layar Detail Proses menjadi tampilan ketiga di `paket.vue` (Paket › Detail › Proses) — `ProsesView.vue`, komponen tahap di `components/stages/<kode>/`, satu stylesheet dialog `stage-dialog.css`.

### Added
- Aksi `paket.proses_get` dan `paket.tahap_get`; tes `proses.test.ts`.

### Removed
- Modul `paket-detail`, `beauty-contest`, `penawaran-harga` (kode, dokumen, dan registrasi; skrip `163_drop_modules_paket_detail_beauty_penawaran.sql`, dijalankan dengan konfirmasi terpisah). Daftar lintas paket Beauty Contest / SPH hilang; dapat dibuat kembali sebagai filter tahap di daftar Paket.

## 2026-10-01 — Paket dari Procurement Request

### Added
- Pembentukan paket dari Procurement Request disetujui (1 paket ← banyak ProcReq, 1 ProcReq ↔ 1 paket aktif): tabel `paket_proc_req`, `paket_item`, `paket_persyaratan`, `paket_tim`, `paket_vendor`, `paket_status_history`; kolom baru di `paket` (`paket_kode` `PKT-{tahun}-{urut}`, unit, tahun, jenis, kategori, anggaran, `paket_parent_id`, `paket_tender_ke`, `paket_alasan_batal`), `paket_tahap` (jadwal), `paket_dokumen` (nomor/tanggal/publik/label, jenis `lainnya`).
- Aksi `paket_update`, `paket_cancel`, `paket_retender`, `paket_proc_req_picklist`; `paket_list` baru (filter, sort server, ringkasan, tab metode); `paket_get` + data tambahan.
- UI standar RUP: daftar (tab metode + kartu + filter), detail (hero, riwayat status, lineage tender), form tab `paket-edit`.

### Changed
- 2026-10-05: stage engine dan helper tahap dipindah ke `apps/mod/_shared/paketStages/` + `eprocPaketStageService.ts`; ruang kerja tahap di detail diganti kartu ringkas + tombol "Detail Proses" (modul `paket-detail`); dialog Profil Evaluasi & Dokumen dipertahankan.
- UI lama satu file dipecah: ruang kerja tahap dipindah ke `components/PaketWorkspace.vue` (perilaku tidak berubah).
- `paket_publish` mencatat riwayat status.
- `tender_undangan` membaca juga `paket_vendor`.

### Fixed
- RBAC `stage_masa_sanggah_*` didaftarkan (skrip 144).

## 2026-09-10 — N:M request + plan-only

### Added

- Tabel `paket_request` (junction); `paket.plan_item_id` nullable.
- Action `paket_plan_item_picklist`; insert menerima `request_ids[]` dan/atau `plan_item_id`.
- Skrip `114`–`116` (rename domain + RBAC).

### Changed

- Hapus unik 1 request = 1 paket; UI MultiSelect request + opsi plan-only.
- Detail paket mengembalikan array `requests`.

### Removed

- Kolom `paket.usulan_id` / FK 1:1 (diganti junction).

## 2026-09-10 — Materialisasi tahap default saja

### Changed

- `paket_insert` / `materializePaketTahapRows` hanya memasukkan tahap pemetaan dengan `metode_tahap_default = true` (lihat `master-pemetaan` + skrip `108`).

## 2026-09-08 — metode dikunci di paket

### Added

- Action `paket_metode_picklist` (baca `md_metode`) agar Tim Pengadaan dapat mengunci metode bila request unit kosong (`084_request_metode_optional.sql`).

### Changed

- `paket_insert` memakai `metode_id` payload, fallback ke `request.metode_id`; wajib salah satunya.

## 2026-09-08

### Added

- Chrome list/workspace `EprocDomainCard` + `AppTable` pada daftar (paginator di `#footer`).

### Changed

- UI list/workspace: ganti shell `ep-shell` agar selaras pola Card `master-metode`. Timeline tahap, dialog, handler, dan RBAC tidak berubah.

## 2026-09-07 — Fase 3 Reverse Auction

### Added

- `stages/lelang/index.ts` — Stage `reverse_auction` (open/submit/close/summary) terdaftar di `bootstrap.ts`.
- Action RBAC `stage_reverse_auction_{open,submit,close,summary}` di skrip `074`.

### Changed

- `MVP_STAGE_CODES` memuat `reverse_auction`.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 14 Task 2 (hook stage closure kontrak)

### Added

- `stages/po_spk/index.ts`, `stages/agreement/index.ts`, `stages/bast/index.ts` — StageModule closure: hard `validateCanClose` (po_spk/agreement ada; bast `approved`), `getSummary` status baris domain.

### Changed

- `stages/bootstrap.ts` — daftar `createPoSpkStage` / `createAgreementStage` / `createBastStage` menggantikan stub `po_spk` / `agreement` / `bast`.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 13 Task 2 (hook stage penetapan)

### Added

- `stages/penetapan/index.ts` — StageModule `penetapan_pemenang`: hard `validateCanClose` (wajib `penetapan_status = ditetapkan`), `getSummary` status + PIC aktif.

### Changed

- `stages/bootstrap.ts` — daftar `createPenetapanStage()` menggantikan stub `penetapan_pemenang`.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 12 Task 2 (hook stage evaluasi)

### Added

- `stages/evaluasi/index.ts` — StageModule `evaluasi`: soft `validateCanClose` (selalu ok; alasan informatif bila skor/hasil kosong), `getSummary` counts skor/hasil.

### Changed

- `stages/bootstrap.ts` — daftar `createEvaluasiStage()` menggantikan stub `evaluasi`.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 11 Task 2 (hook stage bidding)

### Added

- `stages/bidding/index.ts` — StageModule `e_bidding` nyata: `validateCanClose` (semua `bidding_ronde` harus `closed`), `getSummary` counts, `onOpen` no-op aman.

### Changed

- `stages/bootstrap.ts` — daftar `createBiddingStage()` menggantikan stub `e_bidding`.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 09 Task 2

### Added

- Stage registry internal: `stages/types.ts`, `registry.ts`, `createStub.ts`, `bootstrap.ts` — stub MVP untuk `aanwijzing`, `e_bidding`, `evaluasi`, `klarifikasi_negosiasi`, `penetapan_pemenang`, `po_spk`, `agreement`, `bast`.
- Dispatcher `paket.ts` — `paket_*`, dokumen, picklist, `stage.open|submit|close|summary` dengan authorize `stage_{tahap_kode}_{action}`; `activateNextStage` tanpa auto-open; skip opsional via `skip=true`; notifikasi `eprocNotify`.
- Helper + tes: resolusi evaluasi metode, materialisasi urutan, builder action_id, skip optional, selesai paket.
- UI `paket.vue` + CSS + `StageStubPanel` — list, ruang kerja timeline, form insert/dokumen/evaluasi.
- Action picklist di skrip `043`: `paket_request_picklist`, `paket_evaluasi_metode_picklist`.

### Changed

- `SPEC.md` — status Implemented Task 2; dokumentasi activateNextStage, skip, picklist, mapping stub `e_bidding` / `penetapan_pemenang`.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 09 Task 1

### Added

- `SPEC.md` — flow pembentukan paket dari request `disetujui`, resolusi `evaluasi_metode_id`, materialisasi `paket_tahap`, publish/open/close tahap, dokumen TOR/HPS (HPS rahasia), mapping stub Task 2 ke `tahap_kode` seed, matriks action/RBAC, batas vs tender/bidding/evaluasi/kontrak.
- Skrip `docs/database/script/042_create_paket_tables.sql` — DDL `paket`, `paket_detail`, `paket_tahap`, `paket_dokumen`.
- Skrip `docs/database/script/043_insert_paket_module.sql` — registrasi modul + action inti + RBAC `developer` / `tim-pengadaan` / `executive` (baca).
- Skrip `docs/database/script/044_insert_paket_stage_actions.sql` — action granular `stage_{kode}_{open|submit|close|summary}` untuk 8 kode seed MVP; `log=1` pada close; `pemeriksa-bast` untuk BAST.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
