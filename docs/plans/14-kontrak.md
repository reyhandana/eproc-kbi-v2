# 14 — Modul `kontrak`

> **Retired (2026-10-24).** Penutupan pengadaan ada di **`contract-closure`** (SPEC `docs/modules/contract-closure/SPEC.md`). Kode `apps/mod/kontrak/` sudah dihapus. Cabut registrasi DB: `docs/database/script/292_retire_kontrak_module.sql` (**sudah dieksekusi**). BAST tetap `contract-bast`. Teks di bawah adalah rencana historis.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Objek kontrak tunggal. MVP: pola B `po_spk_agreement_bast`. Pola A legal handoff & pola C SPK sederhana = Fase 2. BAST = Inti.

**Architecture:** Satu `kontrak` per paket menang. Versioning `kontrak_versi`. BAST approval group `pemeriksa-bast`.

**Tech Stack:** Vue, Knex, `eprocApproval`.

## Global Constraints

`00-overview.md`. FSD-7. Flag `contract_closure_pattern`. TTE = Fase 2 stub.

---

### Task 1: SPEC + DDL + modul

**Files:**
- Create: `docs/modules/kontrak/SPEC.md`
- Create: `docs/modules/kontrak/CHANGELOG.md`
- Create: `docs/database/script/053_create_kontrak_tables.sql`
- Create: `docs/database/script/054_insert_kontrak_module.sql`
- Create: `apps/mod/kontrak/kontrak.ts`
- Create: `apps/mod/kontrak/kontrak.vue`

**Interfaces:**
- Tabel: `kontrak`, `kontrak_versi`, `kontrak_legal`, `po_spk`, `agreement`, `bast`, `kick_off`.
- Action MVP: `kontrak_list/get/insert`, `po_spk_upsert`, `agreement_upsert`, `bast_submit`, `bast_approve`, `kontrak_versi_add`.
- Fase 2: `kontrak_handoff_legal`, `kontrak_return_legal`, `kick_off_*`.

- [ ] **Step 1:** SPEC tiga pola; MVP implement pola B end-to-end.
- [ ] **Step 2:** SQL + RBAC `tim-pengadaan`, `legal`, `pemeriksa-bast`, `developer`.
- [ ] **Step 3:** `kontrak.insert` hanya jika ada `penetapan` ditetapkan; salin `vendor_id` pemenang + nilai.
- [ ] **Step 4:** ToP di `po_spk_termin` JSONB; hak ubah ToP dibatasi group (config).
- [ ] **Step 5:** BAST approve/reject; `log=1`.
- [ ] **Step 6:** Reminder jatuh tempo: job sederhana opsional (`script/` atau cron FW bila ada); minimal daftar kontrak filter jatuh tempo di UI.
- [ ] **Step 7:** Build + changelog.

### Hubungan modul

- Baca `penetapan`, `paket`.
- Kinerja vendor (plan 05) setelah BAST approved.
