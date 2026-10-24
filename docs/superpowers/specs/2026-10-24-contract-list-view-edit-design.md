# Design: Pola list / view / edit + refactor Contract Management

| Field | Nilai |
|-------|-------|
| Tanggal | 2026-10-24 |
| Status | Disetujui (brainstorming) |
| Plan | `docs/superpowers/plans/2026-10-24-contract-list-view-edit.md` |
| Rule | `.cursor/rules/fw/28_addon_modul-list-view-edit.mdc` |
| Terkait | `docs/superpowers/specs/2026-10-23-contract-management-design.md` |

## 1. Keputusan

| Topik | Keputusan |
|-------|-----------|
| Pendekatan | Rule standar dulu, lalu refactor CM bertahap |
| Acuan UI | Transaksi seperti **`request` / `request-view` / `request-edit`** (procurement-request): hero, kartu bagian, token `--drc-*` / pola list rule 25 |
| Preview dokumen | Inline di tab Dokumen: daftar kiri + panel PDF/gambar kanan; tipe lain unduh |
| Matriks form | Header kontrak → `-edit`; detail → `-view`; anak singkat → dialog; evaluasi berbobot → `-edit`; BAST detail → `-view` |
| Modul `kontrak` | **Dihapus**; diganti **`contract-closure`** (penutupan: PO/SPK, Agreement, Kick Off, TTE) |
| Pelaksanaan | Tetap cluster `contract*` |

## 2. Rule 28 (ringkas)

Modul baru / disentuh besar:

1. `{id}` = daftar (tabel).
2. Detail kompleks = `{id}-view` (tab, `use{X}View()`).
3. Form kompleks = `{id}-edit` (rule 26).
4. Form sederhana / aksi status = dialog (`AppFormDialog` / `AppModalDialog`).
5. Ada lampiran → preview inline PDF/gambar di view.
6. Melengkapi 25/26; tidak mengubah file frozen 00–16.

## 3. Target modul CM

| Gelombang | Deliverable |
|-----------|-------------|
| **0** | `contract-closure` menggantikan `kontrak`; relink tahap; hapus folder/RBAC `kontrak` |
| **1** | `contract` list-only; `contract-view` (+ preview); `contract-edit` |
| **2** | `contract-progress` / `contract-payment` list+dialog; `contract-bast-view` + dialog |
| **3** | `contract-warranty` list+dialog; `contract-vendor-eval-edit` |
| — | `contract-dashboard` tidak dipecah |

## 4. Batas

- Service domain tetap `_shared`; handler tipis per `module_id`.
- Vue tidak `module('modul-lain')`; navigasi `openModule`.
- SQL registrasi/hapus di `docs/database/script/` ≥ **291**; apply dengan konfirmasi.
- Modul lain di luar CM tidak wajib direfaktor sekarang; rule mengikat modul baru.

## 5. Self-review

- [x] Keputusan brainstorming tercakup
- [x] Hapus `kontrak` + ganti `contract-closure` eksplisit
- [x] Acuan UI request* eksplisit
- [x] Preview dokumen A tercakup
