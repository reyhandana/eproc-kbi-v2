# 22 — E-Katalog (`vendor-katalog` + `katalog-marketplace`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Tulis SPEC + CHANGELOG per `module_id` sebelum kode (skill `eproc-module-spec`).

**Goal:** Modul pluggable **e-katalog**: penyedia mengunggah & mengelola katalog produk/jasa; sisi pembeli (unit/tim pengadaan) menjelajah seperti marketplace; alur **penawaran katalog** → **kontrak katalog** tanpa melewati mesin tahap tender penuh.

**Status dokumen:** Keputusan produk **terkunci** (2026-10-26). Gelombang **A–C** + flag + seed + unggah dokumen item/kontrak diterapkan (SQL `355`–`361` di `integra_app`/`eproc`). Fase 2 sisa: bridge CM. Belum ada FSD/PRD khusus — **Kandidat / Pluggable**.

**Architecture:** Cluster modul terisolasi. Data domain bersama lewat tabel PostgreSQL + service `_shared` (`eprocKatalog*`). Vue tiap modul hanya `module(module_id_sendiri, …)`. Navigasi antar layar lewat `openModule` + payload (bukan proxy API lintas modul).

**Tech Stack:** Vue 3 + PrimeVue (rule **25** list/detail, **26** form tab, **28** list/view/edit), Knex/Postgres, RBAC `fw_*`, audit `writeAudit`, notifikasi lewat pola existing.

## Global Constraints

- Ikuti `00-overview.md` + rule `24` (`module_id` tanpa `eproc-`).
- **Bukan** pengganti `md_item` (master referensi internal) maupun alur `request` → `paket` → tender.
- Vendor **own-data**: resolve `vendor_id` dari `ctx` + `vendor_user`; jangan percaya `vendor_id` dari client.
- Hanya vendor status **`active`** yang boleh publish katalog / menerima penawaran.
- Flag tenant (usulan): `katalog_enabled` di `tenant_config` / `eprocFlags` — modul menu disembunyikan atau action ditolak jika off.
- SQL baru nomor **≥ 347** (setelah skrip terakhir ~346); header `DB_PG_SCHEMA`; idempoten `ON CONFLICT`.
- Group **`developer`** wajib penuh di setiap registrasi modul.
- Bahasa UI Indonesia; pesan error lewat `fwUserFacingErrors` / `formatUserFacingError`.

---

## 1. Keputusan produk (terkunci 2026-10-26)

| Topik | Keputusan |
|-------|-----------|
| Nama modul inti | **`vendor-katalog`** · **`katalog-marketplace`** |
| Review publish | **Wajib review** lewat modul terpisah **`katalog-review`** (bukan publish langsung) |
| RFQ | **Multi-vendor** sejak MVP (satu permintaan → beberapa vendor menjawab) |
| Kontrak | Cukup **`katalog_kontrak*`** mandiri — **tanpa** bridge wajib ke `contract*` |
| Cara beli | **Keduanya**: beli langsung (harga katalog) **dan** lewat penawaran/RFQ |
| Menu pembeli | Grup baru **`016;E-Katalog;ti ti-shopping-cart/`** |
| Menu penyedia | **`017;Katalog Vendor;ti ti-tags/`** (Katalog Saya / Penawaran / Kontrak; skrip `423`) |
| Jalur bisnis | Paralel tender; **tidak** memakai `paket_tahap` / bidding |
| Master item | Opsional FK `md_item.item_id` |
| Dokumen | Brosur/gambar/PDF; preview di `-view` |
| Inventory | Tidak disentuh fase 1 |

### Urutan pengerjaan

1. **Menu + stub** (skrip `347`) — sekarang  
2. DDL domain + flag `katalog_enabled`  
3. Gelombang A item + marketplace + review  
4. Gelombang B penawaran multi-vendor + beli langsung  
5. Gelombang C kontrak katalog  

---

## 2. Peta `module_id`

