<!-- module_id domain tanpa prefiks eproc- (folder = file = URL dispatcher). -->


# module_id — tanpa prefiks `eproc-`

**Untuk penamaan `module_id` / folder `apps/mod/` / registrasi `fw_modules`, rule ini mengalahkan mention prefiks `eproc-` di dokumen/plan lama dan melengkapi `01-core` §6.**

## Kebijakan

1. `module_id` = kebab-case nama fitur **tanpa** prefiks wajib `eproc-` (contoh: `bidding`, `paket`, `master-data`).
2. Wajib sama dengan folder `apps/mod/{module_id}/`, file `{module_id}.ts` / `{module_id}.vue`, dan URL `POST /api/m/{module_id}/…`.
3. Kolom `fw_modules.module` (PascalCase) mengikuti nama fitur tanpa prefiks `Eproc` (contoh: `Bidding`, `MasterData`).
4. Helper `_shared/eproc*` (Notify/Approval/Flags/Tenant/Audit) **boleh** tetap memakai nama file `eproc*` — itu util domain, bukan `module_id`.
5. Skrip migrasi live untuk rename yang sudah terdaftar: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

## Jangan

- Jangan menambah kembali prefiks `eproc-` pada modul domain baru kecuali user meminta eksplisit.
- Jangan mengubah snapshot `docs/database/fw26-postgres-*.sql` hanya karena rename ini.
