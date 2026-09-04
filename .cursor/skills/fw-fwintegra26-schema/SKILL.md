---
name: fw-fwintegra26-schema
description: Skema database FW-Integra 26 (fw-itg26) — tabel fw_*, RBAC, sesi, JWT denylist (PostgreSQL snapshot DDL docs/database/fw26-postgres-structure.sql). Aktif saat SQL, query Knex, modul backend, RBAC.
license: MIT
---

# FW-Integra 26 — struktur data (`fw-itg26`)

## Sumber kebenaran

- **Snapshot DDL baseline (PostgreSQL):** **`docs/database/fw26-postgres-structure.sql`** — tabel `fw_*`, modul boilerplate, sample domain. Data inisialisasi: **`docs/database/fw26-postgres-data.sql`**.
- **Skrip baru `docs/database/script/`:** **dialek Postgres**, teks **UTF-8** — §6a **`01-core.mdc`**. Restore cepat: **`README.md`** § Database.
- **Kebijakan agent:** §6b **`01-core.mdc`** — tidak ada MCP Postgres wajib; konfirmasi user sebelum mutasi; baca **`DB_PG_SCHEMA`** dari `apps/api/.env`; SSOT skrip di **`docs/database/script/`**. Acuan struktur dari file di repo.

**Konvensi skrip mutasi/seed di `docs/database/script/` (wajib saat menulis skrip baru atau mengubah skrip):**

1. **Header (komentar awal file):** sebut **`DB_PG_SCHEMA`** di `apps/api/.env` — itu identifier schema PostgreSQL tempat tabel `fw_*` (dan objek terkait) diharapkan; harus sama dengan yang dipakai koneksi aplikasi.
2. **Kualifikasi objek:** tulis **`{DB_PG_SCHEMA}.pengenal`** untuk setiap tabel/type yang disentuh (bukan nama tabel saja). Baca nilai **`DB_PG_SCHEMA`** dari `apps/api/.env`; jangan hardcode atau mengasumsikan nama schema tetap.

Gunakan file SQL ini untuk **nama kolom, tipe, FK, indeks**, dan objek lain yang benar-benar ada di snapshot — jangan menduga tabel yang tidak tertulis di dump.

---

## Kelompok tabel: framework FW (`fw_*`)

| Tabel | Peran singkat |
|-------|----------------|
| `fw_users` | Pengguna aplikasi; PK logis **`user_id`** (string); ada juga `id` bigint; profil **`meta` JSON**, `param01`–`param10`, `isadmin`, `active`. |
| `fw_groups` | Grup / peran RBAC. |
| `fw_group_has_users` | User ↔ grup. |
| `fw_modules` | Registrasi modul: **`module_id`** kebab-case = path **`apps/mod/{module_id}/`** + file **`{module_id}.vue`** / handler **`{module_id}.ts`** (wajib selaras); **`module`** PascalCase = nama kelas/metadata saja, **bukan** nama folder (sering dikira “nama DB beda folder” — lihat §6 **`01-core.mdc`**). |
| `fw_actions` | Aksi per modul; PK (`module_id`, `action_id`); kolom `option`, `action`, `log`. |
| `fw_group_has_modules` | Grup → modul. |
| `fw_group_has_actions` | Grup → (`module_id`, `action_id`). |
| `fw_user_has_modules` | Override user → modul. |
| `fw_user_has_actions` | Override user → aksi. |
| `fw_sessions` | Sesi login (`session_id`, `time_login` / `time_logout`, `kode_client`, …). |
| `fw_log_activity` | Log aktivitas modul (FK `session_id` → `fw_sessions`). |
| `fw_meta` | Meta/konfigurasi framework generik. |
| `fw_user_id_legacy_map` | Pemetaan ID legacy → `fw_users.user_id` (bila ada migrasi historis). |

**Dispatcher API** (`POST /api/m/{module}/{option}/{action}`) membaca hak dari kombinasi tabel di atas; handler Node: `apps/api/src/services/rbac.ts`.

---

## Autentikasi API (DDL acuan vs runtime Node)

| Tabel / artefak | Peran |
|-----------------|--------|
| `fw_jwt_revoked_jti` | Denylist **`jti`** setelah logout JWT (skrip **`docs/database/script/`** atau dibuat otomatis — `apps/api/src/auth/jwt.ts`). |
| `fw_jwt_refresh_tokens` | Refresh token (hash) per sesi — `apps/api/src/auth/refreshToken.ts`. |
| `fw_sessions` | Sesi framework; klaim JWT **`sid`** mengacu **`session_id`** di sini (masih aktif). |

**Implementasi JWT:** `apps/api/src/auth/jwt.ts` — HS256, env **`FW_JWT_*`**. Auth FW memakai **`fw_users`** + **`fw_sessions`** + JWT Bearer — **bukan** tabel `users` / `roles` / `sessions` generik.

**Catatan fork lama:** jika dump/fork masih memuat tabel paralel `users` / `roles` / `jobs` / `sessions` / `user_tokens`, **jangan dipakai untuk auth FW**.

---

## Domain & modul sample (di dump boilerplate)

| Tabel | Peran |
|-------|--------|
| `ex_customers`, `ex_orders` | Contoh data bisnis (sample/demo). |
| `fw_berita` | Konten modul berita. |
| `fw_notifikasi` | Notifikasi event sistem per pengguna (bell header). |
| `fw_inbox_message*` / `fw_chat_*` | Inbox & chat framework. |

DDL bisnis produk tambahan **bukan** di snapshot boilerplate — skill **`domain-product-template`**.

---

## Kapan memakai skill ini

- Menulis query **`Knex`** / SQL di `apps/mod/**/*.ts`.
- Registrasi modul / RBAC (`docs/database/script/*.sql` — **disarankan** prefiks nomor urut `01_`, `02_`, … di nama file, §6a `01-core.mdc`).
- Debugging FK, enum, atau kolom **`fw_users.meta`**.

## Skill terkait

- `fw-integra-framework` — arsitektur & RBAC konsep.
- `fw-rbac-fw-users` — `fw_users`, grup, meta.
- `fw-integra-development` — modul & API.
