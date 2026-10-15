# 20 — Tahapan pengadaan sebagai modul terpisah

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Satu tahap = satu gelombang (Task 2+); jangan migrasikan beberapa tahap sekaligus.

**Goal:** Setiap tahapan pengadaan (aanwijzing, beauty contest, pemasukan penawaran, prakualifikasi, dst.) menjadi **`fw_module` sendiri** (`apps/mod/{module_id}/`), dibuka dari detail paket sebagai tab, sehingga bisa dikembangkan, di-RBAC, di-SPEC, dan dirilis per tahap — tanpa membengkakkan `paket`, `tender`, `bidding`, atau `paket-pekerjaan`.

**Keputusan yang diambil (mengubah `docs/requirement/05-Stage-Module-Architecture.md` §1 poin 2):** tahap tidak lagi sub-handler internal `paket`. `paket` tetap menjadi **pemilik state machine** (`paket_tahap`: buka/tutup/urutan/aktif); **logika & data domain tahap** pindah ke modul tahap. Catat perubahan ini di `docs/modules/paket/SPEC.md` + `CHANGELOG.md`.

## Kondisi sekarang (hasil telaah kode)

| Lapisan | Lokasi | Catatan |
|---|---|---|
| Tahap sisi panitia | `apps/mod/paket/stages/{aanwijzing,beauty_contest,penawaran_harga,bidding,lelang,evaluasi_teknis,klarifikasi_negosiasi,penetapan_pemenang,masa_sanggah,po_spk,agreement,bast,pengumuman}` + stub (`createStub.ts`) | `stage-service.ts` men-dispatch `stage.open/submit/close/summary` ke `stageRegistry` |
| Tahap sisi penyedia | `apps/mod/paket-pekerjaan/stages/{aanwijzing,beauty_contest,penawaran_harga,masa_sanggah,status}` + `components/stages/*VendorPanel.vue` | Vendor Stage Registry terpisah; `tahap.list/get/act` |
| Logika tersebar | `tender` (aanwijzing, presensi, Q&A, beauty contest), `bidding` (ronde, submission), `evaluasi`, `penetapan` | Tahap yang sama ditulis di 2–3 tempat |
| Peta tahap → modul | `md_tahap_module` (skrip 078, dikelola `master-tahap`) | Sudah ada, **belum dipakai UI** — jadi jangkar desain ini |
| Tahap belum ada | `prakualifikasi`, `pascakualifikasi`, `koreksi_aritmatik` (FSD-4.2) | Belum ada di registry |

## Arsitektur target

**Bentuk modul tahap = menu sendiri di sidebar grup E-Procurement** (seperti "Tender & Aanwijzing", "e-Bidding & Lelang", "Paket Pekerjaan"): `onmenu=1`, `onview=tab`, menu `010;E-Procurement;…`, urutan `sort_order` mengikuti alur pengadaan. Setiap modul punya **halaman daftar sendiri** (tabel + pencarian + filter + kolom **Aksi**), tidak bergantung pada pembukaan lewat detail paket.

```text
Sidebar E-PROCUREMENT
  Prakondisi · Paket Pengadaan · Aanwijzing · Beauty Contest · Prakualifikasi ·
  Pemasukan Penawaran · Evaluasi Teknis · Negosiasi · Masa Sanggah · Penetapan · Kontrak ...

Satu modul tahap (mis. aanwijzing)
  Daftar (DataTable lazy): 1 baris = 1 paket yang sedang/pernah di tahap ini
     kolom: Paket (judul + kode) · Metode · Jadwal tahap · Ringkasan tahap · Status (pil) · Aksi
     Aksi : 👁 Detail | ✏ Atur/ubah | ⋮ menu (aksi per status: buka tahap, presensi, tanya jawab, unggah BA, tutup tahap)
  Detail/form: layar dalam modul (atau tab `{id}-edit`, rule 26)
  Penyedia (grup vendor): modul yang sama, daftar otomatis hanya paket yang diikuti (own-data), aksi terbatas
```

