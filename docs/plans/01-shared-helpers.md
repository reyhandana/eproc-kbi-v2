# 01 — Shared Helpers & Approval Engine

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Checkbox `- [ ]`.

**Goal:** Menyediakan helper lintas modul (`apps/mod/_shared/`) dan tabel approval/audit domain agar modul berikutnya tidak menduplikasi otorisasi, tenant, notifikasi, dan alur approval.

**Architecture:** Bukan `fw_modules`. File TypeScript di `_shared` yang diimpor handler (diizinkan FW). Approval menulis ke tabel `approval_*`; notifikasi reuse `fw-notifikasi`.

**Tech Stack:** TypeScript, Knex, `fw-notifikasi`, `fw_log_activity`.

## Global Constraints

Ikuti `docs/plans/00-overview.md` § Global Constraints. Helper `_shared` **tidak** boleh mengimpor handler `apps/mod/eproc-*`.

---

### Task 1: SPEC helper + DDL approval/audit

**Files:**
- Create: `docs/modules/_shared/SPEC.md`
- Create: `docs/modules/_shared/CHANGELOG.md`
- Create: `docs/database/script/028_create_approval_audit_tables.sql`

**Interfaces:**
- Produces: tabel `approval_matrix`, `approval_level`, `approval_instance`, `approval_tugas`, `approval_tautan_publik`, `approval_delegasi`, `audit_log` (Tech Spec §6.1).

- [ ] **Step 1:** Tulis SPEC `_shared` (tujuan, tabel ditulis, siapa yang consume helper).
- [ ] **Step 2:** Tulis SQL idempoten — PK sesuai §6.0, audit columns, `tenant_id`, index `(tenant_id, approval_instance_tipe_dokumen, approval_instance_dokumen_id)`.
- [ ] **Step 3:** Changelog entri Added.

### Task 2: Helper TypeScript

**Files:**
- Create: `apps/mod/_shared/eprocTenant.ts` — resolve `tenant_id` dari `fw_users.meta` / konfigurasi sesi.
- Create: `apps/mod/_shared/eprocAudit.ts` — `writeAudit(knex, { entity, id, action, before, after, userId })` insert `audit_log` append-only.
- Create: `apps/mod/_shared/eprocNotify.ts` — wrapper panggil pola notifikasi FW (jangan `module('fw-notifikasi')` dari Vue; insert/API sesuai pola existing FW).
- Create: `apps/mod/_shared/eprocApproval.ts`

**Interfaces:**
- Produces:
  - `resolveTenantId(ctx): string`
  - `startApproval(knex, ctx, { tipeDokumen, dokumenId, snapshot }): Promise<{ approval_instance_id }>`
  - `decideApproval(knex, ctx, { tugasId, keputusan: 'approve'|'reject'|'kembali', catatan }): Promise<void>`
  - `listPendingForUser(knex, ctx): Promise<ApprovalTugas[]>`
- Consumes: tabel Task 1; `fw_users.user_id`.

- [ ] **Step 1:** Implement `eprocTenant` + unit test API bila pola test handler ada di `apps/api`.
- [ ] **Step 2:** Implement `eprocAudit` (gagal insert = gagalkan transaksi pemanggil).
- [ ] **Step 3:** Implement `eprocApproval` — matrix berbasis jabatan/alur (bukan nama user); snapshot JSONB saat submit; tolak double-approval.
- [ ] **Step 4:** Mode tautan publik + OTP **ditunda Fase 2** — sisakan fungsi stub `createPublicLink` yang throw `ERR_VALIDATE_422` "belum aktif".
- [ ] **Step 5:** `npm run typecheck` — Expected: PASS.

### Task 3: Feature flag tenant

**Files:**
- Create: `apps/mod/_shared/eprocFlags.ts`
- Consumes: `tenant_config` (dibuat di plan 04). Sementara baca object default:

```ts
export type EprocFlags = {
  plan_type: 'none' | 'rup' | 'rkat' | 'rkap';
  request_form: 'standalone_form' | 'embedded_in_letter';
  verification_model: 'drt_simple' | 'compliance_review' | 'staged_onboarding';
  contract_closure_pattern: 'legal_handoff' | 'po_spk_agreement_bast' | 'simple_spk';
  require_ba_approval: boolean;
};

export function defaultFlags(): EprocFlags {
  return {
    plan_type: 'none',
    request_form: 'standalone_form',
    verification_model: 'drt_simple',
    contract_closure_pattern: 'po_spk_agreement_bast',
    require_ba_approval: false,
  };
}
```

Setelah plan 04, ganti implementasi agar `loadFlags(knex, tenantId)` baca `tenant_config`.
