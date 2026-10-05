# SPEC: vendor-approval

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Requirement | BRD: model verifikasi vendor — onboarding bertahap dengan approval |

## Tujuan Modul

Daftar tugas dan keputusan approver untuk onboarding penyedia (model `staged_onboarding`), varian tugas/persetujuan standar rule 25 (acuan `plan-approval` / `procurement-request-approval`). Menu **Approval Vendor** di grup Vendor Management.

## Flow

1. Penyedia diajukan (`vendor_submit` di modul vendor) saat model verifikasi = `staged_onboarding` → status Menunggu Verifikasi, instance approval tipe `vendor_onboarding` dibuat dari alur master berflag `vendor_onboarding`.
2. Approver membuka daftar (default "Menunggu Anda"), meninjau profil, dokumen legalitas, PIC/pengurus/rekening + timeline persetujuan, lalu **Setujui / Tolak / Kembalikan** (catatan wajib ≥ 3 karakter untuk tolak/kembalikan).
3. Keputusan dan sinkron status penyedia dalam satu transaksi (`syncVendorOnboarding`): disetujui → `active` (terverifikasi), ditolak → `rejected`, dikembalikan → `draft`. Baris `vendor_verifikasi` model `staged_onboarding` + `vendor_riwayat` dicatat.

## Daftar option/action

`data_list`, `approval_list`, `approval_get`, `approval_decide`. Grup: `developer`, `approver`.

## Tabel dibaca/ditulis

`approval_instance`, `approval_tugas`, `vendor` (status), `vendor_verifikasi`, `vendor_riwayat`, `vendor_user`, `vendor_dokumen`, `vendor_pengurus`, `vendor_bank`, `md_alur*`.

## Dependensi Helper `_shared`

`eprocVendorApproval.ts`, `eprocApproval.ts`, `eprocAlurResolver.ts` (langkah Jabatan/Organisasi tidak lagi mensyaratkan penempatan pemohon).

## Bukan Tanggung Jawab Modul Ini

Pengajuan, verifikasi sederhana, dan review kepatuhan — modul `vendor`.