Aturan:
1. **Vue hanya `module(MODULE_ID_sendiri, …)`.** Modul tahap membaca `paket`/`paket_tahap` langsung lewat Knex di handler sendiri (action `data_list`, `paket_get`); tidak memanggil modul lain dari Vue dan tidak mengimpor handler modul lain.
2. **Logika bersama di `apps/mod/_shared/eproc{Tahap}Service.ts` + `eproc{Tahap}Helpers.ts`** (pola `eprocBiddingRules.ts`) — dipakai modul tahap dan, selama transisi, `paket`/`paket-pekerjaan`.
3. **Satu modul melayani panitia dan penyedia.** Beda = grup aktif + own-data (`vendor_id` selalu dari `vendor_user`). Bila layar penyedia sangat berbeda, boleh dipecah `{id}-vendor` (putuskan di SPEC tahap).
4. **Siapa memegang apa:** modul tahap menulis tabel domain tahapnya **dan** mengubah status `paket_tahap` miliknya sendiri (buka/tutup tahap, dengan validasi `validateCanClose` dari `_shared`); `paket` tetap pemilik urutan/materialisasi tahap dan menampilkan progres. Tahap berikutnya otomatis aktif lewat helper `_shared/eprocTahapLifecycle.ts` (`activateNextStage`), bukan memanggil modul lain.
5. **Jalan pintas dari detail paket (opsional):** `TahapPanel` di `paket` menampilkan tombol "Buka di modul {nama}" (dari `md_tahap_module`) yang membuka tab modul tahap dengan filter paket terisi. Daftar modul tetap bisa dipakai langsung dari menu.
6. Status & aturan boleh-aksi per status satu sumber (`{tahap}Status.js` UI + helper server), seperti `plan`.

## Katalog modul tahap

`module_id` kebab-case tanpa prefiks `eproc-` (rule 24). Hindari tabrakan dengan modul yang ada (`tender`, `bidding`, `evaluasi`, `penetapan`, `kontrak`).

| Gelombang | `module_id` | Tahap (`md_tahap.tahap_kode`) | Tabel domain (sudah ada → dipindah kepemilikan UI/handler) | Sumber logika saat ini |
|---|---|---|---|---|
| A | `aanwijzing` | `aanwijzing` | `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab` | `tender`, `paket/stages/aanwijzing`, `paket-pekerjaan/stages/aanwijzing` |
| A | `beauty-contest` | `beauty_contest` | `beauty_contest` | idem |
| A | `masa-sanggah` | `masa_sanggah` | `sanggah`, `sanggah_dokumen` | `evaluasi`, `paket/stages/masa_sanggah`, `paket-pekerjaan/stages/masa_sanggah` |
| B | `pemasukan-penawaran` | `penawaran_harga` | `bidding_ronde`, `bidding_submission(+_dokumen)`, `penawaran_pemeriksaan` | `bidding`, `_shared/eprocBiddingRules.ts`, `paket-pekerjaan/stages/penawaran_harga` |
| B | `prakualifikasi` | `prakualifikasi` (**baru**) | tabel baru `prakualifikasi_*` (skor + passing grade per tenant, FSD-4.2) | belum ada |
| B | `pascakualifikasi` | `pascakualifikasi` (**baru**) | tabel baru | belum ada |
| C | `evaluasi-teknis` | `evaluasi_teknis` | `evaluasi_skor`, `md_kriteria_evaluasi` (baca) | `evaluasi`, `paket/stages/evaluasi_teknis` |
| C | `negosiasi` | `klarifikasi_negosiasi` | `negosiasi` | `evaluasi`, `paket/stages/klarifikasi_negosiasi` |
| C | `reverse-auction` | `lelang` / `reverse_auction` | `lelang`, `lelang_bid` | `bidding`, `paket/stages/lelang` |
| D | `penetapan-pemenang` | `penetapan_pemenang` | `penetapan` | `penetapan` — **tetap** modul `penetapan` (jangan duplikasi); hanya hubungkan `md_tahap_module` |
| D | `kontrak` (ada) | `po_spk`, `kontrak`, `agreement`, `bast`, `kick_off` | `po_spk`, `agreement`, `bast`, `kick_off` | `kontrak` — **tetap**; hubungkan `md_tahap_module` |
| — | `bidding`, `tender` (ada) | `e_bidding`, `pengumuman`, `undangan` | — | **Dipertahankan** sebagai modul mandiri; setelah gelombang A–C, isi aanwijzing/beauty contest dicabut dari `tender` (tinggal undangan/apply/pengumuman) |

Gelombang A (aanwijzing, beauty contest, masa sanggah) dikerjakan lebih dulu: tabelnya sudah ada, interaksi vendor sederhana, dan sudah punya panel di kedua sisi.

## Task 1 — Fondasi (sebelum tahap pertama)

