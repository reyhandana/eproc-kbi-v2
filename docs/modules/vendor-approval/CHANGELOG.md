# Changelog: vendor-approval

## 2026-11-02

### Added
- Kolom aksi menampilkan tombol ikon Tinjau untuk penyedia berstatus Proses Verifikasi. Tombol itu membuka tinjauan kelengkapan. Ikon mata tetap membuka profil.

## 2026-10-31

### Changed
- Daftar Onboarding Vendor menampilkan penyedia berstatus onboarding dan Proses Verifikasi, bukan hanya tugas approval pribadi.
- Kolom **PIC** dan **Kelengkapan** (% profil, `enrichVendorListRows`); ekspor CSV ikut kolom tersebut.
- Membuka baris / ikon mata membuka **vendor-profile-view**, bukan tinjau kepatuhan compliance; tombol **Tinjau** dihapus dari daftar.



## 2026-10-29 — antrian kosong (pending tanpa WME)

### Fixed

- `ensureVendorOnboardingWorkflow`: pending + `staged_onboarding` tanpa instance → start WME saat profil/detail vendor dibuka (mis. PT Integra setelah model compliance).
- Skrip `454_tenant_verification_model_staged_onboarding.sql` untuk tenant GTN.

## 2026-10-29 — scope instansi_id (bukan tenant_id)

### Changed

- Handler memakai `resolveActorInstansiId` (selaras `request-approval` + WME); filter inbox/decide pada kolom `instansi_id`.
- Skrip seed `380_seed_workflow_vendor_onboarding.sql` diselaraskan kolom `instansi_id` pasca migrasi `444`.

## 2026-10-29 — Menu Onboarding Vendor

### Changed

- `fw_modules.name` → **Onboarding Vendor**; urutan menu di bawah Usulan Vendor (skrip `453`).

## 2026-10-29 — resolve instansi actor

### Fixed

- Handler memakai `getActorInstansiId` (jabatan / `user_instansi`) seperti modul `vendor`, bukan hanya `fw_users.meta.instansi_id`.

## 2026-10-29 — RBAC tim-pengadaan

### Changed

- Grant modul `vendor-approval` (semua action) ke grup `tim-pengadaan`: skrip `452`; matriks `351` diperbarui.

## 2026-10-28 — grup kepatuhan dihapus

### Changed

- Grant grup `kepatuhan` dicabut bersama penghapusan grup (skrip `421`). Sisa: `developer`, `tim-pengadaan`.

## 2026-10-28

### Changed

- Grant RBAC grup `approver` dicabut — skrip `399_approver_revoke_vendor-approval_rbac.sql` (menu Onboarding Penyedia tidak untuk persona approver generik).

## 2026-10-23 — ikon menu

### Fixed
- Ikon menu diganti ke `ti ti-file-check` (subset Tabler fw); `ti-user-check` tidak ada di webfont → ikon kosong.

## 2026-10-23 — Onboarding Penyedia (usulan + registrasi)

### Changed
- Metadata modul: nama **Onboarding Penyedia**; deskripsi mencakup usulan unit dan registrasi mandiri.
- Antrian menerima submit dari `vendor-usulan` (`usulan_submit`) selain `vendor_submit`.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-05

### Added
- Modul Approval Vendor: daftar tugas (filter status/kategori, cari, Export), detail tinjauan, keputusan setujui/tolak/kembalikan, sinkron status penyedia.
