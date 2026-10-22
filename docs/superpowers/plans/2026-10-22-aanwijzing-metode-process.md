# Aanwijzing metode + bahan + process Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Field setup per metode (link online, lokasi+Maps offline), unggah bahan di setup, dan modul `stage-aanwijzing-process` (bahan + peserta + forum live-poll) untuk E-Aanwijzing.

**Architecture:** Perluas tabel `aanwijzing` (`aanwijzing_link`, `aanwijzing_map_url`); bahan reuse `aanwijzing_berkas` jenis `materi`. Setup di `stage-aanwijzing-edit`; ruang kerja di modul baru `stage-aanwijzing-process` yang memanggil service `_shared` (get/tanya/jawab/berkas). Kertas kerja menampilkan field + tombol buka process. Room v1 = workspace + poll forum (bukan WebRTC).

**Tech Stack:** FW-Integra (Vue 3 + PrimeVue, Fastify/Knex/Postgres), `AppFileDropzone`, pola poll seperti `reverse-auction`, RBAC `fw_actions`.

**Spec:** `docs/superpowers/specs/2026-10-22-aanwijzing-metode-process-design.md`

## Global Constraints

- Isolasi modul: Vue hanya `module(MODULE_ID_sendiri, …)`; service domain di `_shared/eprocAanwijzing*`.
- `module_id` tanpa prefiks `eproc-`.
- SQL SSOT di `docs/database/script/`; eksekusi hanya setelah konfirmasi user (target host/db/schema + nama skrip).
- Pesan error user-facing (`fwUserFacingErrors` / `formatUserFacingError`).
- SPEC + CHANGELOG wajib untuk modul yang berubah/baru (`22_addon_eproc-module-spec`).
- Prasyarat: `236_aanwijzing_batal_riwayat.sql` sudah di-apply (atau apply dulu dalam Task 0).
- Room v1: **tanpa** video WebRTC; chat = forum `aanwijzing_tanya_jawab` + poll.

## File map

| Path | Peran |
|------|--------|
| `docs/database/script/237_aanwijzing_link_map.sql` | Kolom `aanwijzing_link`, `aanwijzing_map_url` |
| `docs/database/script/238_insert_stage-aanwijzing-process_module.sql` | Modul + actions + grant |
| `apps/mod/_shared/eprocAanwijzingHelpers.ts` | Validasi link/map per metode; pesan |
| `apps/mod/_shared/eprocAanwijzingService.ts` | Upsert field baru; get ringkas bahan; process bundle |
| `apps/mod/_shared/eprocAanwijzingStageConfig.js` | Label/hint field per metode |
| `apps/mod/stage-aanwijzing-edit/**` | Form field + dropzone bahan + API upload |
| `apps/mod/stage-aanwijzing-process/**` | Modul process (baru) |
| `apps/web/.../useStageAanwijzingProcess.js` | Buka tab process |
| `apps/mod/procurement-process/components/stages/AanwijzingStage.vue` | Tampil link/map/bahan; tombol process |
| `apps/mod/procurement-process/process-service.ts` | `aanwijzingRingkas` expose link/map/bahan |
| `docs/modules/{stage-aanwijzing-edit,stage-aanwijzing-process,procurement-process,aanwijzing}/` | SPEC/CHANGELOG |

---

### Task 0: Prasyarat SQL 236

**Files:**
- Verify/apply: `docs/database/script/236_aanwijzing_batal_riwayat.sql`

- [ ] **Step 1:** Tanya user konfirmasi target (`DB_HOST`/`DB_DATABASE`/`DB_PG_SCHEMA` dari `apps/api/.env`) + skrip 236.
- [ ] **Step 2:** Setelah “ya”, jalankan `bash ./script/run-pg-sql.sh docs/database/script/236_aanwijzing_batal_riwayat.sql`.
- [ ] **Step 3:** Verifikasi: unique `uq_aanwijzing_tahap_aktif` ada; kolom `dibatalkan_*` ada; action `aanwijzing_batal` terdaftar.

---

### Task 1: DDL link + map URL

**Files:**
- Create: `docs/database/script/237_aanwijzing_link_map.sql`
- Modify: `apps/mod/_shared/eprocAanwijzingHelpers.ts`
- Test: `apps/mod/_shared/eprocAanwijzingHelpers.test.ts`

**Interfaces:**
- Produces: kolom DB; helper `normalizeAanwijzingAkses(metode, { lokasi, link, map_url })` → objek tersimpan + error user-facing bila online tanpa link.