**Files:**
- Modify: `docs/modules/paket/SPEC.md`, `CHANGELOG.md` (peran baru paket: orkestrator state; tahap dibuka lewat modul tahap)
- Create: `apps/web/resources/js/composables/useTahapModule.js` (`openTahap(row)` → `modulesStore.openModule({ module_id, … }, false, payload, true)`; payload `{ paket_id, paket_tahap_id, kode, from_module_id }`) — hanya untuk jalan pintas dari detail paket
- Modify: `apps/mod/paket/components/TahapPanel.vue` — tombol **Buka modul tahap** bila `md_tahap_module` punya tautan; fallback ke panel sekarang
- Modify: `apps/mod/paket/stage-service.ts` — sertakan `module_id` tahap pada `tahap.list` (join `md_tahap_module` + `fw_modules` aktif)
- Create: `apps/mod/_shared/eprocTahapLifecycle.ts` (`openTahap`, `closeTahap`, `activateNextStage`, dipindah dari `paket/stage-service.ts`; dites)
- Create: `apps/mod/_shared/eprocTahapContext.ts` — `loadTahapContext(knex, ctx, paketTahapId)` (paket, tahap, status, tenant, peran pemanggil: panitia vs penyedia + `vendor_id` own-data), `assertTahapOngoing`
- Test: `apps/mod/_shared/eprocTahapContext.test.ts` (penyedia tanpa undangan ditolak; tahap tidak `ongoing` menolak tulis; `vendor_id` klien diabaikan)

- [ ] Step 1: Perbarui SPEC paket + tulis keputusan di atas.
- [ ] Step 2: `eprocTahapContext` + tes (TDD).
- [ ] Step 3: `useTahapModule` + tombol di `TahapPanel`.
- [ ] Step 4: `npm run typecheck` + `npm run lint:modules` + `npm run verify:module-isolation`.

## Task per tahap (template — ulangi untuk tiap baris katalog)

Contoh nyata di bawah: `aanwijzing`. Tahap lain mengikuti urutan langkah yang sama.

**Files (per tahap `{id}`):**
- Create: `docs/modules/{id}/SPEC.md`, `CHANGELOG.md` (skill `eproc-module-spec`; catat dualitas tabel & asal logika)
- Create: `docs/database/script/NNN_register_{id}_module.sql` — `fw_modules` (`onmenu=1`, `onview=tab`, menu E-Procurement, `sort_order`, ikon Tabler), `fw_actions`, `fw_group_has_modules/actions` untuk `developer` + `tim-pengadaan` + `vendor` (hak vendor hanya action sisi penyedia), serta baris `md_tahap_module` (tahap ↔ modul). Header `DB_PG_SCHEMA`, idempoten `ON CONFLICT`. **Eksekusi hanya setelah konfirmasi user (rule 23).**
- Create: `apps/mod/_shared/eproc{Tahap}Service.ts` + `eproc{Tahap}Helpers.ts` (+ tes) — logika yang dipindah dari `tender`/`paket/stages`/`paket-pekerjaan/stages`
- Create: `apps/mod/{id}/{id}.ts` (dispatch tipis: `data.list` paginasi + filter + `summary`, `{id}.get`, aksi panitia, aksi penyedia; `ctx.authorize` tiap action), `{id}.vue` (orkestrator: daftar → detail/form), `components/{X}ListView.vue`, `{X}DetailView.vue`, `components/`, `{id}.css`, `{x}Status.js`
- Modify: `apps/mod/paket/stages/{kode}/` — `validateCanClose`/`summary` memakai fungsi `_shared`; `onOpen`/`onSubmit` lama dihapus setelah modul tahap lolos uji
- Modify: `apps/mod/paket-pekerjaan/` — "Ikuti Tahapan" membuka modul tahap (own-data) menggantikan `components/stages/{X}VendorPanel.vue` dan `stages/{kode}/` sisi penyedia
- Modify: `apps/mod/tender/` — hapus action/UI tahap yang pindah (bertahap; jaga kompatibilitas sampai modul baru dipakai)

**Interface contoh `aanwijzing`:**
- Action panitia: `jadwal_save`, `presensi_list`, `presensi_set`, `tanya_jawab_list`, `jawab_save`, `ba_upload`, `lampiran_upload`, `final_set`.
- Action penyedia: `saya_get` (jadwal, BA/lampiran, kehadiran & pertanyaan saya), `presensi_hadir`, `bukti_upload`, `tanya_submit` (terkunci saat aanwijzing `selesai`).
- Aturan server (bukan hanya UI): hanya peserta di `tender_undangan`; tulis hanya saat `paket_tahap` `ongoing`; berkas wajib di `/storage/vendor/{vendor_id}/`; tanpa HPS dan tanpa data penyedia lain.

