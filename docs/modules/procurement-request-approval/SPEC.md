# SPEC: procurement-request-approval

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3–4) |
| Requirement | Alur pengadaan: RUP/PR → Procurement Request → Review Paket → Paket (published) |

## Tujuan Modul

Inbox **Review Paket** untuk Kepala Divisi Pengadaan: tinjau paket yang diajukan dari Procurement Request, lalu **Publish** atau **Koreksi kembali**. Bukan multi-level persetujuan.

**Menu:** `Review Paket` (`onmenu=1`, Pre Procurement) — skrip `409_review_paket_menu_and_workflow.sql`.

## Flow

1. Pemohon mengajukan paket (status `pending`) → workflow `PROCUREMENT_REQUEST_APPROVAL` (START → Kepala Divisi Pengadaan → END).
2. Inbox list (`approval_list`): tugas milik user, di-scope `instansi_id` dari jabatan aktif (`user_jabatan_id`; picker bila multi penempatan); ikon mata membuka **`procurement-paket-view`** dengan `approval_tugas_id` + tab **Review**.
3. Keputusan di detail paket (`procurement-paket-view`): catatan + **Publish** / **Koreksi kembali** (pola seperti `request-view` Peninjauan).
4. Sinkron status: Publish → `published`; Koreksi → `dikembalikan`. Event `fw:proc-req-approval-decided` memuat ulang inbox.

## Daftar option/action

Inbox: `data_list`, `approval_list`, `approval_get`, `approval_decide`, `user_jabatan_list` (tetap ada untuk kompatibilitas). Keputusan UI utama lewat action sama di `procurement-paket-view`. Grup: `developer`, `approver-pengadaan`, `admin-sistem` (bukan `tim-pengadaan` / `approver` — skrip `412`).

## Dependensi Helper `_shared`

`eprocProcReqApprovalInbox.ts`, `eprocProcReqApprovalHelpers.ts`, `eprocProcReqApproval.ts` (`procReqSyncDecision`), `eprocApproval.ts`, `eprocWorkflowEngine.ts`.

## Batas tanggung jawab

- Detail + form keputusan: `procurement-paket-view` (bukan detail inline di inbox).
- Form buat/ubah paket: `procurement-request` / `procurement-paket-edit`.
- Proses tender setelah publish: modul `paket` (katalog status ≥ `published`).