| `module_id` | Peran | Menu | Aktor utama | Gelombang |
|-------------|--------|------|-------------|-----------|
| `vendor-katalog` | Katalog milik vendor | `017;Katalog Vendor` onmenu=1 | `vendor` | menu → A |
| `vendor-katalog-edit` / `-view` | Form / detail item | `017;Katalog Vendor` onmenu=0 | `vendor` | A |
| `vendor-katalog-penawaran` | Inbox penawaran (sisi vendor) | `017;Katalog Vendor` onmenu=1 | `vendor` | menu → B |
| `vendor-katalog-kontrak` | Kontrak katalog (sisi vendor) | `017;Katalog Vendor` onmenu=1 | `vendor` | menu → C |
| `katalog-marketplace` | Browse marketplace | `016;E-Katalog` onmenu=1 | pembeli | menu → A |
| `katalog-marketplace-view` | Detail + beli / minta penawaran | onmenu=0 | pembeli | A |
| `katalog-review` | Antrian review publish item | `016;E-Katalog` onmenu=1 | `tim-pengadaan` | menu → A |
| `katalog-penawaran` | RFQ multi-vendor (sisi pembeli) | `016;E-Katalog` onmenu=1 | pembeli | menu → B |
| `katalog-penawaran-view` | Detail RFQ / bandingkan jawaban | onmenu=0 | pembeli (+ baca) | B |
| `katalog-kontrak` | Daftar kontrak katalog (pembeli) | `016;E-Katalog` onmenu=1 | pembeli | menu → C |
| `katalog-kontrak-view` | Detail kontrak + dokumen | onmenu=0 | keduanya | C |

**Beli langsung:** dari `katalog-marketplace-view` → buat `katalog_kontrak` status `aktif` (snapshot harga katalog) tanpa RFQ.  
**Lewat penawaran:** buat `katalog_penawaran` multi-vendor → jawaban → terima satu/lebih → kontrak.

---

## 3. Alur bisnis (happy path)

```text
[Vendor aktif]
  → vendor-katalog-edit: buat item (draft)
  → ajukan review → status = pending_review
  → katalog-review: setujui / tolak / kembalikan
  → published | rejected | draft

[Pembeli — beli langsung]
  → katalog-marketplace-view → Beli
  → katalog_kontrak (sumber=langsung) aktif + snapshot harga

[Pembeli — penawaran multi-vendor]
  → pilih 1+ item / undang beberapa vendor
  → katalog_penawaran + katalog_penawaran_vendor (N vendor)
  → tiap vendor jawab di vendor-katalog-penawaran
  → pembeli bandingkan & terima → katalog_kontrak (sumber=penawaran)
```

### Matriks status (usulan)

**Item katalog (`katalog_item_status`):**  
`draft` → `pending_review` → `published` → `archived` · cabang `rejected`

**Penawaran header (`katalog_penawaran_status`):**  
`draft` → `dibuka` → `evaluasi` → `selesai` | `batal` | `kedaluwarsa`

**Per vendor (`katalog_penawaran_vendor_status`):**  
`diundang` → `ditawarkan` → `revisi` → `terpilih` | `tidak_terpilih` | `ditolak_vendor` | `tidak_menjawab`

**Kontrak katalog (`katalog_kontrak_status`):**  
`draft` → `aktif` → `selesai` | `batal`  
Kolom `katalog_kontrak_sumber`: `langsung` | `penawaran`

---

## 4. Model data (DDL usulan)

Skrip usulan: `347_create_katalog_tables.sql` (+ registrasi modul terpisah per gelombang).

| Tabel | Fungsi |
|-------|--------|
| `katalog_item` | Header item vendor: `katalog_item_id`, `tenant_id`, `vendor_id`, `item_id` (nullable → `md_item`), `katalog_item_kode`, `katalog_item_nama`, `katalog_item_uraian`, `katalog_item_satuan`, `katalog_item_harga`, `katalog_item_mata_uang`, `katalog_item_min_order`, `katalog_item_lead_time_hari`, `katalog_item_kategori`, `katalog_item_status`, `katalog_item_published_at`, audit |
| `katalog_item_dokumen` | Lampiran/gambar: nama, mime, path storage, urut, jenis (`gambar`/`brosur`/`lain`) |
| `katalog_item_riwayat` | Jejak status + catatan |
| `katalog_penawaran` | Header RFQ multi-vendor: pembeli, status, nomor, tanggal butuh, catatan, audit |
| `katalog_penawaran_item` | Kebutuhan barang/jasa (boleh tanpa `katalog_item_id` jika spek bebas) |
| `katalog_penawaran_vendor` | Undangan per vendor + status jawaban + total tawar |
| `katalog_penawaran_vendor_item` | Harga/qty per item per vendor |
| `katalog_penawaran_riwayat` | Jejak nego / keputusan |
| `katalog_kontrak` | Header: nomor, sumber `langsung`\|`penawaran`, `katalog_penawaran_id` nullable, `vendor_id`, nilai, status — **tanpa** FK wajib ke `contract` |
| `katalog_kontrak_item` | Snapshot baris kontrak |
| `katalog_kontrak_dokumen` | Lampiran kontrak |