- [ ] Step 1: SPEC + CHANGELOG (flow, aktor, tabel dibaca/ditulis, action, bukan-tanggung-jawab).
- [ ] Step 2: Pindahkan logika ke `_shared` + tes (jalankan tes lama tahap sebagai regresi).
- [ ] Step 3: Skrip SQL registrasi + tautan `md_tahap_module` (diserahkan ke user untuk eksekusi/konfirmasi).
- [ ] Step 4: Handler `{id}.ts` + uji RBAC (403 tanpa hak, 200 dengan hak; penyedia lain ditolak).
- [ ] Step 5: UI `{id}.vue` mengikuti `plan` (rule 25): breadcrumb, header dari `fw_modules` (rule 21), 4 kartu ringkasan, filter + cari, tabel daftar paket dengan kolom Aksi (mata/pensil/⋮), detail per paket; tampilan dipisah panitia/penyedia; error via `AppPageAlert`/toast; dialog input `AppFormDialog` + `AppFileDropzone` (rule 27).
- [ ] Step 6: `TahapPanel` (panitia) dan "Ikuti Tahapan" (penyedia) diberi tombol jalan pintas ke modul baru; hapus kode lama yang tergantikan.
- [ ] Step 7: `npm run server:build && npm run typecheck && npm run test && npm run lint:modules && npm run verify:module-isolation`; update changelog `paket`, `tender`, `paket-pekerjaan`.

## Gelombang & urutan

1. Task 1 fondasi.
2. A: `aanwijzing` → `beauty-contest` → `masa-sanggah`.
3. B: `pemasukan-penawaran` (ambil aturan ronde dari `eprocBiddingRules`), lalu `prakualifikasi` + `pascakualifikasi` (tahap baru: DDL + master kriteria di `md_kriteria_evaluasi`, passing grade dari `tenant_config`).
4. C: `evaluasi-teknis`, `negosiasi`, `reverse-auction` (realtime: polling dulu, sesuai `00-overview`).
5. D: hanya hubungkan `md_tahap_module` untuk `penetapan` dan `kontrak`; tidak ada modul baru.
6. Pembersihan: kecilkan `tender`/`bidding`/`paket-pekerjaan/stages`; hapus `createStubStage` yang sudah tergantikan.

## Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| Dua jalur menulis tabel yang sama selama transisi | Semua tulis lewat fungsi `_shared` yang sama; flag per tahap "UI lama aktif" sampai modul baru lolos uji |
| Jumlah `fw_modules`/SQL/SPEC bertambah (±9 modul) | Template SPEC + skrip registrasi seragam; satu PR per tahap |
| Tab terbuka per `paket_tahap` membanyak | Tab per record seperti `{id}-edit`; tutup otomatis setelah Simpan & Lanjutkan |
| Vendor perlu hak modul baru | Skrip registrasi memberi `fw_group_has_modules` + hanya action sisi penyedia ke `vendor` |
| Validasi tutup tahap bergantung data modul lain | `validateCanClose` memanggil `_shared` (bukan handler modul), sesuai larangan impor lintas modul |

## Verifikasi akhir

- Penyedia dapat mengikuti satu paket penuh (aanwijzing → beauty contest → penawaran → sanggah) hanya lewat modul tahap.
- Panitia membuka/menutup tahap dari `paket`, mengelola isi tahap dari modul tahap.
- `grep` tidak menemukan `module('modul-lain'` di Vue modul tahap; `verify:module-isolation` hijau.
- Update `docs/plans/00-overview.md` (peta modul) dan `19-verifikasi-sistem.md`.

## Status pelaksanaan

