# SPEC: procurement-request-approval

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3–4) |
| Requirement | Alur pengadaan: RUP/PR → Procurement Request → Paket |

## Tujuan Modul

Inbox persetujuan Procurement Request untuk approver (pola `request-approval`/`plan-approval`): daftar tugas milik user dan keputusan setuju / tolak / kembalikan. Alur berasal dari master alur sistem dengan flag `procurement_request` (seed dummy `140`).

**Menu:** sementara **tidak tampil di sidebar** (`onmenu=0`, skrip `204`); section tetap **Procurement** agar mudah diaktifkan lagi nanti.

## Flow

1. `approval_list`: tugas milik user (default Menunggu Anda), filter Tahun/Unit/Metode/Status, urut server, `summary`.
2. `approval_get`: ringkasan ProcReq (item + sumber, jadwal, persyaratan), timeline approval, aktivitas.
3. `approval_decide`: `decideApproval` + sinkron status ProcReq dalam satu transaksi; catatan wajib (≥ 3 karakter) untuk tolak/kembalikan; audit entitas `proc_req`.

## Daftar option/action

`data_list`, `approval_list`, `approval_get`, `approval_decide` (log 1). Grup: `developer`, `approver`, `admin-sistem`, `direksi`.

## Dependensi Helper `_shared`

`eprocApproval.ts`, `eprocProcReqApproval.ts`, `eprocApprovalView.ts`, `eprocProcReqHelpers.ts`.
