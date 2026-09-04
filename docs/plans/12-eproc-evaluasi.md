# 12 — Modul `eproc-evaluasi`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Evaluasi administrasi/teknis/biaya + mesin formula pemenang. MVP: `lowest_price` + kerangka `weighted_scoring` (komponen `harga_otomatis`). Formula HEA/MPV/FPPMKL = Fase 2.

**Architecture:** Profil metode dari master (`evaluasi_metode`). Hitung `computeAndSnapshotResults` → `evaluasi_hasil` immutable. Skor manual ditolak untuk komponen `harga_otomatis`.

**Tech Stack:** TypeScript formula plugins di dalam modul ini (`formulas/`), Knex.

## Global Constraints

`00-overview.md`. FSD-5.4.1, Tech Spec §7.3. Total bobot 100. `paket_ubah_evaluasi_metode` hanya sebelum tahap evaluasi (action ada di `eproc-paket`).

---

### Task 1: SPEC + DDL + modul

**Files:**
- Create: `docs/modules/eproc-evaluasi/SPEC.md`
- Create: `docs/modules/eproc-evaluasi/CHANGELOG.md`
- Create: `docs/database/script/049_create_evaluasi_tables.sql`
- Create: `docs/database/script/050_insert_eproc-evaluasi_module.sql`
- Create: `apps/mod/eproc-evaluasi/eproc-evaluasi.ts`
- Create: `apps/mod/eproc-evaluasi/eproc-evaluasi.vue`
- Create: `apps/mod/eproc-evaluasi/formulas/lowestPrice.ts`
- Create: `apps/mod/eproc-evaluasi/formulas/weightedScoring.ts`

**Interfaces:**
- Tabel: `evaluasi_skor`, `evaluasi_hasil`, `mpv`, `fppmkl`, `negosiasi`, `sanggah` (`evaluasi_formula*` sudah di master).
- Rumus harga otomatis: `skor = (harga_min / harga_vendor) * 100`.
- `lowest_price`: ranking naik berdasarkan harga unsealed ronde harga terakhir.
- `weighted_scoring`: `Σ(skor_komponen * bobot/100)`; pass/fail menggugurkan.
- Action: `evaluasi_skor_submit`, `evaluasi_hasil_hitung`, `evaluasi_hasil_get`, `negosiasi_*`; Fase 2: `mpv_*`, `fppmkl_*`, `sanggah_*`.

- [ ] **Step 1:** SPEC rumus + snapshot JSONB `evaluasi_hasil_detail`.
- [ ] **Step 2:** SQL + RBAC `tim-pengadaan`, `tim-pemeriksa`, `approver`, `developer`.
- [ ] **Step 3:** Handler hitung + tolak skor manual pada `harga_otomatis`.
- [ ] **Step 4:** Negosiasi + BA; jika `require_ba_approval` → `startApproval`.
- [ ] **Step 5:** UI matriks skor + hasil ranking.
- [ ] **Step 6:** Build + changelog.

### Hubungan modul

- Baca `bidding_submission`, `paket.evaluasi_metode_id`.
- Ditulis hasil dibaca `eproc-penetapan`.