| Tanggal | Hasil |
|---|---|
| 2026-10-14 | **Task 1 (disesuaikan) + `aanwijzing` selesai di kode.** `_shared/eprocTahapContext.ts` (+tes), `_shared/eprocAanwijzing{Service,Helpers}.ts` (dipindah dari `paket/stages/aanwijzing`, file lama re-export), modul `apps/mod/aanwijzing/` (daftar + detail), skrip `170_register_aanwijzing_module.sql` (**belum dieksekusi**, menunggu konfirmasi user — rule 23), SPEC + CHANGELOG. Tautan dari detail paket lewat `MODULE_LINKS` yang sudah ada di `paket/proses-service.ts`. |
| 2026-10-14 | **`beauty-contest` selesai di kode** (pola sama dengan `aanwijzing`): `_shared/eprocBeautyContest{Service,Helpers}.ts`, modul `apps/mod/beauty-contest/`, skrip `171_register_beauty_contest_module.sql` (**belum dieksekusi**), SPEC + CHANGELOG. |
| 2026-10-14 | **`masa-sanggah` selesai di kode** (gelombang A lengkap): `_shared/eprocSanggah{Service,Helpers}.ts` (layanan gabungan panitia + penyedia), modul `apps/mod/masa-sanggah/`, skrip `172_register_masa_sanggah_module.sql` (**belum dieksekusi**), SPEC + CHANGELOG. |
| 2026-10-14 | **`pemasukan-penawaran` selesai di kode** (gelombang B, tahap pertama): `_shared/eprocPenawaran{Service,Helpers}.ts`, modul `apps/mod/pemasukan-penawaran/`, skrip `173_register_pemasukan_penawaran_module.sql` (**belum dieksekusi**), SPEC + CHANGELOG. `prakualifikasi` dan `pascakualifikasi` belum dikerjakan (butuh DDL baru). |
| 2026-10-14 | **`prakualifikasi` dan `pascakualifikasi` selesai di kode** (gelombang B lengkap): DDL baru `174_create_kualifikasi.sql` (4 tabel dipakai bersama), `_shared/eprocKualifikasi{Service,Helpers}.ts`, modul `apps/mod/prakualifikasi/` dan `apps/mod/pascakualifikasi/`, StageModule `kualifikasi` di `paket`, skrip `175_register_kualifikasi_modules.sql` (**174 dan 175 belum dieksekusi**), SPEC + CHANGELOG. Ambang lulus: bawaan tenant (`tenant_config.passing_grade_{kode}`, selain itu 70), dapat diubah per paket-tahap. |
| 2026-10-14 | **Gelombang C selesai di kode**: `evaluasi-teknis` (`_shared/eprocEvaluasiTeknisService.ts` + `eprocPenilaianMath.ts`), `negosiasi` (`_shared/eprocNegosiasi{Service,Helpers}.ts`), `reverse-auction` (`_shared/eprocLelang{Service,Helpers}.ts`, aturan murni disalin dari `bidding`; modul `bidding` tidak diubah). Skrip `176_register_evaluasi_teknis_negosiasi_modules.sql` dan `177_register_reverse_auction_module.sql` (**belum dieksekusi**), SPEC + CHANGELOG. Gelombang D (menghubungkan `penetapan` dan `kontrak` lewat `md_tahap_module`) belum. |
| 2026-10-14 | **Gelombang D selesai di kode**: skrip `178_link_tahap_penetapan_kontrak.sql` (**belum dieksekusi**) menautkan `penetapan_pemenang` → `penetapan`; `po_spk`, `kontrak`, `agreement`, `bast`, `kick_off` → `kontrak`; `e_bidding` → `bidding`; `undangan` → `tender` di `md_tahap_module`. Tombol "Buka" di panel tahap kini dibaca dari `md_tahap_module` (peta bawaan di kode sebagai cadangan) — itu melengkapi catatan penyesuaian Task 1 di bawah. Tidak ada modul baru. |

**Penyesuaian terhadap Task 1 di atas** (setelah telaah kode):
- Tombol "Buka modul" dan `openModule` dengan payload sudah ada di `paket` (`MODULE_LINKS` + `handleOpenModule`), jadi `useTahapModule.js` **tidak dibuat**. Peralihan ke `md_tahap_module` sebagai sumber tautan dilakukan pada gelombang D (`loadModuleLinks`, peta bawaan sebagai cadangan).
- `eprocTahapLifecycle.ts` (pindah buka/tutup tahap dari `paket`) **ditunda**: `stage-service.ts` bergantung pada `stageRegistry` internal `paket`. Buka/tutup tahap tetap di modul `paket`; modul tahap hanya mengelola isi tahap. Putusan lanjutan ada di gelombang berikutnya.
- Sisi penyedia lama (`paket-pekerjaan/stages/aanwijzing`) belum dialihkan; masih berjalan paralel dan akan dialihkan ke modul `aanwijzing` pada langkah pembersihan.

**Data uji per tahap (skrip 180):** paket `Paket Uji T1`–`T7` (PKT-2026-0010..0016) dibentuk dari "Dummy PR" → ProcReq → Paket, mencakup beauty contest, prakualifikasi, pemasukan SPH 2 ronde + rincian harga, pascakualifikasi, reverse auction (terjadwal dan berjalan), paket selesai penuh sampai BAST, dan kontrak jalur Legal. Metode contoh `tender-prakualifikasi` dan `seleksi-pascakualifikasi` memetakan tahap prakualifikasi/pascakualifikasi/reverse_auction. Akun baru `dummy.legal` dan `dummy.pemeriksa-bast`.
