<!-- Skema database FW-Integra 26 — acuan snapshot DDL docs/database/fw26-postgres-structure.sql (fw_*, domain). Bukan mengganti 01-core §6a–§6b. -->


# FW-Integra 26 — data framework

## Sumber struktur

- **Snapshot baseline (PostgreSQL):** **`docs/database/fw26-postgres-structure.sql`** (DDL) + **`docs/database/fw26-postgres-data.sql`** (data inisialisasi) — tabel `fw_*`, modul boilerplate, sample domain. Restore via **`psql`** atau skrip **`script/init-pg-boilerplate.sh`** — **`README.md`**. Denylist JWT Node: **`fw_jwt_revoked_jti`** (dibuat/dipakai lewat `apps/api/src/auth/jwt.ts`).
- **Skrip baru `docs/database/script/`:** **dialek Postgres**, encoding **UTF-8**.
- **Nama file skrip:** disarankan prefiks **nomor urut** (`01_`, `02_`, …) — `.claude/rules/fw/01-core.md` §6a.
- **Detail kolom & FK:** baca langsung snapshot atau inspeksi DB runtime; jangan menduga kolom/tabel yang tidak tertulis di dump.

## Inti untuk kode backend

1. **Auth & RBAC modul FW-Integra:** `fw_users` (**`user_id`** string), `fw_groups`, `fw_modules`, `fw_actions`, junction/override (`fw_group_has_*`, `fw_user_has_*`), `fw_sessions`, `fw_log_activity`, dan tabel `fw_*` terkait.
2. **Token API (runtime Node):** **JWT** + **`fw_jwt_revoked_jti`** (denylist `jti`) — `apps/api/src/auth/jwt.ts`.
3. **Fork lama:** jika muncul tabel paralel `users` / `roles` / `sessions` / `user_tokens` di dump lama — **jangan dipakai auth FW**; utamakan `fw_users` + JWT.

## Kebijakan SQL

- Perubahan skema: skrip manual di `docs/database/script/` + eksekusi setelah konfirmasi user (atau pengembang manual). Rinci: `.claude/rules/fw/01-core.md` §6a–§6b.
- **Skrip `docs/database/script/`:** header komentar wajib menjelaskan bahwa **nama schema** harus selaras dengan environment **`DB_PG_SCHEMA`** di `apps/api/.env` (koneksi Knex / `search_path`). Di badan skrip, rujuk objek dengan **`{DB_PG_SCHEMA}.pengenal`** — baca nilai aktual dari env; jangan hardcode nama schema.

## Skill

- `.claude/skills/fw-fwintegra26-schema/SKILL.md` — ringkasan tabel `fw_*` + JWT.
