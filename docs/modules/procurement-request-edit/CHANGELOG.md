# Changelog: procurement-request-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-15 — picklist master item

### Added
- Action `data_item_picklist`; Select master di kolom Item (nilai awal nama/spesifikasi/satuan/harga; field tetap editable).
- Payload simpan `item_id` pada `proc_req_item` (skrip `187`).
- Select master: `@show` / `@filter` memanggil `item_picklist` di server (bukan hanya filter client-side).

## 2026-10-01 — modul baru

### Added
- Form Procurement Request bertab (7 tab) dengan panel Ringkasan + Kelengkapan; pola RUP langsung, konsolidasi, pemecahan; alokasi qty real-time dari PR.
- `form-rules.ts` + tes; registrasi + RBAC (`139`).
