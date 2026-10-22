# SPEC: paket-edit

| Field | Nilai |
|-------|-------|
| Status | Deprecated (UI dialihkan) |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 5 — Paket) |
| Requirement | Alur pengadaan: data paket dibentuk di Paket Pengadaan |

## Tujuan Modul

Modul form lama untuk katalog tender. **Pembentukan / ubah data pengadaan** kini hanya lewat **`procurement-request` → `procurement-paket-edit`**.

`usePaketEdit` dari katalog `paket*` membuka **`procurement-request`** (toast petunjuk). API `paket_insert` / `paket_update` menolak mutasi dengan pesan yang sama.

Modul tetap terdaftar (`onmenu=0`) agar RBAC/history tidak putus; jangan dipakai sebagai entry form baru.

## Flow (legacy — tidak aktif)

1. Bentuk dari dialog pilih ProcReq → form tab — **diganti** alur di `procurement-paket-edit`.
2. Ubah draft — **diganti** `procurement-paket-edit`.

## Daftar option/action

Masih terdaftar: `data_list`, `paket_get`, `paket_insert`, `paket_update`, picklist terkait. Insert/update di service melempar validasi (arahkan ke procurement-request).

## Dependensi Helper `_shared`

`eprocPaketService.ts`, `eprocPaketHelpers.ts`.

## Bukan Tanggung Jawab Modul Ini

Daftar katalog, detail, umumkan, batalkan, tender ulang, ruang kerja tahap — modul `paket` / `paket-tender*`. Form data — `procurement-paket-edit`.
