# SPEC: _shared

| Field | Nilai |
|-------|-------|
| Status | Draft |
| Plan | `docs/plans/01-shared-helpers.md` |
| Requirement | Tech Spec §6.1 (Approval Engine & Audit), Plan 01 Task 1–3 |

## Tujuan Modul

Helper lintas modul di `apps/mod/_shared/` menyediakan layanan **tenant**, **audit**, **notifikasi**, **approval**, dan **feature flag** agar modul domain `eproc-*` tidak menduplikasi logika otorisasi, isolasi tenant, jejak audit, dan alur persetujuan.

Bukan `fw_modules` — tidak ada UI atau registrasi RBAC sendiri. Handler modul domain mengimpor helper TypeScript ini (diizinkan FW); helper **tidak** mengimpor handler `apps/mod/*`.

## Flow

### Approval (konsep) — Workflow Management Engine

1. Modul domain memanggil `startApproval` saat dokumen disubmit → `startWorkflow` dengan `workflow_key` dari `workflowKeyForTipeDokumen` (mis. `request` → `PURCHASE_REQUEST_APPROVAL`). Snapshot/context (`amount`, `origin_unit_id`, …) disimpan di instance WME.
2. Engine memuat versi **published** definisi (`workflow_definitions` / `workflow_versions` / nodes / edges / assignment / routing) yang dikelola modul `workflow`. Path linear direncanakan saat start (prefer edge `APPROVE`/`VERIFY`; `CONDITION` dievaluasi dari context).
3. Approver memutuskan lewat `decideApproval` → `completeTask` (`APPROVE` | `VERIFY` | `REJECT` | `RETURN_FOR_REVISION`). UI inbox memakai `availableActionsForTugas` / `getAvailableActions` (label Setujui vs Verifikasi + opsi routing HYBRID).
4. Routing HYBRID: `next_routing.selected_option_id` membangun ulang path dari node tujuan (mis. Unit Anggaran) dan melewati sisa PENDING default.
5. `startApproval` / `decideApproval` dalam transaksi (trx pemanggil atau `knex.transaction`).
6. Sinkron status dokumen domain tetap di helper khusus (`eprocRequestApproval`, `eprocPlanApproval`, …).
7. Paket RUP (`plan_item`): `eprocPlanApproval.ts` — submit/sync/timeline; `eprocDetailRules.ts` untuk detail `plan` / `plan-approval`.
8. Tautan publik + OTP — **dinonaktifkan** pada hard-cut WME (`createPublicLink` / `verifyPublicOtpAndDecide` → 422 pesan ramah).

### Level group (MVP Plan 01)

Satu tugas per level `group`: assignee = anggota pertama `fw_group_has_users` menurut `user_id ASC` (lexicographic). Pola **claim-first** / **semua anggota** grup adalah Fase 2 — jangan diimplementasikan di Plan 01.

### Audit (konsep)

1. Modul domain memanggil `writeAudit` pada mutasi penting.
2. Helper menulis baris append-only ke `audit_log` dalam transaksi yang sama — gagal insert = gagalkan transaksi pemanggil.

### Status / state

**`approval_instance`:** `draft` → `menunggu` → `disetujui` | `ditolak` | `dikembalikan`

**`approval_tugas`:** `menunggu` → `disetujui` | `ditolak` | `dikembalikan` | `dilewati`

## Aktor

| `group_id` | Peran di helper ini |
|------------|---------------------|
| — | Bukan modul UI; semua grup bisnis yang punya action approval di modul domain mungkin menjadi approver lewat `approval_tugas` |

## Requirement yang Dicakup

- Tech Spec §6.0 — konvensi penamaan tabel/kolom domain
- Tech Spec §6.1 — katalog tabel `approval_*` dan `audit_log`
- Tech Spec §6.2 — kolom audit transaksional
- Plan 01 — shared helpers & approval engine

## Tabel DB

### Ditulis (milik helper `_shared`)