Indeks: `(tenant_id, vendor_id, status)`, full-text/ILIKE nama+kode untuk marketplace, unique kode per vendor+tenant bila dipakai.

**Bukan** memakai tabel `penawaran` / `bidding_*` tender — namespace `katalog_*` agar tidak bentrok.

---

## 5. `_shared` & isolasi

| File (usulan) | Isi |
|---------------|-----|
| `apps/mod/_shared/eprocKatalogHelpers.ts` | Whitelist sort, format kode, matriks status boleh-ubah |
| `apps/mod/_shared/eprocKatalogService.ts` | List/get/mutate item, penawaran, kontrak; own-data vendor; publish rules |
| `apps/mod/_shared/eprocKatalogFormRules.ts` | Validasi murni (boleh di folder modul-edit bila hanya 1 konsumen) |

Handler tiap `module_id` tipis: `authorize` → panggil service.

---

## 6. RBAC (usulan)

| Group | Hak ringkas |
|-------|-------------|
| `developer` | Semua action semua modul cluster |
| `vendor` | `vendor-katalog*`, `vendor-katalog-penawaran`, `vendor-katalog-kontrak` (own-data) |
| `unit-pemohon` | Marketplace; buat penawaran/beli langsung; baca kontrak sendiri |
| `tim-pengadaan` | Marketplace + **`katalog-review`** (setuju/tolak) + penawaran/kontrak tenant |
| `admin-sistem` / `admin-master-data` | Flag + baca penuh (opsional) |

Registrasi: `fw_modules` → `fw_actions` (minimal `data_list` per modul list) → `fw_group_has_*`.  
Grant grup `vendor` untuk cluster ini di skrip `347`/`356`/`357`/`358` dan diulang idempotent di `423` (section terpisah dari Portal Vendor).

---

## 7. UI / UX

| Layar | Acuan |
|-------|--------|
| List vendor-katalog / penawaran / kontrak | Rule **25** (`plan` / `request`): filter, summary opsional, DataTable lazy, status tag |
| Marketplace | Varian **grid kartu produk** (bukan wajib tabel padat): cari, kategori, harga, vendor; tetap token `--drc-*` / CSS modul |
| Form item | Rule **26** `vendor-katalog-edit` (bagian Info, Harga & SLA, Dokumen + dropzone) |
| Detail | Rule **28** `-view` + preview dokumen |
| Dialog | Sub-isian kecil / konfirmasi publish — `AppFormDialog` / `AppModalDialog` |

Composable: `useVendorKatalogEdit`, `useVendorKatalogView`, `useKatalogMarketplaceView`, `useKatalogPenawaranView`, `useKatalogKontrakView`.

Event window (pola request): `fw:katalog-item-saved`, `fw:katalog-penawaran-updated`, `fw:katalog-kontrak-saved`.

---

## 8. option/action (ringkas per gelombang)

### Gelombang A — katalog item

| action_id | Modul | Keterangan |
|-----------|--------|------------|
| `data_list` / `item_list` | vendor-katalog | Paginasi + summary status |
| `item_get` | vendor-katalog-view | Detail + dokumen + riwayat |
| `item_insert` / `item_update` | vendor-katalog-edit | Draft/simpan |
| `item_submit` / `item_publish` / `item_archive` | view/list | Transisi status |
| `item_dokumen_upload` / `item_dokumen_delete` | edit/view | Storage |
| `data_list` / `item_browse` | katalog-marketplace | Hanya `published` + filter tenant |
| `item_get` | katalog-marketplace-view | Detail publik-tenant (tanpa data draft vendor lain) |

