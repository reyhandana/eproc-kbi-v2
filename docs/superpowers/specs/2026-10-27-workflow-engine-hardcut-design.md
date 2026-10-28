# Design: Workflow Engine hard cut (Fase 1 + fondasi Fase 2)

**Tanggal:** 2026-10-27  
**Status:** Implementing — admin Fase 1 menulis `workflow_*` (bukan `md_alur`)  
**Acuan:** `docs/requirement/workflow_engine_spesifikasi_integrasi_modul.md`  
**Supersedes:** `docs/superpowers/specs/2026-10-27-workflow-module-rename-design.md` (rename-only — tidak diimplementasikan)

## Keputusan

- Engine baru tabel `workflow_*`; drop `md_alur*`, `approval_matrix`/`approval_level`, path runtime lama setelah cutover.
- Engine di `apps/mod/_shared/eprocWorkflow*`; admin `apps/mod/workflow/`.
- Pilot UX: `request` + `request-approval`; domain approval lain lewat facade/bridge tipis.
- Instance `approval_*` aktif tidak dimigrasi — harus selesai sebelum drop.
- Fase 1: definition/version/publish, sequential, AUTO/MANUAL/HYBRID, resolver org, tasks, audit, preview/start/complete, outbox.
- Fondasi Fase 2: CONDITION, PARALLEL JOIN ALL, REQUEST_REVIEW, RETURN_FOR_REVISION.

## Kompatibilitas call-site

`startApproval` / `decideApproval` / `listPendingForUser` di `eprocApproval.ts` menjadi facade tipis ke WME agar adapter domain tidak putus sekaligus; penyimpanan runtime hanya `workflow_*`.
