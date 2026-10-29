# SPEC: plan-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Pola list/view/edit (rule 28) |
| Requirement | RUP — profil paket |

## Tujuan Modul

Menampilkan profil paket RUP (hero, KPI pagu, tab ringkasan/jadwal/persetujuan/aktivitas) sebagai tab panel terpisah, selaras layout `request-view`. Dibuka dari daftar RUP (`plan`), monitoring instansi (`plan-monitoring`), atau tautan milestone Purchase Request (`request-view`).

## Flow

1. Modul sumber memanggil `usePlanView(fromModuleId).openPlanView(row)` → tab `plan-view` dengan payload `plan_item_id`, `from_module_id`.
2. View memuat `plan_get` — scope **organisasi** (default) atau **monitoring** bila `from_module_id = plan-monitoring`.
3. Aksi ubah → `plan-edit`; ajukan/hapus → `plan_submit` / `plan_delete` (hanya bila status & RBAC mengizinkan, sama seperti modul `plan`).

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `unit-pemohon` | Baca + aksi draft (submit/delete) sesuai status |
| `tim-pengadaan`, `admin-sistem`, `executive` | Baca profil (monitoring / lintas unit) |

## Tabel DB

### Dibaca / ditulis (via `eprocPlanService`)

| Tabel | Fungsi |
|-------|--------|
| `plan`, `plan_item`, … | Detail, approval timeline, audit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `plan`, `plan-monitoring` | buka view | `usePlanView` + payload |
| `plan-edit` | form ubah | `usePlanEdit` |
| `request-edit` | buat PR dari paket | `useRequestEdit` (bila status mengizinkan) |

## Daftar option/action

| action_id | option | action | Deskripsi |
|-----------|--------|--------|-----------|
| `data_list` | data | list | Meta buka modul |
| `user_jabatan_list` | user | jabatan_list | Jabatan actor |
| `plan_get` | plan | get | Detail paket |
| `plan_submit` | plan | submit | Ajukan |
| `plan_delete` | plan | delete | Hapus |

## Dependensi Helper `_shared`

- `eprocPlanService.ts`, `eprocDetailRules.ts`

## Bukan Tanggung Jawab Modul Ini

- Daftar/filter RUP (`plan`, `plan-monitoring`)
- Form tambah/ubah (`plan-edit`)
- Inbox approval (`plan-approval`)
