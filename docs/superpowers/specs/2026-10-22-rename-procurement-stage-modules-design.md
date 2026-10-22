# Design: Rename modul Procurement Stage → `stage-*`

**Tanggal:** 2026-10-22  
**Status:** Draft — menunggu review user sebelum implementation plan  
**Pendekatan:** Batch sekaligus (satu gelombang kode + satu skrip SQL migrasi)

## Tujuan

Menyeragamkan `module_id` semua modul di section sidebar **Procurement Stage** dengan prefiks `stage-*` (contoh: `stage-aanwijzing`), tanpa mengubah **nama tampilan menu** di sidebar.

## Keputusan yang sudah disepakati

| Item | Keputusan |
|------|-----------|
| Daftar modul | 10 modul di tabel mapping di bawah |
| Label menu / `fw_modules.name` | **Tetap** |
| Path menu (`011;Procurement Stage;…`) | **Tetap** |
| `action_id` | **Tetap** (mis. `aanwijzing_list`) |
| `fw_modules.module` (PascalCase) | **Diganti** → `StageAanwijzing`, dst. |
| Tabel domain / `tahap_kode` | **Tidak diganti** |
| Alias `module_id` lama | **Tidak ada** — cutover langsung |
| Strategi | Batch (bukan per-modul / bukan alias sementara) |

## Mapping

| `module_id` lama | `module_id` baru | `fw_modules.module` baru |
|------------------|------------------|---------------------------|
| `aanwijzing` | `stage-aanwijzing` | `StageAanwijzing` |
| `beauty-contest` | `stage-beauty-contest` | `StageBeautyContest` |
| `pemasukan-penawaran` | `stage-pemasukan-penawaran` | `StagePemasukanPenawaran` |
| `prakualifikasi` | `stage-prakualifikasi` | `StagePrakualifikasi` |
| `pascakualifikasi` | `stage-pascakualifikasi` | `StagePascakualifikasi` |
| `evaluasi-teknis` | `stage-evaluasi-teknis` | `StageEvaluasiTeknis` |
| `negosiasi` | `stage-negosiasi` | `StageNegosiasi` |
| `masa-sanggah` | `stage-masa-sanggah` | `StageMasaSanggah` |
| `reverse-auction` | `stage-reverse-auction` | `StageReverseAuction` |
| `bidding` | `stage-bidding` | `StageBidding` |

## Di luar scope

- Modul yang **sudah** `stage-*` (mis. `stage-pengumuman`, `stage-pengumuman-edit`, `stage-aanwijzing-edit`, `stage-aanwijzing-process`).
- Rename tabel bisnis (`aanwijzing`, `negosiasi`, …) atau kode tahap di `md_tahap`.
- Perubahan label menu, ikon section, atau urutan sort.
- Refaktor fitur dalam modul selain yang wajib karena rename path/`MODULE_ID`.

## Database

Skrip baru di `docs/database/script/` (nomor berikutnya setelah skrip terakhir, mis. `242_rename_procurement_stage_module_ids.sql`), pola idempoten seperti `055_rename_module_id_drop_eproc_prefix.sql`:

1. **`fw_modules`** — `UPDATE module_id` + `module` PascalCase; hanya jika lama ada dan baru belum ada.
2. **Cascade RBAC** — andalkan `ON UPDATE CASCADE` pada `fw_actions` / `fw_group_has_*` / `fw_user_has_*` bila sudah ada di skema; jika inspeksi DB menunjukkan tidak cascade, UPDATE eksplisit di skrip yang sama.
3. **`md_tahap_module.module_id`** — UPDATE eksplisit lama → baru (tautan tahap ↔ modul UI).
4. Skrip registrasi historis (`170_…`, `173_…`, dll.) **tidak wajib di-rewrite massal**; SSOT runtime = skrip rename. Catat di CHANGELOG tiap modul.

Eksekusi ke DB target **hanya setelah konfirmasi user** (host / database / schema + nama skrip). Setelah sukses: restart API + login ulang.

## Filesystem & kode

Untuk setiap baris mapping:

1. `git mv apps/mod/{lama}` → `apps/mod/{baru}`
2. Rename file utama: `{baru}.ts`, `{baru}.vue`, `{baru}.css` (jika ada)
3. `const MODULE_ID = '{baru}'` (dan string `module(...)` / `useRbac` di folder itu)
4. Update referensi string `module_id` di luar folder (contoh: `apps/mod/_shared/*` notify, `procurement-process`, `paket` / proses-service, composable open-module)
5. `git mv docs/modules/{lama}` → `docs/modules/stage-{…}` + entri CHANGELOG (rename `module_id`)

**Pembedaan string:** jangan mengganti nama tabel SQL, `tahap_kode`, atau literal domain yang kebetulan sama dengan id lama (mis. `where('tahap_kode', 'aanwijzing')` tetap).

## Verifikasi

- Grep sisa `module_id` lama di konteks modul (bukan tabel/`tahap_kode`).
- `npm run verify:module-isolation` (dan lint modul bila relevan).
- Smoke: sidebar Procurement Stage membuka 10 modul; deep-link dari kertas kerja / proses paket tetap benar.

## Rollout

1. Merge/apply perubahan kode + file skrip SQL di repo.  
2. Konfirmasi user → jalankan skrip rename.  
3. Restart API, login ulang.  
4. Tidak ada periode dual-id.
