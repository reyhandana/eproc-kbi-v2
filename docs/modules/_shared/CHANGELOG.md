# Changelog: _shared

## 2026-10-28 — vendor-usulan ke actor work context

### Changed
- `eprocVendorUsulanService`: `tenantOf` async via `resolveActorTenantId` (modul internal unit).
- Skrip RBAC `401_user_jabatan_list_rbac_vendor-usulan_modules.sql`.

## 2026-10-28 — katalog-* buyer ke actor work context

### Changed
- `eprocKatalogService`: path pembeli (`katalog-*`) memakai `resolveActorTenantId` / jabatan; path `vendor-katalog-*` tetap `resolveTenantId` + `requireActiveVendor`.
- Skrip RBAC `400_user_jabatan_list_rbac_katalog_modules.sql`.

## 2026-10-28 — migrasi actor work context (internal)

### Added
- `resolveActorTenantId(knex, userId, params)` — tenant konfigurasi dari payload `user_jabatan_id` untuk handler MD/master/paket; ganti `resolveTenantId` di modul internal (vendor tetap meta sesi).
- `EprocMasterPage` / `EprocMasterChildPane`: picker jabatan + `withWorkContext` pada semua API.
- Skrip RBAC `396` (master/config-engine), `397` (paket/dashboard/transaksi).

### Changed
- Modul internal (master-*, paket*, procurement*, stage*, dashboard satelit, evaluasi/tender/penetapan/prakondisi/inbox/laporan, kontrak `_shared`) memakai `resolveActorTenantId` / work context.
- Vendor path di `eprocTahapContext` / `eprocBastService` tetap `resolveTenantId` (meta sesi).

## 2026-10-28 — user_jabatan tanpa tenant_id

### Changed
- Identitas actor = `user_jabatan_id`; `resolveActorConfigTenantId` hanya membaca `organisasi`/`instansi.tenant_id` (bukan kolom pada `user_jabatan`).
- Skrip `395_drop_user_jabatan_tenant_id.sql`; `master-organisasi` insert/list pejabat tidak lagi memakai `uj.tenant_id`.

## 2026-10-28 — ORIGIN_ORG_HEAD = kepala unit asal

### Fixed
- `ORIGIN_ORG_HEAD` kembali selaras spesifikasi WME: `kepalaUserId(origin_unit_id)` (langkah UNIT_HEAD PR), bukan jalur konseptor jabatan.
- `REQUESTER_SUPERVISOR`: atasan konseptor; lewati level jabatan pemohon (rekan se-jabatan).

## 2026-10-28 — alur diawali konseptor

### Changed
- `loadApprovalTimeline` menyisipkan langkah Konseptor/Pengusul (`started_by`) di depan task WME.

## 2026-10-28 — WME resolver jabatan (rule 33)

### Changed
- `eprocWorkflowResolver`: penempatan pemohon lewat `getActorJabatanContext`; kepala/pejabat lewat `listStrukturJabatan`; `ANCESTOR_ORG_HEAD` menelusuri `organisasiKodeAncestorLine` (bukan `parent_id`).
- `eprocWorkflowAdminService`: tenant + picklist jabatan/unit dari actor instansi.

## 2026-10-28 — WME via user_jabatan_id

### Changed
- `resolveActorConfigTenantId` + `withUserJabatanId`: tenant kolom WME dari organisasi/instansi jabatan.
- `startApproval` / `decideApproval` / `startWorkflow` menerima `user_jabatan_id` (bukan `fw_users.meta.tenant_id`).

## 2026-10-28 — plan header stempel jabatan

### Changed
- `eprocPlanService.ensureHeader` / `planInsert`: isi konteks `user_jabatan` ke tabel `plan` bila kolom `387` ada (`resolveRequestWorkContext`).

## 2026-10-28 — RUP siap pakai tanpa wajib Disetujui

### Changed
- `eprocPlanHelpers`: `PLAN_ITEM_STATUSES_SIAP` = `draft` \| `disetujui` + `isPlanItemSiap`; picklist/validasi request, paket, proc-req memakai daftar itu (approval RUP tidak wajib).

## 2026-10-28 — WME hard-cut approval

### Changed
- `eprocApproval`: facade ke `eprocWorkflowEngine` (`startWorkflow` / `completeTask`); `availableActionsForTugas`; keputusan `verify` + `next_routing`.
- Engine: `getAvailableActions` sadar tipe node (VERIFY vs APPROVE) + opsi routing HYBRID; `planLinearPath` prefer APPROVE/VERIFY; redirect HYBRID bangun ulang path.

### Removed
- `eprocAlurResolver.ts` dan modul kode `master-alur-sistem` (konfigurasi diganti `workflow` / `workflow_*`).

## 2026-10-05 — Data Penyedia

### Added
- `eprocVendorFormRules.ts` (kelengkapan penyedia, dipindah dari `vendor-edit/form-rules.ts`), `penyediaProfil`, `withVendorEditPolicy`, `classifyActiveEdit`, `hasCriticalIdentitasChange`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-05 — registrasi vendor mandiri

### Added
- `eprocVendorHelpers.ts`: validasi registrasi mandiri per tipe; `vendorPassword.ts`: generator password; `eprocVendorService.ts`: `vendorSelfRegister`.

## 2026-10-05 — unggah berkas penyedia

### Added
- `vendorFileStorage.ts` (+ tes): validasi unggahan (ukuran, ekstensi, magic bytes, tujuan) dan penyimpanan ke disk publik `vendor/{id}/`.

## 2026-10-05 — onboarding penyedia bertahap

