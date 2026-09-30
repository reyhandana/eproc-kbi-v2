# SPEC: plan-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/00-overview.md` |
| Requirement | Pre Procurement — RUP |

## Tujuan Modul

Form tambah dan ubah **paket RUP** sebagai tab penuh (standar rule 26). Tidak tampil di menu (`onmenu=0`, `onview=panel`); dibuka dari modul `plan` (daftar dan detail) lewat `usePlanEdit` → `openModule('plan-edit', false, payload, true)`.

Logika domain ada di `_shared/eprocPlanService.ts` (dipakai bersama modul `plan`).

## Flow

1. Daftar/detail RUP memanggil `openPlanCreate()` / `openPlanEdit(row)`; payload `{ mode, plan_item_id?, title }`.
2. Form memuat picklist (jenis, metode, unit pengusul); mode ubah memuat paket lewat `plan_get`.
3. **Simpan Draft**: validasi minimal (tahun, nama, pagu ≥ 0) → `plan_insert`/`plan_update` → tetap di form, data dimuat ulang.
4. **Simpan & Lanjutkan**: semua 11 isian wajib → simpan → tutup tab → buka/aktifkan tab `plan` → event `fw:plan-saved` `{ plan_item_id, open_detail: true }` → detail paket terbuka.
5. Pengajuan approval dilakukan dari detail RUP (Proses Lanjutan), bukan dari form.

### Status / state

Hanya `draft` / `dikembalikan` yang bisa diubah (server menolak selain itu). Pagu terkunci bila saldo sudah terpakai request.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh (wajib) |
| `unit-pemohon` | Tambah/ubah paket |

## Tabel DB

Dibaca/ditulis lewat service bersama: `plan`, `plan_item` (ditulis); `md_jenis_pengadaan`, `md_metode`, `organisasi` (dibaca picklist).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka form | developer, unit-pemohon | 0 |
| `plan_get` | `plan` | `get` | Muat paket untuk ubah | sama | 0 |
| `plan_insert` | `plan` | `insert` | Tambah paket | sama | 1 |
| `plan_update` | `plan` | `update` | Ubah paket | sama | 1 |
| `plan_jenis_picklist` | `plan` | `jenis_picklist` | Picklist jenis | sama | 0 |
| `plan_metode_picklist` | `plan` | `metode_picklist` | Picklist metode | sama | 0 |
| `plan_unit_picklist` | `plan` | `unit_picklist` | Picklist unit pengusul | sama | 0 |

## Event

Window event `fw:plan-saved` setelah simpan (dibaca modul `plan`).

## Dependensi Helper `_shared`

`eprocPlanService.ts`, `eprocPlanHelpers.ts`, `eprocMdHelpers.ts` (`unwrapList`), `fwUserFacingErrors.ts`.

## Bukan Tanggung Jawab Modul Ini

Daftar, detail, pengajuan approval, hapus paket — modul `plan`.
