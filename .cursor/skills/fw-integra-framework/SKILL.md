---
name: fw-integra-framework
description: Memahami arsitektur FW-Integra — RBAC, modul, action, schema DB. Acuan snapshot DDL docs/database/fw26-postgres-structure.sql (skill fw-fwintegra26-schema). API Node (Fastify) + TypeScript.
---

# FW-Integra Framework

## Agent — database

Larangan & kebijakan: `.cursor/rules/fw/01-core.mdc` §6a–§6b.

**PostgreSQL (proyek ini):** runtime DB **Postgres** (`pg`); baseline **`docs/database/fw26-postgres-structure.sql`** + **`docs/database/fw26-postgres-data.sql`**; skrip baru di **`docs/database/script/`** — **`README.md`**.

## Kapan dipakai

- Arsitektur FW-Integra (**Node + Vue 3** — default repo ini)
- Referensi dokumentasi: `docs/database/fw26-postgres-structure.sql`, `docs/database/fw26-postgres-data.sql`, `README.md`, `AGENTS.md`
- RBAC, modul, action
- Schema (`fw_users`, `fw_groups`, `fw_modules`, …) — **DDL:** `docs/database/fw26-postgres-structure.sql`

---

## Sumber Dokumentasi

**Dokumentasi teknis (repo ini):** `docs/database/fw26-postgres-structure.sql`, `docs/database/fw26-postgres-data.sql`, `README.md`, `AGENTS.md`.

| Dokumen | Isi |
|---------|-----|
| README.md · AGENTS.md | Indeks, stack, modul, kebijakan DB |
| **security-review-2026-07-05.html** (`docs/`) | Audit keamanan + status patch A1/B1/B2 |
| **security-ci-workflows.md** · **deployment-release.md** | Go-live keamanan, health HTTP 200/503 |
| **fw26-postgres-structure.sql** (`docs/database/`) | **Snapshot struktur** — DDL framework (`fw_*`) + modul boilerplate |
| **fw26-postgres-data.sql** (`docs/database/`) | **Data inisialisasi** baseline boilerplate |
| **DDL domain bisnis** (path per proyek) | Tabel produk (bukan `fw_*`) — skill **`domain-product-template`** |

---

## Arsitektur (repo ini)

- **API (`apps/api`):** Node.js — Fastify **`apps/api/`**, handler **`apps/mod/{module_id}/{module_id}.ts`**
- **`fw_modules`:** kolom **`module_id`** (kebab-case) **harus identik** dengan nama folder dan nama file di `apps/mod/`; kolom **`module`** (PascalCase) hanya label kelas/metadata — **bukan** path (sering dikira beda dengan folder). Rinci §6 **`01-core.mdc`**.
- **Web (`apps/web`):** Vue 3, Vite
- **Auth:** **JWT** (HS256, `apps/api/src/auth/jwt.ts`) — Bearer + klaim `sub`/`username`/`sid`; **`fw_jwt_revoked_jti`** untuk revoke; env **`FW_JWT_SECRET`**, dll. (`apps/api/.env.example`).
- **API:** `POST /api/m/{module_id}/{option}/{action}` — **`apps/api/src/routes/fwModule.ts`**
- **Payload:** `_t`/`_r`/`_v`/`data` (atau terenkripsi); **`_t` wajib** — anti-replay via **`FW_REPLAY_WINDOW`**, independen dari **`FW_ENCRYPT`** (`.cursor/rules/fw/01-core.mdc` §3).
- **Health:** `GET /health` — readiness DB; **503** saat down (`apps/api/src/routes/health.ts`).
- **Logging:** Pino JSON produksi — `apps/api/src/config/fastifyLogger.ts`, env **`LOG_LEVEL`**.
- **Isolasi pemanggilan dari Vue:** `useApi().module(moduleId, …)` pada suatu layar memakai **`moduleId` modul folder itu saja**; jangan memanggil **`module_id` lain** untuk data bisnis — proxy read-only / picklist di **`apps/mod/{module_id}/{module_id}.ts`** + RBAC. Rinci §1 **`01-core.mdc`**, checklist **`fw-integra-development`**.
- **RBAC:** **`apps/api/src/services/rbac.ts`** + middleware FW — tabel `fw_*` sama seperti dokumentasi schema
- **UI:** PrimeVue — `.cursor/rules/fw/03-ui-primevue.mdc`