- [ ] **Step 1:** Tulis tes: online tanpa link → throw pesan; offline simpan lokasi+map; hybrid boleh kosong link/map.
- [ ] **Step 2:** Implement helper + konstanta pesan di `AANWIJZING_MSG`.
- [ ] **Step 3:** Skrip 237: `ADD COLUMN IF NOT EXISTS aanwijzing_link text`, `aanwijzing_map_url text` (schema dari `DB_PG_SCHEMA` / pola DO $$ seperti 236).
- [ ] **Step 4:** Minta konfirmasi user → apply 237.
- [ ] **Step 5:** Commit: `feat(aanwijzing): add link and map_url columns`

---

### Task 2: Persist & baca field di service

**Files:**
- Modify: `apps/mod/_shared/eprocAanwijzingService.ts` (`aanwijzingUpsert`, `mapMeetingBrief`, `aanwijzingGet`, list select)
- Modify: `apps/mod/procurement-process/process-service.ts` (`aanwijzingRingkas`)

**Interfaces:**
- Consumes: helper Task 1
- Produces: API meeting berisi `link`, `map_url`, `lokasi`; upsert menulis kolom baru

- [ ] **Step 1:** Update `mapMeetingBrief` + select columns (`aanwijzing_link`, `aanwijzing_map_url`).
- [ ] **Step 2:** `aanwijzingUpsert` panggil normalizer; simpan ketiga field.
- [ ] **Step 3:** `aanwijzingRingkas` expose `link` / `map_url` + daftar `bahan` (jenis `materi`) untuk meeting aktif.
- [ ] **Step 4:** Jalankan tes helper + typecheck terkait bila ada.
- [ ] **Step 5:** Commit: `feat(aanwijzing): persist link and map_url on upsert`

---

### Task 3: Form setup — field per metode + unggah bahan

**Files:**
- Modify: `apps/mod/stage-aanwijzing-edit/components/AanwijzingEditForm.vue`
- Modify: `apps/mod/stage-aanwijzing-edit/stage-aanwijzing-edit.vue` (+ css)
- Modify: `apps/mod/stage-aanwijzing-edit/stage-aanwijzing-edit.ts` / `aanwijzing-edit-service.ts` — action upload/delete berkas bila belum ada
- Modify: `apps/mod/_shared/eprocAanwijzingStageConfig.js` — hint label
- SQL (bila belum): grant `aanwijzing_berkas_upload` / `delete` ke `stage-aanwijzing-edit` di skrip 237 atau 238-addon

**Interfaces:**
- Consumes: upsert + `berkasUpload`/`berkasDelete` shared
- Produces: form `link`, `map_url`, `lokasi`; setelah save pertama, dropzone unggah `jenis=materi`

- [ ] **Step 1:** Form: tampilkan field kondisional (online→Link; offline→Lokasi+Map URL; hybrid→pesan process).
- [ ] **Step 2:** `toPayload` kirim `aanwijzing_link`, `aanwijzing_map_url`, `aanwijzing_lokasi`.
- [ ] **Step 3:** Setelah meeting ada `aanwijzing_id`, panel **Bahan** dengan `AppFileDropzone` → `module(MODULE_ID, 'aanwijzing', 'berkas_upload', { jenis: 'materi', … })` (+ daftar/hapus).
- [ ] **Step 4:** Daftarkan action upload/delete di handler `stage-aanwijzing-edit` + SQL grant idempoten.
- [ ] **Step 5:** Update SPEC/CHANGELOG `stage-aanwijzing-edit`.
- [ ] **Step 6:** Commit: `feat(stage-aanwijzing-edit): metode fields and materi upload`

---

### Task 4: Modul `stage-aanwijzing-process` (scaffold + get)

**Files:**
- Create: `apps/mod/stage-aanwijzing-process/stage-aanwijzing-process.ts`
- Create: `apps/mod/stage-aanwijzing-process/stage-aanwijzing-process.vue`
- Create: `apps/mod/stage-aanwijzing-process/stage-aanwijzing-process.css`
- Create: `apps/mod/stage-aanwijzing-process/process-service.ts` (tipis: bungkus get)
- Create: `docs/database/script/238_insert_stage-aanwijzing-process_module.sql`
- Create: `docs/modules/stage-aanwijzing-process/SPEC.md` + `CHANGELOG.md`
- Create: `apps/web/resources/js/composables/useStageAanwijzingProcess.js`

**Interfaces:**
- Produces: `proses_get` → `{ paket, tahap, aanwijzing, bahan[], hadir[], forum[] }` (reuse query get)
- Actions minimal: `data_list`, `proses_get`, plus tanya/jawab/berkas_list yang dibutuhkan UI (mirror `aanwijzing_*` yang dipakai)

