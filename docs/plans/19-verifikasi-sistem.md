# 19 — Verifikasi Ujung-ke-Ujung

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Membuktikan jalur MVP berjalan di satu tenant: vendor terverifikasi → usulan approved → paket → aanwijzing → 1 ronde bidding harga → evaluasi `lowest_price` → penetapan → PO/SPK → BAST → dashboard menampilkan angka.

**Architecture:** Bukan modul baru. Checklist manual + `npm run typecheck` / `npm run test` / `npm run verify:modules`.

**Tech Stack:** Aplikasi yang sudah di-bootstrap (`npm run db:init` hanya jika user minta).

## Global Constraints

`00-overview.md`. Jangan klaim selesai tanpa bukti perintah di bawah. Jangan eksekusi SQL ke DB tanpa konfirmasi user.

---

### Task 1: Verifikasi teknis

- [x] **Step 1:** `npm run typecheck` — PASS (`tsc --noEmit`, 2026-09-07).
- [x] **Step 2:** `npm run test` — PASS (4 tes FW API/shared). Tambahan: 133 tes helper domain + `_shared` PASS.
- [x] **Step 3:** `npm run server:build` — PASS. Artefak domain di `artifact/mod/{module_id}/` **tanpa** prefiks `eproc-` (13 modul domain + FW).
- [x] **Step 4:** `npm run verify:module-isolation` PASS (281 file / 43 folder). `npm run verify:modules` — dist OK 42 modul (smoke `node` di bash Git mungkin PATH-missing; artefak tetap ada).

### Task 2: Verifikasi fungsional MVP (setelah user apply SQL)

Siapkan user per group plan 02. Lalu:

**Otomatis (2026-09-07):**
- [x] **Step 9 (sebagian):** 13 modul domain + `_shared` punya `SPEC.md` + `CHANGELOG.md`; Vue domain tidak memanggil `module('modul-lain')` literal; 13 `module_id` terdaftar di `eproc.fw_modules`.
- [ ] **Step 1–8:** **Belum** — tabel transaksi masih kosong (`paket`/`vendor`/`usulan`/`kontrak`/`approval_tugas` = 0). Perlu walkthrough UI / seed happy-path di tenant.

Checklist manual (jalankan user):

- [ ] **Step 1:** Admin isi `config-engine` (default flags MVP).
- [ ] **Step 2:** Admin master: 1 metode + tahap (aanwijzing, bidding, evaluasi, penetapan, po-spk, agreement, bast) + 1 jenis pengadaan + profil `lowest_price`.
- [ ] **Step 3:** Registrasi 2 vendor → verify `drt_simple` → `active`.
- [ ] **Step 4:** Unit pemohon buat usulan → submit → approver setujui.
- [ ] **Step 5:** Tim pengadaan `paket.insert` + publish + buka tahap berurutan.
- [ ] **Step 6:** Vendor apply/undangan → aanwijzing presensi → submit 1 ronde harga → tutup ronde.
- [ ] **Step 7:** Hitung evaluasi → tetapkan pemenang → buat kontrak pola B → BAST approve.
- [ ] **Step 8:** Dashboard & laporan menampilkan paket selesai; `audit_log` / `fw_log_activity` terisi pada aksi `log=1`.
- [x] **Step 9:** Cek negatif (otomatis): Vue tidak memanggil `module_id` lain; setiap modul domain punya SPEC + CHANGELOG. *(Own-data vendor A≠B — uji manual saat ada 2 vendor.)*

### Task 3: Gap Fase 2/3

- [x] Catat di `docs/modules/_shared/CHANGELOG.md` (2026-09-07). Fase 2 domain (prakondisi, OTP, formula HEA/MPV/FPPMKL, sanggah, kontrak A/C + Kick Off) **sudah diimplementasi**; sisa Fase 3: inventory, customer, lelang, TTE, blast vendor, Excel/PDF.

Jangan kerjakan Fase 3 di sesi verifikasi MVP kecuali user meminta.
