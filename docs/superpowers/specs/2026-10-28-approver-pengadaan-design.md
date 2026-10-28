# Design: grup `approver-pengadaan` (Review Paket)

Tanggal: 2026-10-28  
Status: approved (chat)

## Tujuan

Pisahkan otoritas **Review Paket** dari `tim-pengadaan` / `approver` generik ke grup khusus Kepala Divisi Pengadaan: `approver-pengadaan`.

## Keputusan

1. Buat `fw_groups.group_id = approver-pengadaan`.
2. Grant modul `procurement-request-approval` + action `approval_get` / `approval_decide` di `procurement-paket-view` ke grup itu (+ tetap `developer`, `admin-sistem`).
3. Revoke grant Review Paket yang sama dari `tim-pengadaan` dan `approver`.
4. Pindahkan user seed **`hari`** dari `tim-pengadaan` → `approver-pengadaan`.
5. User seed **`kadivpeng`** (jabatan 1.04.04): tambah `approver-pengadaan`, cabut `approver` (tetap boleh `tim-pengadaan` / `unit-pemohon` untuk operasional).
6. Workflow `PROCUREMENT_REQUEST_APPROVAL` tetap by jabatan `1.04.04` (tidak diubah ke GROUP resolver).

## Skrip

`docs/database/script/412_approver-pengadaan_review_paket_rbac.sql`
