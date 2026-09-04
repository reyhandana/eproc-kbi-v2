# 08 — Modul `eproc-usulan`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Permintaan/usulan pengadaan → approval → menjadi sumber satu paket (FSD-3). MVP: `request_form=standalone_form`.

**Architecture:** Form usulan + dokumen + tim + vendor undangan. Setelah approved, `eproc-paket` membaca baris usulan (bukan memanggil handler usulan). Surat tertanam = Fase 2.

**Tech Stack:** Vue form + approval inbox, Knex, `eprocApproval`.

## Global Constraints

`00-overview.md`. Satu usulan approved = satu paket. Tidak edit setelah submit kecuali dikembalikan.

---

### Task 1: SPEC + DDL

**Files:**
- Create: `docs/modules/eproc-usulan/SPEC.md`
- Create: `docs/modules/eproc-usulan/CHANGELOG.md`
- Create: `docs/database/script/040_create_usulan_tables.sql`
- Create: `docs/database/script/041_insert_eproc-usulan_module.sql`

**Interfaces:**
- Tabel: `usulan`, `usulan_detail`, `usulan_dokumen`, `usulan_tim`, `usulan_vendor`.
- Status: `draft → dikirim → pending → disetujui | ditolak | dikembalikan`.
- FK nullable: `rencana_item_id`, `prinsip_id`, `anggaran_id`.

- [ ] **Step 1:** SPEC flow + aturan ikatan pagu (`strict`/`loose`/`multiple`).
- [ ] **Step 2:** SQL + RBAC `unit-pemohon`, `approver`, `keu`/`kepatuhan` (lihat tim), `developer`.

### Task 2: Handler + UI

**Files:**
- Create: `apps/mod/eproc-usulan/eproc-usulan.ts`
- Create: `apps/mod/eproc-usulan/eproc-usulan.vue`

**Interfaces:**
- Action: `data_list`, `usulan_list/get/insert/update`, `usulan_submit`, `usulan_tim_sync`, `usulan_vendor_add`.
- `usulan_submit`: kunci edit; `startApproval`; validasi pagu bila `plan_type != none`.
- Tim otomatis: jika HPS ≥ ambang di `tenant_config`, insert anggota `kepatuhan` (`usulan_tim_otomatis=true`).

- [ ] **Step 1:** Handler + validasi metode penunjukan (justifikasi wajib bila flag/metode menuntut).
- [ ] **Step 2:** UI wizard/form + lampiran + pilih vendor (baca tabel `vendor`).
- [ ] **Step 3:** Setelah approve, status `disetujui` — paket dibuat di plan 09 (`paket.insert` baca usulan).
- [ ] **Step 4:** Build + changelog.

### Hubungan modul

| Modul | Hubungan |
|-------|----------|
| `eproc-rencana` | baca/tulis saldo item |
| `eproc-vendor` | baca vendor undangan |
| `eproc-master-data` | baca metode/jenis |
| `eproc-paket` | membaca usulan approved |

**Bukan:** menjalankan tahap tender.
