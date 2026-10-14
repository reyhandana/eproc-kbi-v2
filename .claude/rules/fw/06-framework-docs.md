<!-- Mapping legacy → FW-Integra (Node + Vue di repo ini). Indeks docs/ (fw26-postgres-structure.sql, fw26-postgres-data.sql, README.md). Kontrak API — apps/api/src/framework/apiResponse.ts + AGENTS.md. -->


# FW-Integra — referensi dokumentasi & legacy

**Dokumentasi teknis (repo ini):** snapshot DDL **`docs/database/fw26-postgres-structure.sql`**, data inisialisasi **`docs/database/fw26-postgres-data.sql`**, `README.md`, `AGENTS.md`. **Keamanan & deploy:** **`docs/security-review-2026-07-05.html`**, **`docs/security-ci-workflows.md`**, **`docs/deployment-release.md`** (health **HTTP 200/503**, anti-replay **`_t`**). **Skema DB framework:** `.claude/rules/fw/07-fw-itg26-schema.md`, skill **`fw-fwintegra26-schema`**. **Skema domain bisnis (DDL):** path per proyek — `fw/08-domain-product-template.md`, skill **`domain-product-template`**. **Acuan struktur penulisan `<script setup>` modul:** `docs/RefStrukturScript.vue` — skill **`ref-struktur-script-vue`**, `fw/04-vue-standards.md` §12. **Kebijakan SQL & akses DB agent:** `.claude/rules/fw/01-core.md` §6a–§6b (mutasi wajib konfirmasi user; tidak ada MCP DB wajib); skrip `docs/database/script/`: header **`DB_PG_SCHEMA`**, objek terkualifikasi **`schema.pengenal`** — `07-fw-itg26-schema.md`. **Kontrak API:** `apps/api/src/framework/apiResponse.ts` + **`AGENTS.md`**.

> Folder `docs/fw-doc-teknis/` dan `docs/legacy/` **tidak ada** di branch boilerplate — gunakan referensi di atas.

## Mapping nama lama → current (repo ini)

| Nama / pola lama | Current |
|------------------|---------|
| Route per-modul / dispatcher monolit | `POST /api/m/{module_id}/{option}/{action}` (Fastify) |
| Ajax modul generik | `useApi().module(moduleId, option, action, data)` |
| Cek hak di UI | `useRbac(moduleId).can(actionId)` |
| Handler per fitur | `apps/mod/{module_id}/{module_id}.ts` + `.vue` |
| `fw_modules.module` PascalCase | Metadata registrasi (bukan path folder) |
| Dispatch `option` / `action` | `handle` di modul Node |
| Formatter tampilan | `apps/web/resources/js/utils/formatters.js` + `general.js` — rule **`fw/09-formatters-utils.md`**, skill **`fw-formatters-utils`** |

## RBAC (ringkas)

Prioritas: override user > grup. Detail: skill **`fw-integra-framework`**, snapshot DDL **`docs/database/fw26-postgres-structure.sql`**.

## Skill terkait

- `.claude/skills/fw-integra-framework/SKILL.md`
- `.claude/skills/fw-integra-development/SKILL.md`
- `.claude/skills/domain-product-template/SKILL.md` · `.claude/skills/ref-struktur-script-vue/SKILL.md`