### Added
- `eprocVendorApproval.ts`: mulai/sinkron approval `vendor_onboarding`, timeline.
- `eprocVendorHelpers.ts`: `assertVerificationModelIs`, `COMPLIANCE_CHECKS`, `evaluateComplianceDecision`, `mapOnboardingDecision` (+ tes).

### Changed
- `eprocAlurResolver.ts`: pemohon tanpa penempatan jabatan hanya ditolak bila alur memuat langkah Level/All Level; langkah Jabatan/Organisasi tidak memerlukannya.

## 2026-10-01 — service Paket Pengadaan

### Added
- `eprocPaketService.ts`, `eprocPaketHelpers.ts` (+ tes): bentuk paket dari ProcReq, ubah draft, batalkan, tender ulang, daftar/detail tambahan, picklist.

## 2026-10-01 — service Procurement Request

### Added
- `eprocProcReqService.ts`, `eprocProcReqHelpers.ts`, `eprocProcReqApproval.ts`: pembentukan ProcReq (3 pola, alokasi qty level item dengan kunci baris), transisi status + riwayat, approval tipe `procurement_request`, picklist.

## 2026-09-30 — service vendor dipusatkan

### Changed
- `eprocVendorService.ts` + `eprocVendorHelpers.ts`: isi handler `vendor` dipindah ke `_shared` (dipakai `vendor` dan `vendor-edit`); helper baru: status dapat diubah/diajukan/dihapus, NPWP, kode `VND-`, urutan daftar, kelengkapan ajuan.

## 2026-09-30 — service RUP dipusatkan

### Changed
- `eprocPlanService.ts` + `eprocPlanHelpers.ts`: isi handler `plan` dipindah ke `_shared` agar dipakai `plan` dan `plan-edit`.

## 2026-09-30 — tampilan approval umum

### Added
- `eprocApprovalView.ts`: `loadApprovalTimeline` (per tipe dokumen), aktivitas request dari audit + keputusan approver, `mergeAktivitas`. `eprocPlanApproval.ts` mendelegasikan timeline paket ke sini (perilaku RUP tidak berubah).
- `eprocRequestHelpers.ts`: `assertRequestDeletable`, `formatRequestKode`, `resolveRequestSort`.

## 2026-09-29 — approval paket RUP

### Added
- `eprocPlanApproval.ts`: submit/sync/timeline approval paket RUP + `PLAN_ITEM_STATUS_SIAP`.

## 2026-09-29 — approval memakai alur master

### Added
- `eprocAlurResolver.ts`: `pickAlur`, `planTugasFromLevels`, `resolveAlurLevelUser`, `resolveAlurForApproval`, `knexAlurStore`.
- `startApproval`: parameter `nilai?`; alur master (`md_alur`) jadi sumber utama, `approval_matrix` fallback; tautan `approval_instance_alur_id` / `approval_tugas_alur_level_id` (skrip 119) dan `_alur` di snapshot.

## 2026-09-08 — Struktur organisasi

### Added

- `eprocStruktur.ts`: konteks user (jabatan utama), daftar jabatan+pejabat, boot `user_context`, sinkron `user_instansi`.
- `eprocApproval.resolveLevelUserId`: cabang `tipe === 'jabatan'` (pejabat aktif `is_primary`).

## 2026-09-07 — Approval publik + OTP (Fase 2)


### Added

- `createPublicLink`, `verifyPublicOtpAndDecide`, `getPublicApprovalInfo` di `apps/mod/_shared/eprocApproval.ts` — hash OTP SHA-256(`tenant:otp:token`), kanal `public_otp`, transaksi atomik.
- Route publik tanpa JWT: `GET /api/public/approval/:token`, `POST /api/public/approval/decide` (`apps/api/src/routes/publicApproval.ts`) + rate limit ketat opsional.
- Unit test mock untuk tautan publik di `eprocApproval.test.ts`.

### Changed

- SPEC `_shared`: alur Fase 2 approval publik aktif; helper diekspor penuh.

## 2026-09-07 — Plan 19 verifikasi MVP

### Added

- Catatan gap (Plan 19, diperbarui setelah implementasi Fase 2 2026-09-07):
  - **Fase 2 (sudah dikerjakan):** `prakondisi`; approval tautan publik + OTP; formula HEA/MPV/FPPMKL + sanggah; kontrak pola A/C + Kick Off.
  - **Fase 3 (2026-09-07):** `inventory`, `customer`, Reverse Auction (polling), TTE internal, blast vendor. SQL `074` sudah apply. Sisa di luar fase: Excel/PDF native laporan; TTE penyedia PKI eksternal.
  - **Ekspor:** Excel/PDF native di `laporan` (MVP = CSV saja).
  - **Data seed happy-path:** `075_seed_plan19_happy_path_mvp.sql` sudah apply (2026-09-07) — 1 paket selesai + rantai vendor/usulan/evaluasi/penetapan/kontrak/BAST di tenant demo.

### Changed

- Konvensi `module_id` domain tanpa prefiks `eproc-` (lihat rule `fw/24_addon_module-id-tanpa-eproc.mdc`). Helper file `_shared/eproc*` tetap.

## 2026-09-04 — Unreleased / v0.1

### Added

- SPEC helper lintas modul (`docs/modules/_shared/SPEC.md`): tujuan, tabel approval/audit, konsumen domain, helper Task 2–3.
- Skrip DDL idempoten `docs/database/script/028_create_approval_audit_tables.sql`: tabel `approval_matrix`, `approval_level`, `approval_instance`, `approval_tugas`, `approval_tautan_publik`, `approval_delegasi`, `audit_log` (Tech Spec §6.1).

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
