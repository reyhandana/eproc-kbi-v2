# 19 — Verifikasi Ujung-ke-Ujung

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Membuktikan jalur MVP berjalan di satu tenant: vendor terverifikasi → usulan approved → paket → aanwijzing → 1 ronde bidding harga → evaluasi `lowest_price` → penetapan → PO/SPK → BAST → dashboard menampilkan angka.

**Architecture:** Bukan modul baru. Checklist manual + `npm run typecheck` / `npm run test` / `npm run verify:modules`.

**Tech Stack:** Aplikasi yang sudah di-bootstrap (`npm run db:init` hanya jika user minta).

## Global Constraints

`00-overview.md`. Jangan klaim selesai tanpa bukti perintah di bawah. Jangan eksekusi SQL ke DB tanpa konfirmasi user.

---

### Task 1: Verifikasi teknis

- [ ] **Step 1:** `npm run typecheck` — Expected: PASS.
- [ ] **Step 2:** `npm run test` — Expected: PASS (tes FW existing tidak pecah).
- [ ] **Step 3:** `npm run server:build` — Expected: artefak `eproc-*` di `artifact/mod/`.
- [ ] **Step 4:** `npm run verify:modules` bila skrip mengenali modul baru.

### Task 2: Verifikasi fungsional MVP (setelah user apply SQL)

Siapkan user per group plan 02. Lalu:

- [ ] **Step 1:** Admin isi `eproc-config-engine` (default flags MVP).
- [ ] **Step 2:** Admin master: 1 metode + tahap (aanwijzing, bidding, evaluasi, penetapan, po-spk, agreement, bast) + 1 jenis pengadaan + profil `lowest_price`.
- [ ] **Step 3:** Registrasi 2 vendor → verify `drt_simple` → `active`.
- [ ] **Step 4:** Unit pemohon buat usulan → submit → approver setujui.
- [ ] **Step 5:** Tim pengadaan `paket.insert` + publish + buka tahap berurutan.
- [ ] **Step 6:** Vendor apply/undangan → aanwijzing presensi → submit 1 ronde harga → tutup ronde.
- [ ] **Step 7:** Hitung evaluasi → tetapkan pemenang → buat kontrak pola B → BAST approve.
- [ ] **Step 8:** Dashboard & laporan menampilkan paket selesai; `audit_log` / `fw_log_activity` terisi pada aksi `log=1`.
- [ ] **Step 9:** Cek negatif: vendor A tidak lihat data vendor B; Vue tidak memanggil `module_id` lain; setiap `apps/mod/eproc-*/` punya `docs/modules/.../SPEC.md` + `CHANGELOG.md`.

### Task 3: Gap Fase 2/3

Catat di `docs/modules/_shared/CHANGELOG.md` atau issue internal: prakondisi, OTP publik, HEA/MPV/FPPMKL, lelang, inventory, customer, TTE.

Jangan kerjakan Fase 3 di sesi verifikasi MVP kecuali user meminta.