**Kontrak klien:** `useApi()` + format response di **`apps/api/src/framework/apiResponse.ts`** / **`AGENTS.md`**.

---

## RBAC Hierarchy

```
User ── fw_group_has_users ──► Group
  │
  ├── fw_user_has_modules (override)
  ├── fw_user_has_actions (override)
  └── Group ── fw_group_has_modules
             └── fw_group_has_actions ──► (module_id, action_id)
```

**Prioritas:** override user > grup. Implementasi Node mengikuti logika setara (lihat `rbac.ts`).

---

## Modul & Action

- **module_id:** kebab-case dari nama fitur yang diminta (folder `apps/mod/{module_id}/`, contoh `inv-barang`, `ops-dashboard`). Prefiks produk opsional adalah konvensi proyek, bukan syarat framework.
- **action_id:** `{option}_{action}`
- **fw_modules.module:** PascalCase (nama registrasi)
- **Handler Node:** `handle(...)` di `apps/mod/{id}/{id}.ts` — **wajib** `authorize` per action

### Akses database (handler modul)

- **Node:** Knex / SQL terikat di **`apps/mod/{id}/{id}.ts`**

---

## Database Schema (ringkas)

Lihat [REFERENCE.md](REFERENCE.md).

| Tabel | Fungsi |
|-------|--------|
| fw_users | User |
| fw_groups | Grup |
| fw_modules | Modul menu |
| fw_actions | Action per modul |
| fw_group_has_users | User ↔ Grup |
| fw_group_has_modules | Grup → modul |
| fw_group_has_actions | Grup → (module_id, action_id) |
| fw_user_has_modules / fw_user_has_actions | Override user |
| fw_sessions | Sesi login |
| fw_log_activity | Log aktivitas modul |
| fw_referensi | Referensi `kategori` + `kode` + `label` |
| fw_module_tabs | Tab modul per user/sesi |
| fw_user_preferences | Key/value preferensi pengguna |

**Lengkap + kolom:** `docs/database/fw26-postgres-structure.sql` · skill **`fw-fwintegra26-schema`**.

---

## Mapping Legacy → Current

| Legacy | Current (repo ini) |
|--------|---------------------|
| Dispatcher monolit lama (`service.php` / setara) | `POST /api/m/{module_id}/{option}/{action}` (Fastify + loader modul) |
| App.ajax | `useApi().module(...)` |
| __allow | `useRbac().can(...)` |
| Modul PHP monolit | `apps/mod/{module_id}/{module_id}.ts` + `.vue` |

---

## Registrasi modul baru

`.cursor/rules/fw/01-core.mdc` §6a — checklist: **`fw-integra-development`**. Skrip `fw_group_has_*` **wajib** mencakup grup **`developer`** (otoritas penuh modul) selain grup domain/produk.

## Additional Resources

- **`fw-fwintegra26-schema`** — panduan kelompok tabel `fw_*` + JWT
- **`domain-product-template`** — DDL bisnis terpisah `fw_*`, prefiks tabel, menu/modul produk, FK audit ke `fw_users.user_id`, alur dokumen proses/schema — `fw/08-domain-product-template.mdc`
- **`ref-struktur-script-vue`** — acuan struktur `<script setup>` (`docs/RefStrukturScript.vue`)
- [REFERENCE.md](REFERENCE.md)
- `.cursor/skills/fw-integra-development/SKILL.md`
- `.cursor/rules/fw/01-core.mdc`, `fw/06-framework-docs.mdc`, `fw/07-fw-itg26-schema.mdc`, `fw/08-domain-product-template.mdc`
