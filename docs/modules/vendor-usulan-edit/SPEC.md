# SPEC: vendor-usulan-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Vendor usulan + onboarding |
| Requirement | Form ringkas usulan unit (rule 26) |

## Tujuan

Form tab penuh untuk membuat/mengubah usulan penyedia: identitas ringkas + **justifikasi unit** + kontak PIC **tanpa** membuat `fw_users`. Tidak ada tab dokumen/bank/pengalaman. Kolom `vendor_usulan_justifikasi` wajib saat Simpan & Tutup / ajukan.

## Flow

1. Dibuka dari `vendor-usulan` (atau tombol Usulkan di Manajemen Vendor).
2. Simpan Draft → `usulan_insert` / `usulan_update`; tetap di form.
3. Simpan & Tutup → simpan lalu tutup tab; emit `fw:vendor-usulan-saved`.

## Aktor

Sama RBAC dengan `vendor-usulan` (`developer`, `unit-pemohon`, `tim-pengadaan`, `admin-master-data`).

## Tabel

Menulis `vendor` (`vendor_sumber=usulan`).

## option/action

`data_list`, `usulan_get`, `usulan_insert`, `usulan_update`.

## Bukan tanggung jawab

Ajukan onboarding (modul daftar); lengkapi data penuh setelah aktif.

## Konteks kerja actor (2026-10-28)

`user_jabatan_id` dari payload tab atau `user_jabatan_list`. Tenant domain dari organisasi/instansi, bukan meta sesi.
