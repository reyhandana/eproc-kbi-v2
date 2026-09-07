# 19 — Verifikasi Ujung-ke-Ujung

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Membuktikan jalur MVP berjalan di satu tenant: vendor terverifikasi → usulan approved → paket → aanwijzing → 1 ronde bidding harga → evaluasi `lowest_price` → penetapan → PO/SPK → BAST → dashboard menampilkan angka.

**Architecture:** Bukan modul baru. Checklist manual + `npm run typecheck` / `npm run test` / `npm run verify:modules`.

**Tech Stack:** Aplikasi yang sudah di-bootstrap (`npm run db:init` hanya jika user minta).

## Global Constraints

`00-overview.md`. Jangan klaim selesai tanpa bukti perintah di bawah. Jangan eksekusi SQL ke DB tanpa konfirmasi user.

---

### Task 1: Verifikasi teknis

- [x] **Step 1:** `npm run typecheck` — PASS (`tsc --noEmit`, 2026-09-07 ulang).
- [x] **Step 2:** `npm run test` — PASS (4 tes FW API/shared). Tambahan helper domain + `_shared`: **229/229** PASS (`tsx --test apps/mod/**/*.test.ts`).
- [x] **Step 3:** `npm run server:build` — PASS. Artefak domain di `artifact/mod/{module_id}/` **tanpa** prefiks `eproc-` (16 modul domain + FW).
- [x] **Step 4:** `npm run verify:module-isolation` PASS (299 file / 46 folder). `npm run verify:modules` — dist OK 45 modul; smoke `loadFwNodeModule(dashboard)` + `fw-berita` OK. Cleanup `artifact/mod/node_modules` gagal di Git Bash Windows (`rm: Is a directory`) — bukan kegagalan compile.

### Task 2: Verifikasi fungsional MVP (setelah user apply SQL)

Siapkan user per group plan 02. Lalu:

**Otomatis (2026-09-07, diulang setelah Fase 3):**
- [x] **Step 9:** 16 modul domain (`master-data`, `config-engine`, `vendor`, `rencana`, `prakondisi`, `usulan`, `paket`, `tender`, `bidding`, `evaluasi`, `penetapan`, `kontrak`, `dashboard-procurement`, `laporan`, `inventory`, `customer`) + `_shared` punya `SPEC.md` + `CHANGELOG.md`. Vue domain memakai `module(MODULE_ID, …)` milik folder sendiri. 16 `module_id` terdaftar di `eproc.fw_modules`. 14 grup plan 02 + `admin-gudang` ada. *(Own-data vendor A≠B — uji manual setelah ada 2 akun vendor.)*
- [ ] **Step 1–8 (UI):** belum diklik di browser (butuh login + restart API).
- [x] **Step 1–8 (data):** `075` **sudah apply** (2026-09-07) ke `eproc_app` / schema `eproc`. Bukti hitung: `tenant_config` 1, `metode` `mvp-ebidding` + 7 `metode_tahap`, 2 vendor `active`, 1 usulan `disetujui`, 1 paket `selesai` (Paket ATK MVP Plan 19), 7 tahap `closed`, 1 ronde harga `closed` + 2 submission, 2 `evaluasi_hasil` (rank 1 = 90 jt), 1 penetapan `ditetapkan`, 1 kontrak, 1 BAST `approved`, 2 `audit_log`. KPI yang dibaca dashboard/laporan (`paket_status=selesai`, `vendor_status=active`, `kontrak_nilai`) sudah ada di tenant seed.

Checklist (data 075; UI tetap disarankan):

- [x] **Step 1 (data):** `tenant_config` flags MVP.
- [x] **Step 2 (data):** metode `mvp-ebidding` + jenis + profil `lowest_price`.
- [x] **Step 3 (data):** 2 vendor `active` + verifikasi `drt_simple` approved (tanpa akun login vendor).
- [x] **Step 4 (data):** usulan `disetujui`.
- [x] **Step 5 (data):** paket `selesai` + 7 tahap `closed`.
- [x] **Step 6 (data):** ronde harga closed + 2 submission unsealed.
- [x] **Step 7 (data):** evaluasi `lowest_price` + penetapan `ditetapkan` + kontrak pola B + BAST approved.
- [x] **Step 8 (data):** `audit_log` 2 baris; angka siap dibaca dashboard/laporan. `fw_log_activity` masih 0 sampai ada aksi UI `log=1`.
- [ ] **Step 1–8 (UI):** buka `dashboard-procurement` / `laporan` / `paket` setelah login (meta `tenant_id` sudah diisi seed bila kosong).
- [x] **Step 9:** Cek negatif otomatis (lihat di atas).

### Task 3: Gap Fase 2/3

- [x] Catat di `docs/modules/_shared/CHANGELOG.md` (2026-09-07). Fase 2 + Fase 3 domain **sudah diimplementasi**. SQL `074` + seed `075` **sudah apply**. Sisa di luar fase: Excel/PDF native laporan; TTE penyedia PKI eksternal; walkthrough UI + `fw_log_activity` dari aksi nyata.

Jangan kerjakan Fase 3 di sesi verifikasi MVP kecuali user meminta.