### Gelombang B — penawaran

| action_id | Modul | Keterangan |
|-----------|--------|------------|
| `penawaran_list` / `penawaran_get` | katalog-penawaran* | Filter peran (pembeli vs vendor) |
| `penawaran_create` | marketplace-view / penawaran | Dari keranjang/item |
| `penawaran_vendor_respond` | penawaran-view | Harga / tolak |
| `penawaran_buyer_decide` | penawaran-view | Terima / tolak / minta revisi |
| `penawaran_cancel` | keduanya | Batal beralasan |

### Gelombang C — kontrak katalog

| action_id | Modul | Keterangan |
|-----------|--------|------------|
| `kontrak_list` / `kontrak_get` | katalog-kontrak* | |
| `kontrak_create_from_penawaran` | penawaran-view / kontrak | Setelah diterima |
| `kontrak_activate` / `kontrak_complete` / `kontrak_cancel` | view | |
| `kontrak_bridge_contract` | fase 2 | Buat/tautan `contract` |

Semua mutasi sensitif: `log=1` + `writeAudit` + notifikasi inbox/email bila pola existing tersedia.

---

## 9. Batas tanggung jawab

| Termasuk | Tidak termasuk (fase 1) |
|----------|-------------------------|
| CRUD katalog vendor, marketplace browse, RFQ/penawaran, kontrak katalog ringan | Mesin tahap `paket`, bidding, evaluasi HEA/MPV, reverse auction |
| Snapshot harga & dokumen | Stok inventory / gudang |
| Own-data vendor + RBAC tenant | Portal publik tanpa login (bisa fase 3) |
| Flag `katalog_enabled` | TTE wajib, pembayaran termin penuh (pakai CM bila bridge) |

Hubungan:

| Modul | Hubungan |
|-------|----------|
| `vendor` / `vendor_user` | Syarat vendor aktif; resolve own-data |
| `md_item` | FK opsional referensi |
| `master-jenis-pengadaan` / kategori | Filter/label (baca tabel) |
| `contract*` | Bridge opsional fase 2 |
| `fw-notifikasi` / inbox | Event publish, penawaran, keputusan, kontrak |
| `inventory` / `request` / `paket` | **Tidak** digabung |

---

## 10. Tasks implementasi (checkbox)

### Task 0 — Keputusan + menu stub

- [x] **Step 1:** Keputusan terkunci (§1) — review modul terpisah, multi-vendor, kontrak mandiri, beli+RFQ, menu `016;E-Katalog`.
- [x] **Step 2:** Skrip `347_insert_katalog_menu_modules.sql` + stub `apps/mod/*` + SPEC ringkas.
- [x] **Step 3:** Update `docs/plans/00-overview.md` — baris peta modul + ketergantungan ke plan 22.
- [x] **Step 4:** Eksekusi SQL `347` (2026-10-26) → `integra_app` / schema `eproc`; login ulang.

### Task 1 — SPEC + DDL domain

**Files:**
- Create: SPEC/CHANGELOG per `module_id` cluster
- Create: `docs/database/script/355_create_katalog_tables.sql`
- Create: `docs/database/script/356_insert_katalog_wave_a_modules.sql`

- [x] **Step 1:** SPEC stub + plan keputusan terkunci.
- [x] **Step 2:** DDL `katalog_*` (355) + registrasi wave A (356) — **dieksekusi** 2026-10-26 (`integra_app` / `eproc`).
- [x] **Step 3:** Seed contoh — skrip `359_seed_katalog_sample_items.sql` dieksekusi 2026-10-26 (4 baris).
- [x] Flag `katalog_enabled` di `eprocFlags` (default `true`) + enforce di `eprocKatalogService` + toggle config-engine.

### Task 2 — Gelombang A (vendor + marketplace + review)

**Files:** `_shared/eprocKatalog*`, modul list/edit/view/marketplace/review, composable `useVendorKatalog*`, `useKatalogMarketplaceView`.