- [ ] **Step 1:** Skrip 238: `fw_modules` + actions + `fw_group_has_*` untuk `developer`, `tim-pengadaan`, `vendor` (read/tanya sesuai matriks).
- [ ] **Step 2:** Handler dispatch → shared get + filter bahan `materi`.
- [ ] **Step 3:** Vue shell: header (judul paket, metode, jadwal) + loading/error `AppPageAlert`.
- [ ] **Step 4:** Composable `openStageAanwijzingProcess({ paket_id, paket_tahap_id, … })` buka tab (`openModule(..., false, payload, true)`).
- [ ] **Step 5:** Konfirmasi user → apply SQL 238.
- [ ] **Step 6:** Commit: `feat(stage-aanwijzing-process): scaffold module and proses_get`

---

### Task 5: UI process — bahan, peserta, forum + poll

**Files:**
- Create: `apps/mod/stage-aanwijzing-process/components/BahanPanel.vue`
- Create: `apps/mod/stage-aanwijzing-process/components/PesertaPanel.vue`
- Create: `apps/mod/stage-aanwijzing-process/components/ForumPanel.vue`
- Modify: `stage-aanwijzing-process.vue` / `.css` / `.ts` (actions tanya/jawab)

**Interfaces:**
- Consumes: `proses_get`; `aanwijzing_tanya_insert` / `aanwijzing_jawab` (action_id di modul process)
- Produces: UI live: poll `load` tiap 8s bila `aanwijzing_status === 'berlangsung'` dan tab visible (pola `reverse-auction`)

- [ ] **Step 1:** `BahanPanel`: daftar materi (nama, unduh/lihat URL); empty state ramah.
- [ ] **Step 2:** `PesertaPanel`: ringkas hadir dari get (nama + status presensi).
- [ ] **Step 3:** `ForumPanel`: list tanya-jawab; form tanya (vendor/panitia); jawab (panitia, RBAC).
- [ ] **Step 4:** Wiring poll + stop on unmount / tab hidden.
- [ ] **Step 5:** SQL pastikan action tanya/jawab/granted; SPEC update.
- [ ] **Step 6:** Commit: `feat(stage-aanwijzing-process): bahan peserta forum with poll`

---

### Task 6: Wire kertas kerja + ringkasan

**Files:**
- Modify: `apps/mod/procurement-process/components/stages/AanwijzingStage.vue`
- Modify: `apps/mod/procurement-process/procurement-process.css`
- Modify: `docs/modules/procurement-process/SPEC.md` + `CHANGELOG.md`
- Modify: `docs/modules/aanwijzing/SPEC.md` + `CHANGELOG.md` (field baru)

- [ ] **Step 1:** Kartu setup: tampilkan Link (online) atau Lokasi + tombol Maps (offline); hybrid → tombol **Buka E-Aanwijzing**.
- [ ] **Step 2:** List bahan ringkas dari `aanwijzing_ringkas.bahan`.
- [ ] **Step 3:** Update SPEC/CHANGELOG.
- [ ] **Step 4:** Commit: `feat(procurement-process): show metode fields and open process`

---

### Task 7: Verifikasi end-to-end

- [ ] **Step 1:** Offline: isi lokasi + map URL → simpan → ringkas tampil → Buka Maps.
- [ ] **Step 2:** Online: isi link → simpan → tautan klikable.
- [ ] **Step 3:** Hybrid: unggah 2 bahan di setup → buka process → bahan tampil; tanya/jawab + poll.
- [ ] **Step 4:** `npm run test` (helper) + `npm run verify:module-isolation` bila tersedia.
- [ ] **Step 5:** Catat di CHANGELOG bila ada fix saat verifikasi; commit terakhir bila perlu.

---

## Urutan eksekusi SQL (setelah konfirmasi per skrip)

1. `236_aanwijzing_batal_riwayat.sql` (jika belum)
2. `237_aanwijzing_link_map.sql`
3. `238_insert_stage-aanwijzing-process_module.sql` (+ grant berkas di edit bila digabung)

## Catatan implementasi

- Jangan panggil `module('aanwijzing')` dari Vue process/edit — daftarkan action di modul sendiri yang memanggil fungsi shared.
- Setelah batal + buat baru, bahan menempel ke `aanwijzing_id` meeting aktif (riwayat lama tetap di baris lama).
- Restart API / login ulang setelah RBAC SQL.