| Tabel | Fungsi |
|-------|--------|
| `approval_matrix` | Definisi matrix approval per tipe dokumen + kondisi (JSONB) |
| `approval_level` | Level/urutan dalam matrix (tipe + referensi jabatan/alur) |
| `approval_instance` | Instance approval per dokumen + snapshot dokumen pemanggil |
| `approval_tugas` | Tugas approval per user/urutan pada instance |
| `approval_tautan_publik` | Token + OTP hash untuk approval eksternal (Fase 2 aktif) |
| `approval_delegasi` | Delegasi approval antar user dalam rentang waktu |
| `audit_log` | Jejak audit append-only lintas entitas domain |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | framework | Resolve `tenant_id`, aktor audit, user approver |
| `instansi`, `organisasi`, `jabatan`, `user_jabatan`, `user_instansi` | `master-instansi` / `master-organisasi` / `master-user-instansi` | Konteks user + picklist jabatan/unit (`eprocStruktur`) |
| `fw-notifikasi` (via pola FW) | framework | Kirim notifikasi in-app (Task 2: `eprocNotify`) |
| `tenant_config` | `config-engine` | Feature flag per tenant (Task 3; sementara default) |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `usulan`, `paket`, `kontrak`, modul domain lain | konsumsi helper | Impor `eprocApproval` / `eprocAudit` dari handler — tulis/baca tabel `approval_*` / `audit_log` |
| `config-engine` | baca | `tenant_config` untuk `eprocFlags` (setelah Plan 04) |
| `fw-notifikasi` | tulis (via API/pola FW) | `eprocNotify` — bukan panggilan Vue lintas modul |

Tidak boleh: impor `{module_id}.ts` dari modul `eproc-*` lain ke helper `_shared`; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada — helper TypeScript, bukan dispatcher action |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| — | — | — | Bukan `fw_modules` | — | — |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Tugas approval baru | `fw-notifikasi` (via `eprocNotify`) | User di `approval_tugas` |
| Keputusan approval final | `fw-notifikasi` (opsional) | Pemohon / PIC dokumen |

## Helper `_shared` (Task 2–3)

| File | Fungsi |
|------|--------|
| `eprocTenant.ts` | `resolveTenantId` (modul lama / meta); `withUserJabatanId` untuk WME request |
| `eprocRequestWorkContext.ts` | `resolveActorConfigTenantId` dari `user_jabatan_id` → organisasi/instansi |
| `eprocAudit.ts` | `writeAudit(knex, { entity, id, action, before, after, userId })` |
| `eprocNotify.ts` | Wrapper notifikasi FW (insert/API sesuai pola existing) |
| `eprocApproval.ts` | `startApproval`, `decideApproval`, `listPendingForUser`, `createPublicLink`, `verifyPublicOtpAndDecide`, `getPublicApprovalInfo` |
| `eprocApprovalView.ts` | `loadApprovalTimeline(knex, tenantId, tipeDokumen, dokumenId)`, `loadRequestAktivitas`, `approvalStepsToAktivitas`, `mergeAktivitas` — tampilan riwayat persetujuan + aktivitas di detail (dipakai `plan`, `plan-approval`, `request-view`) |
| `eprocFlags.ts` | `defaultFlags()` / `loadFlags(knex, tenantId)` — baca `tenant_config` setelah Plan 04 |
| `eprocStruktur.ts` | Actor SSOT: `getActorInstansiId`, `getActorJabatanContext`, `picklistJabatanForActor`, `picklistOrganisasiForActor`, `listJabatanHierarchyLine` (bukan `fw_users.meta`) |
| `eprocWorkflowResolver.ts` | Resolver penerima WME: penempatan actor + jalur `organisasi_kode` ke akar |

## Konsumen Helper

Modul domain `eproc-*` yang membutuhkan submit/approve dokumen atau audit trail — minimal `usulan`, `paket`, `penetapan`, `kontrak`, dan modul lain yang Tech Spec §6.1 sebut memakai approval.

## Bukan Tanggung Jawab Modul Ini

- Registrasi `fw_modules` / RBAC (tidak ada modul UI `_shared`)
- Definisi matrix approval per tenant (dikelola modul konfigurasi / master data di fase berikutnya)
- UI daftar tugas approval (milik modul domain atau modul inbox terpisah)
- Halaman Vue khusus approval publik (MVP: route API + kirim OTP via `eprocNotify`/email stub)
- Log aktivitas framework `fw_log_activity` — `audit_log` adalah jejak domain bisnis terpisah
