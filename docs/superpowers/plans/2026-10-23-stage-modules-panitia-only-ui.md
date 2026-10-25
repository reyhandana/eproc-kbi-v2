# Stage Modules Panitia-Only UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hapus semua cabang UI penyedia dari modul `stage-*` sehingga list/detail bawaan hanya alur panitia; backend tidak diubah.

**Architecture:** Strip Vue saja (pendekatan A). Hapus `isPenyedia`, template `v-else-if="… isPenyedia"`, prop/dialog/handler yang hanya dipakai vendor. Backend `_shared` & RBAC vendor dibiarkan.

**Tech Stack:** Vue 3 `<script setup>`, PrimeVue, modul di `apps/mod/stage-*/`, docs di `docs/modules/`.

**Spec:** `docs/superpowers/specs/2026-10-23-stage-modules-panitia-only-ui-design.md`

## Global Constraints

- Tidak mengubah handler/`_shared` cabang `peran: 'penyedia'`.
- Tidak mencabut RBAC grup `vendor` (pendekatan B — nanti).
- Tidak membuat modul `vendor-*` baru di plan ini.
- Tidak memanggil `module('modul-lain')` dari Vue stage.
- Update SPEC + CHANGELOG setiap modul yang disentuh (`22_addon_eproc-module-spec`).
- Verifikasi: `rg 'isPenyedia' apps/mod/stage-*/` harus kosong di `.vue` setelah selesai (kecuali dokumen).
- Commit hanya jika user meminta; jangan commit otomatis per task.

---

### Task 1: `stage-bidding` list + detail panitia-only

**Files:**
- Modify: `apps/mod/stage-bidding/components/PenawaranDetailView.vue`
- Modify: `apps/mod/stage-bidding/components/PenawaranListView.vue`
- Modify: `apps/mod/stage-bidding/stage-bidding.vue` (hapus prop `autoOpenKirim` ke detail bila ada)
- Docs: `docs/modules/stage-bidding/SPEC.md`, `CHANGELOG.md`
- Hapus file hanya-vendor di folder stage jika tidak dipakai panitia: `SphFormDialog.vue` (cek import; wizard panitia `SphWizard` tetap)

**Steps:**
- [x] Detail: hapus import `SphFormDialog`; hapus state `dlg`/`dlgError`/`saving`/`opened`; hapus handler `buka`/`kirim`/`uploadDokumen`/`importRincian`/`unduhTemplate` jika hanya vendor; hapus template blok penyedia; hapus `isPenyedia` dari computed status (pakai agregat panitia saja); hapus prop `autoOpenKirim`.
- [x] List: hapus `isPenyedia`; KPI/kolom/aksi/empty selalu panitia; `canAksi` = `penawaran_periksa_get`; header kolom “Penyedia”; selalu tampilkan kolom HPS.
- [x] Orkestrator: jangan teruskan `autoOpenKirim`.
- [x] Verify: `rg isPenyedia apps/mod/stage-bidding --glob '*.vue'` → no matches.
- [x] SPEC: aktor vendor = “nanti vendor-bidding”; Flow detail = panitia only. CHANGELOG: Changed — UI panitia only.

---

### Task 2: Kualifikasi (`prakualifikasi` + `pascakualifikasi`)

**Files:**
- Modify: `apps/mod/stage-prakualifikasi/components/KualDetailView.vue`, `KualListView.vue`, orkestrator bila prop auto-open vendor
- Modify: `apps/mod/stage-pascakualifikasi/components/KualDetailView.vue`, `KualListView.vue` (pola sama)
- Docs: `docs/modules/stage-prakualifikasi/*`, `docs/modules/stage-pascakualifikasi/*`

**Steps:**
- [x] Detail: hapus blok template penyedia (hasil saya / unggah dokumen); hapus dialog unggah vendor jika hanya untuk penyedia; tombol “Atur Penilaian” tanpa `!isPenyedia`.
- [x] List: aksi selalu “Atur penilaian”; kolom “Penyedia”; empty panitia.
- [x] Verify `isPenyedia` kosong di kedua folder.
- [x] SPEC + CHANGELOG.

---

### Task 3: `stage-masa-sanggah`

**Files:**
- Modify: `apps/mod/stage-masa-sanggah/components/MasaDetailView.vue`, `MasaListView.vue`
- Hapus/biarkan: `SanggahFormDialog` / `SanggahDokumenDialog` jika hanya vendor — hapus import+pemakaian dari detail; file boleh dihapus jika tidak diimpor lagi
- Docs: `docs/modules/stage-masa-sanggah/*`

**Steps:**
- [x] Detail: hanya blok panitia; hapus `vendor` reactive + `ajukan`/`unggah`/`hapus` dokumen penyedia; hapus prop `autoOpenCatat` bila hanya vendor.
- [x] List: aksi “Catat sanggah”; copy panitia.
- [x] Verify + docs.

---

### Task 4: `stage-reverse-auction`

**Files:**
- Modify: `apps/mod/stage-reverse-auction/components/LelangDetailView.vue`, `LelangListView.vue`
- Docs: `docs/modules/stage-reverse-auction/*`

**Steps:**
- [x] Detail: hapus form bid penyedia; leaderboard selalu tampil kolom waktu untuk panitia; nama peserta tidak disamarkan.
- [x] List: aksi “Atur lelang”; kolom Bid agregat.
- [x] Verify + docs.

---

### Task 5: List `stage-beauty-contest` + `stage-aanwijzing`

**Files:**
- Modify: `apps/mod/stage-beauty-contest/components/BcListView.vue`
- Modify: `apps/mod/stage-aanwijzing/components/AanwijzingListView.vue`
- Docs: masing-masing modul

**Steps:**
- [x] Hapus cabang `isPenyedia` di list (empty, aksi kebab, tombol kehadiran/presensi vendor, dll.). Aksi yang `!isPenyedia` menjadi default.
- [x] Jangan ubah `stage-*-process` / `*-view` kecuali ada cabang UI penyedia di list di atas.
- [x] Verify + docs.

---

### Task 6: Sisa `stage-pemasukan-penawaran` + verifikasi global

**Files:**
- Inspect / remove leftover under `apps/mod/stage-pemasukan-penawaran/` if present (already renamed to stage-bidding)
- Docs: pastikan tidak merujuk UI dual di stage yang sudah dibersihkan

**Steps:**
- [x] Folder `stage-pemasukan-penawaran` sudah terhapus di working tree (rename → stage-bidding).
- [x] Global verify: `isPenyedia` kosong di Vue stage aktif (bidding, kualifikasi, sanggah, lelang, BC, aanwijzing).
- [x] Spek design status = Implemented.

---

## Spec coverage check

| Spec item | Task |
|-----------|------|
| Strip Vue isPenyedia semua stage dual | 1–5 |
| Backend tidak diubah | Global |
| Hapus sisa pemasukan-penawaran | 6 |
| SPEC/CHANGELOG | tiap task 1–5 |
| vendor-* di luar scope | Global |
