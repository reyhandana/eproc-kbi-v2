# Changelog: procurement-request-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-15 — input item lewat dialog

### Changed
- Tabel item hanya tampilan: ikon Ubah membuka dialog item (`ItemPrDialog`, AppFormDialog) untuk nama, spesifikasi, satuan, harga, dan jumlah per sumber (maks. sisa). Validasi `validateItemPr`. Item tetap berasal dari PR/RUP (tidak ditambah manual).

## 2026-10-15 — tambah master item dari form

### Added
- Action `data_item_insert`: dialog "Tambah item baru" (AppFormDialog) dari pilihan Barang/Jasa menyimpan item ke master item lalu langsung memilihnya pada baris. Kode terisi otomatis dari nama, harus unik per tenant. Hak diberikan ke grup yang sudah punya `data_item_picklist` (skrip `183_item_insert_dari_form_transaksi.sql`). Logika: `_shared/eprocMdItemService.ts` (`insertMdItem`).

## 2026-10-15 — picklist master item

### Added
- Action `data_item_picklist`; Select master di kolom Item (nilai awal nama/spesifikasi/satuan/harga; field tetap editable).
- Payload simpan `item_id` pada `proc_req_item` (skrip `187`).
- Select master: `@show` / `@filter` memanggil `item_picklist` di server (bukan hanya filter client-side).

## 2026-10-01 — modul baru

### Added
- Form Procurement Request bertab (7 tab) dengan panel Ringkasan + Kelengkapan; pola RUP langsung, konsolidasi, pemecahan; alokasi qty real-time dari PR.
- `form-rules.ts` + tes; registrasi + RBAC (`139`).
