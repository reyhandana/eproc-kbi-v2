---
name: fw-rbac-fw-users
description: >-
  Menyelaraskan model pengguna dan peran dengan FW-Integra: fw_users (kunci bisnis user_id string),
  grup RBAC (fw_groups, fw_group_has_actions). Modul FW memakai fw_users + fw_* (bukan tabel roles terpisah).
  Jika dump/fork lama punya users/roles paralel — jangan dipakai auth FW. Data profil tambahan di fw_users.meta (JSON).
  Dipakai saat menulis skrip SQL RBAC (skrip manual di `docs/database/script/`, bukan migrasi/seeder otomatis; lihat `.cursor/rules/fw/01-core.mdc` §6a),
  modul yang memfilter by user, atau saat user menyebut RBAC, fw_users, meta JSON, role, atau otoritas grup.
---

# FW-RBAC & fw_users.meta

## Acuan DDL proyek

- **`docs/database/fw26-postgres-structure.sql`** — definisi kolom `fw_users` (termasuk `id` bigint + **`user_id`** string unik), `meta`, `param01`–`param10`, FK audit, dll. (**PostgreSQL** — **`fw-fwintegra26-schema`**, **`README.md`**.)
- **Skrip SQL RBAC baru:** target **Postgres** — gunakan **`INSERT … ON CONFLICT DO NOTHING`**, subquery `WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = 'developer')`, atau blok `DO $$ … $$` bila perlu variabel — §6a **`01-core.mdc`**.
- **DDL tabel bisnis (di luar `fw_*`):** kolom audit (`created_by`, `updated_by`, dll.) mengacu **`fw_users.user_id`** — rujuk file SQL domain di repo; konvensi di skill **`domain-product-template`**.
- **Peran bisnis vs grup RBAC:** dipetakan ke **`fw_groups.group_id`** + junction `fw_*` — dokumentasikan matriks menu/hak per produk di dokumen yang dirujuk skill **`domain-product-template`** (bukan tabel `roles` terpisah untuk otoritas modul FW).

## Prinsip

1. **Identitas login & RBAC modul FW-Integra:** tabel **`fw_users`** — kunci bisnis **`user_id` (string)**. (Di dump ITG26 ada juga kolom `id` bigint; rujuk file SQL.)
2. **Otoritas modul:** tabel **`fw_*`** (grup, action, junction) — implementasi Node: `apps/api/src/services/rbac.ts`. Jangan mengganti pola ini dengan tabel `roles` terpisah untuk hak modul FW.
3. **Data tambahan** (institusi, preferensi, ID eksternal, snapshot profil bisnis): **`fw_users.meta`** (JSON; di Node diparse ke objek, lihat tipe `FwUserRow` di `apps/api/src/auth/`). Gunakan struktur konsisten, misalnya:

```json
{
  "lembaga_id": 12,
  "external_subject_id": null,
  "profil_ringkas": { "gelar": "dr.", "spesialisasi": "..." }
}
```

4. Kolom **`param01`–`param10`** ada untuk konvensi legacy FW; utamakan **`meta`** untuk field baru agar tidak habis slot param.

## Migrasi dari skema SQL dokumen / fork lama

- Ganti setiap `user_id BIGINT REFERENCES users(id)` (jika ada di dump lama) menjadi **`user_id` VARCHAR** (panjang sama dengan `fw_users.user_id`, biasanya 32) **`REFERENCES fw_users(user_id)`** atau tanpa FK jika DB tidak mendukung — tetap konsisten di aplikasi.
- Hapus dependensi ke `roles` untuk permission modul; **mapping peran dokumen** → `fw_groups`.
- **Token API (Node):** **JWT** (HS256) — klaim `sub` = `user_id`, `username`, `sid` = `fw_sessions.session_id`; denylist **`fw_jwt_revoked_jti`**. Konfigurasi **`FW_JWT_*`** di `apps/api/.env`; kode **`apps/api/src/auth/jwt.ts`**.

## Alur otoritas di kode modul

- **Node (repo ini):** handler modul di `apps/mod/{module_id}/{module_id}.ts` memanggil **`authorize()`** dari `apps/api/src/services/rbac.ts` dengan `user_id` string — `action_id` di DB memakai underscore, mis. `data_list`.
- Menu sidebar: modul muncul jika user punya akses modul lewat boot/menu (grup/override), selaras implementasi backend.

## Checklist cepat

- [ ] FK transaksi memakai string `user_id` ke `fw_users`
- [ ] Hak akses modul FW memakai **`fw_*` RBAC**, bukan tabel `roles` terpisah
- [ ] Field bisnis tambahan di `meta` + dokumentasi kunci di komentar atau skrip SQL bila perlu
- [ ] Grup + `fw_group_has_modules` / `fw_group_has_actions` untuk modul baru lewat `docs/database/script/*.sql` (eksekusi manual), selaras §6a — **wajib sertakan grup `developer`** (semua action modul) selain grup bisnis; skrip: header **`DB_PG_SCHEMA`**, tabel **`{DB_PG_SCHEMA}.pengenal`** (nilai dari `apps/api/.env`)
