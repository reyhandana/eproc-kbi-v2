# 22 — E-Katalog (`vendor-katalog` + `katalog-marketplace`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Tulis SPEC + CHANGELOG per `module_id` sebelum kode (skill `eproc-module-spec`).

**Goal:** Modul pluggable **e-katalog**: penyedia mengunggah & mengelola katalog produk/jasa; sisi pembeli (unit/tim pengadaan) menjelajah seperti marketplace; alur **penawaran katalog** → **kontrak katalog** tanpa melewati mesin tahap tender penuh.

**Status dokumen:** Keputusan produk **terkunci** (2026-10-26). Gelombang menu/stub dulu; DDL & UI penuh menyusul. Belum ada FSD/PRD khusus — **Kandidat / Pluggable** di luar alur Inti usulan→paket→tender.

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
| Menu penyedia | **`015;Portal Vendor;…`** (+ inbox penawaran/kontrak vendor) |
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
| `vendor-katalog` | Katalog milik vendor | `015;Portal Vendor` onmenu=1 | `vendor` | menu → A |
| `vendor-katalog-edit` / `-view` | Form / detail item | onmenu=0 | `vendor` | A |
| `vendor-katalog-penawaran` | Inbox penawaran (sisi vendor) | `015;Portal Vendor` onmenu=1 | `vendor` | menu → B |
| `vendor-katalog-kontrak` | Kontrak katalog (sisi vendor) | `015;Portal Vendor` onmenu=1 | `vendor` | menu → C |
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
Setelah grant vendor: pastikan skrip portal vendor (pola `344`/`345`) ikut memasukkan menu e-katalog ke allowlist Portal Vendor.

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
- Create: `docs/modules/vendor-katalog/SPEC.md` + `CHANGELOG.md` (dan SPEC ringkas untuk `-edit`/`-view`)
- Create: `docs/modules/katalog-marketplace/SPEC.md` + `CHANGELOG.md` (+ view)
- Create: `docs/modules/katalog-penawaran/SPEC.md` + `CHANGELOG.md` (+ view)
- Create: `docs/modules/katalog-kontrak/SPEC.md` + `CHANGELOG.md` (+ view)
- Create: `docs/database/script/347_create_katalog_tables.sql`
- Create: flag di skrip config / `eprocFlags` (`katalog_enabled`)

- [ ] **Step 1:** SPEC flow + tabel dibaca/ditulis + action matrix + batas vs tender.
- [ ] **Step 2:** DDL + indeks + FK ke `vendor`, `md_item` (nullable), `fw_users`.
- [ ] **Step 3:** Seed contoh 2–3 item (opsional, skrip terpisah).

### Task 2 — Gelombang A (vendor + marketplace)

**Files:**
- Create: `apps/mod/_shared/eprocKatalogHelpers.ts`, `eprocKatalogService.ts`
- Create: `apps/mod/vendor-katalog/*`, `vendor-katalog-edit/*`, `vendor-katalog-view/*`
- Create: `apps/mod/katalog-marketplace/*`, `katalog-marketplace-view/*`
- Create: `docs/database/script/348_insert_vendor-katalog_modules.sql`
- Create: `docs/database/script/349_insert_katalog-marketplace_modules.sql`
- Create: composable `useVendorKatalog*.js`, `useKatalogMarketplaceView.js`
- Tes: helpers/form-rules

- [ ] **Step 1:** Service list/get/insert/update/publish + own-data.
- [ ] **Step 2:** UI vendor list/edit/view + unggah dokumen.
- [ ] **Step 3:** UI marketplace browse (kartu) + detail + hanya published.
- [ ] **Step 4:** RBAC + allowlist Portal Vendor; `npm run server:build` + typecheck.

### Task 3 — Gelombang B (penawaran)

**Files:**
- Create: `apps/mod/katalog-penawaran/*`, `katalog-penawaran-view/*`
- Create: skrip `350_insert_katalog-penawaran_modules.sql`
- Extend: `eprocKatalogService` (create/respond/decide)

- [ ] **Step 1:** SPEC action + notifikasi.
- [ ] **Step 2:** Handler + matriks status ditegakkan server.
- [ ] **Step 3:** UI inbox penawaran (pembeli & vendor) + detail keputusan.
- [ ] **Step 4:** Dari marketplace-view → create penawaran.

### Task 4 — Gelombang C (kontrak katalog)

**Files:**
- Create: `apps/mod/katalog-kontrak/*`, `katalog-kontrak-view/*` (± edit fase 2)
- Create: skrip `351_insert_katalog-kontrak_modules.sql`

- [ ] **Step 1:** Auto-create dari penawaran diterima (transaksi + advisory lock nomor).
- [ ] **Step 2:** UI list/detail + dokumen.
- [ ] **Step 3:** (Fase 2) `kontrak_bridge_contract` → cluster CM bila diputuskan.

### Task 5 — Verifikasi

- [ ] Vendor A tidak melihat/mengubah item vendor B.
- [ ] Item draft tidak muncul di marketplace.
- [ ] RBAC 403 tanpa hak; 200 dengan hak.
- [ ] Flag `katalog_enabled=false` menolak mutasi dengan pesan ramah.
- [ ] Update CHANGELOG semua modul + baris overview.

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
