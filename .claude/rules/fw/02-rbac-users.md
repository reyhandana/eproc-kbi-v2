<!-- Identitas fw_users, RBAC grup, meta JSON — tanpa tabel users/roles terpisah. -->


# FW-Integra — User, RBAC, dan meta

- **Jangan** menambahkan tabel `users` / `roles` terpisah untuk auth aplikasi ini. Identitas login = **`fw_users`** (PK string `user_id`).
- **Otoritas** = **`fw_groups`** + `fw_group_has_users` + `fw_group_has_actions` (+ override `fw_user_has_actions` / `fw_user_has_modules`). Daftar action = `fw_actions` per `module_id`. **Node:** otorisasi di **`apps/api/src/services/rbac.ts`** + middleware RBAC dispatcher.
- **Registrasi modul baru (skrip SQL):** selalu berikan juga **`fw_group_has_modules`** / **`fw_group_has_actions`** untuk grup **`developer`** (semua action modul tersebut), selain grup bisnis produk (mis. `ops-admin`, `inv-staff`) — **`.claude/rules/fw/01-core.md` §6a**. **`fw_modules.module_id`** = kebab-case dari nama fitur yang diminta (**tidak ada prefiks wajib** dari framework).
- **FK di data transaksi** ke pengguna: tipe **string** → **`fw_users.user_id`** (bukan BIGINT `users.id` pada skema lama).
- **Profil/institusi** tanpa kolom tetap di `fw_users` → **`fw_users.meta`** (JSON; model sudah `cast` array). Hindari duplikasi dengan `meta` kecuali perlu index/query — pertimbangkan kolom terpisah + sinkron.
- **`isadmin`** memengaruhi payload permission di boot; grup/action di DB harus konsisten agar `POST /api/m/...` lolos RBAC.
- Detail alur & contoh kunci `meta`: skill **`fw-rbac-fw-users`**.

Diagram & tabel `fw_*`: skill **`fw-integra-framework`** / snapshot DDL **`docs/database/fw26-postgres-structure.sql`**.

- **Tabel domain bisnis (selain `fw_*`):** FK/audit ke pengguna memakai **`fw_users.user_id`** — ikuti DDL di path yang ditetapkan per proyek; skill **`domain-product-template`**, rule **`fw/08-domain-product-template.md`**.
