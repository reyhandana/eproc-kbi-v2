---
name: eproc-module-spec
description: >-
  Menulis dan merawat spesifikasi markdown wajib setiap modul eProcurement
  (SPEC.md + CHANGELOG.md): flow, tabel DB, hubungan antar modul, option/action,
  dan riwayat perubahan. Pakai saat membuat modul baru di apps/mod/, menambah
  action/tabel, mengubah perilaku bisnis, atau menyentuh docs/modules/.
---

# Spesifikasi Modul E-Procurement

Setiap `module_id` domain **wajib** punya dokumentasi sebelum atau bersamaan dengan kode.

## Lokasi (jangan di folder modul)

```text
docs/modules/{module_id}/SPEC.md
docs/modules/{module_id}/CHANGELOG.md
```

Dilarang menaruh `.md` domain atau `.sql` di `apps/mod/{module_id}/`.

## Urutan kerja

1. Tentukan `module_id` (kebab-case, **tanpa** prefiks `eproc-`).
2. **Tulis `SPEC.md` dulu** dari template [template-spec.md](template-spec.md).
3. Buat `CHANGELOG.md` dari [template-changelog.md](template-changelog.md) — entri awal `Added`.
4. Baru DDL di `docs/database/script/` (nomor ≥ 028), handler, Vue, RBAC.
5. Setiap perubahan action / tabel / flow / integrasi → update SPEC + changelog.

## Isi wajib SPEC.md

| Bagian | Wajib menjelaskan |
|--------|-------------------|
| Tujuan & flow | Alur utama + status/state, 1–2 paragraf + langkah bernomor |
| Aktor | `fw_groups.group_id` yang berinteraksi |
| Requirement | Kode FSD/PRD (mis. FSD-9.1, FSD-5.2) |
| Tabel DB | **Dibaca** vs **Ditulis** (sebut pemilik bila tabel modul lain) |
| Hubungan modul | Modul tetangga; interaksi **hanya lewat tabel domain bersama**, bukan `module('modul-lain')` dari Vue dan bukan impor handler |
| Action proxy | Action read-only yang disediakan untuk kebutuhan modul lain (bila ada) |
| option/action | Tabel `action_id` / option / action / deskripsi / group |
| Notifikasi | Peristiwa yang memakai `fw-notifikasi` / `fw_log_activity` (`log=1`) |
| `_shared` | Helper yang dipakai |
| Bukan tanggung jawab | Batas eksplisit vs modul berdekatan |

Template lengkap: [template-spec.md](template-spec.md).

## Isi wajib CHANGELOG.md

Keep a Changelog: tanggal, Added / Changed / Fixed / Removed.

Template: [template-changelog.md](template-changelog.md).

## Aturan FW yang tidak boleh dilanggar

- `module_id` = folder = `{module_id}.ts` = `{module_id}.vue`
- Vue hanya `module(module_id_sendiri, …)`
- Handler query Knex ke tabel lain **boleh**; panggil handler modul lain **tidak**
- Stage engine hidup di dalam `paket` (`stages/`), bukan `fw_modules` terpisah
- Konvensi tabel: Tech Spec §6.0 (PK `entitas_id`, kolom bisnis `entitas_atribut`, audit tanpa prefiks)
- Registrasi SQL: `fw_modules` + `fw_actions` + group `developer` + group bisnis
- Acuan UI: `dev-ref-customer` (CRUD) / `dev-ref-dashboard-customer` (dashboard)

## Rujukan

- `docs/fw/02-FW-INTEGRA-MODULE-DEVELOPMENT.md` §5
- `docs/requirement/04-Technical-Specification.md` §4, §6, §7, §9
- `docs/plans/00-overview.md` — urutan implementasi
- Rule `.cursor/rules/fw/22_addon_eproc-module-spec.mdc`
