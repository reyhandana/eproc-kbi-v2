# Plan — fw-demo + mode impersonation

Status: **diimplementasikan** (2026-10-26).

## Keputusan produk

1. Password akun `demo` = `demoeproc2026`
2. Tanpa persona → layar kosong + petunjuk (menu profil)
3. Audit / `created_by` = **persona** (effective user)
4. Modul `fw-demo` hanya untuk grup **developer** (menu Developer)

## Skrip DB (perlu konfirmasi eksekusi)

1. `docs/database/script/342_ddl_fw_demo_persona.sql`
2. `docs/database/script/343_seed_fw_demo_user_and_module.sql`

Target: host/DB/`DB_PG_SCHEMA=eproc` dari `apps/api/.env`.

## ENV lokal

```env
FW_DEMO_MODE=true
FW_DEMO_USERNAME=demo
```

## Uji manual

1. Login developer → buka **Pengaturan Demo** → tambah persona
2. Logout → login `demo` / `demoeproc2026` → lihat petunjuk
3. Menu profil → pilih persona → nama `(Demo)` + menu RBAC persona
4. Insert data → cek `created_by` = user_id persona
5. Hentikan mode demo → kembali kosong