- [x] **Step 1:** Service list/get/insert/update/submit/review/browse/beli-langsung + own-data.
- [x] **Step 2:** UI vendor list/edit/view + unggah/hapus dokumen item (`katalogFileStorage`, `item_dokumen_*`, skrip `360`).
- [x] **Step 3:** UI marketplace browse (kartu) + detail + beli langsung.
- [x] **Step 4:** UI `katalog-review` setuju/tolak/kembalikan.
- [x] **Step 5:** Eksekusi SQL 355+356 (2026-10-26); pastikan `npm run server:build` + login ulang bila API belum rebuild.

### Task 3 — Gelombang B (penawaran)

**Files:**
- Create/update: `apps/mod/katalog-penawaran/*`, `katalog-penawaran-view/*`, `vendor-katalog-penawaran/*`
- Create: skrip `357_insert_katalog_wave_b_modules.sql`
- Extend: `eprocKatalogService` / `eprocKatalogHelpers` (create/respond/decide/cancel)

- [x] **Step 1:** SPEC action (notifikasi inbox opsional menyusul).
- [x] **Step 2:** Handler + matriks status ditegakkan server.
- [x] **Step 3:** UI inbox penawaran (pembeli & vendor) + detail keputusan.
- [x] **Step 4:** Dari marketplace-view → create penawaran.
- [x] **Step 5:** Eksekusi SQL `357` (2026-10-26); login ulang + `npm run server:build` bila API belum rebuild.

### Task 4 — Gelombang C (kontrak katalog)

**Files:**
- Update: `apps/mod/katalog-kontrak/*`, `katalog-kontrak-view/*`, `vendor-katalog-kontrak/*`
- Create: skrip `358_insert_katalog_wave_c_modules.sql`

- [x] **Step 1:** Auto-create dari penawaran diterima / beli langsung (advisory lock nomor).
- [x] **Step 2:** UI list/detail + unggah/hapus dokumen kontrak (`kontrak_dokumen_*`, skrip `361`).
- [ ] **Step 3:** (Fase 2) `kontrak_bridge_contract` → cluster CM bila diputuskan.
- [x] **Step 4:** Eksekusi SQL `358` (2026-10-26); login ulang bila perlu.

### Task 5 — Verifikasi

- [x] Vendor A tidak melihat/mengubah item vendor B — enforced own-data `requireActiveVendor` + filter `vendor_id` di service.
- [x] Item draft tidak muncul di marketplace — `katalogItemBrowse` filter `published` saja.
- [x] RBAC per action di handler (`authorize`) — grant developer/vendor/pembeli di skrip 347–358.
- [x] Flag `katalog_enabled=false` menolak akses service dengan `KATALOG_MSG.DISABLED`.
- [x] Update CHANGELOG modul gelombang + baris overview (2026-10-26).
- [ ] Smoke manual: login ulang, browse seed, alur RFQ → kontrak (opsional QA).

---

## 11. Urutan ketergantungan

```text
05 vendor (active + vendor_user)
        ↓
03 md_item (opsional FK)
        ↓
22 Task 1 DDL + flags
        ↓
   ┌────┴────┐
Task 2 vendor-katalog     Task 2 katalog-marketplace
   └────┬────┘
        ↓
   Task 3 katalog-penawaran
        ↓
   Task 4 katalog-kontrak ──(opsional)──→ 21 contract*
```

---

## 12. Estimasi gelombang rilis

| Gelombang | Isi | Perkiraan |
|-----------|-----|-----------|
| **A** | Item + marketplace browse | MVP e-katalog |
| **B** | Penawaran / RFQ | Inti transaksi |
| **C** | Kontrak katalog (+ bridge CM) | Penutup alur |

---

## Dokumen terkait

- `docs/plans/00-overview.md` — tambah entri plan 22 setelah Task 0
- `docs/plans/05-vendor.md` — prasyarat own-data
- `docs/plans/21-contract-management.md` — bridge opsional
- Rule UI: `25`, `26`, `28`; isolasi: `01-core` §1
- Skill: `eproc-module-spec`, `domain-product-template`, `fw-integra-development`, `primevue-development`
