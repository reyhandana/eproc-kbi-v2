# SPEC: vendor-approval

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Requirement | BRD: model verifikasi vendor — onboarding bertahap dengan approval |
| Plan | Vendor usulan + onboarding (via vendor-approval) |

## Tujuan Modul

Antrian **Onboarding Vendor**: daftar tugas dan keputusan approver untuk kelengkapan data penyedia (model `staged_onboarding`), sebelum masuk **Manajemen Vendor**. Menu di grup Vendor Management, urutan di bawah **Usulan Vendor** (`fw_modules.name` = `Onboarding Vendor`).

Sumber masuk antrian:

1. Registrasi mandiri / penyedia yang `vendor_submit` (modul vendor / penyedia-data).
2. Usulan unit yang diajukan (`usulan_submit` di `vendor-usulan`) → status `pending` + instance `vendor_onboarding`.

## Flow

1. Penyedia yang statusnya `onboarding` (sudah daftar, dokumen belum lengkap) atau `pending` (Proses Verifikasi) tampil di daftar ini. Penyedia operasional tetap di Manajemen Vendor.
2. Approver membuka daftar, melihat **PIC** dan **persen kelengkapan profil** (selaras Manajemen Vendor), membuka **profil penyedia** (`vendor-profile-view`) untuk tinjau — **bukan** tinjau kepatuhan (`vendor-compliance-edit`). Keputusan approval lewat workflow bila tugas ditugaskan; antrean daftar fokus onboarding/verifikasi status.
3. Sinkron (`syncVendorOnboarding`): setuju → `active` (tampil di Manajemen Vendor); tolak → `rejected`; kembalikan → `draft`.

## Aktor

Grup RBAC modul: `developer`, `tim-pengadaan`. Grup `approver` **tidak** diberi grant (skrip `399`). Penugasan langkah workflow mengikuti jabatan/instansi, bukan grup `approver` generik.

Scope data memakai **`instansi_id` actor** dari penempatan jabatan (`resolveActorInstansiId`), selaras `workflow_*` / `vendor` — **bukan** `instansi.tenant_id` (config MD) dan bukan hanya `fw_users.meta`.

## option/action

`data_list`, `approval_list`, `approval_get`, `approval_decide`.

## Tabel

`approval_instance`, `approval_tugas`, `vendor` (status), `vendor_verifikasi`, `vendor_riwayat`, terkait dokumen/PIC bila ada, `md_alur*`.

## Hubungan modul

| Modul | Mekanisme |
|-------|-----------|
| `vendor-usulan` | Submit usulan → pending + start onboarding |
| `vendor` / `penyedia-data` | `vendor_submit` registrasi/lengkapi |
| `vendor` (Manajemen) | Hanya menampilkan `active` / `deactivated` / `blacklisted` |
| `vendor-profile-view` | Ikon mata: lihat profil dari antrean |
| `vendor-compliance-edit` | Ikon Tinjau (hanya status Proses Verifikasi) |

## Konfigurasi

Tenant harus punya alur master berflag `vendor_onboarding` (model `staged_onboarding`). Tanpa alur, submit usulan/registrasi gagal dengan pesan konfigurasi.

## Bukan tanggung jawab

Entry usulan ringkas (`vendor-usulan-edit`); CRUD operasional pasca-aktif (`vendor` / `vendor-edit`).
