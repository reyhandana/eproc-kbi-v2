# FW-Integra — API Node (Fastify)

API: **Fastify** + **TypeScript** + **Knex** — database default boilerplate: **PostgreSQL** (`pg`). Driver lain didukung lewat `DB_CLIENT` setelah paket dipasang manual.

## Driver database opsional

Hanya **`pg`** yang ter-install default. Untuk client lain, pasang driver lalu set `DB_CLIENT` di `.env`:

| `DB_CLIENT` | Pasang manual |
|-------------|----------------|
| `pg` | (default — sudah ada) |
| `better-sqlite3` | `npm install better-sqlite3 -w fw-integra-server` |
| `mysql2` | `npm install mysql2 -w fw-integra-server` |
| `mssql` | `npm install tedious -w fw-integra-server` |

**Konfigurasi pengguna (`fw_users`), RBAC, domain bisnis, dan variabel lingkungan:** lihat **`README.md`** di root repositori dan **`docs/database/script/README.md`**. Untuk aturan domain produk (DDL bisnis, prefiks tabel, menu/RBAC, alur dokumen proses): lihat **`.cursor/skills/domain-product-template/SKILL.md`**.

## Menjalankan

```bash
cd apps/api
cp .env.example .env
npm install   # dari akar repo
npm run dev
```

Atau dari root repo: `npm run server:dev` (atau `npm run dev:all` untuk UI + API sekaligus).

- Cek: `GET http://127.0.0.1:3002/health` — body JSON kontrak `ApiResponse`; **`HTTP 200`** bila DB up (`result.status`: `ready`, `result.db`: `up`), **`HTTP 503`** bila DB down (`result.status`: `unavailable`). Field `result.version` hanya di non-production atau bila `FW_HEALTH_PUBLIC=true`.

**Logging:** produksi memakai Pino JSON (`apps/api/src/config/fastifyLogger.ts`); level via **`LOG_LEVEL`** (default `info`). Development: logger Fastify default.

## Build produksi

```bash
npm run build
npm start
```

Dari root: `npm run server:build` lalu `npm run server:start` (entry: `artifact/api/index.js`).

Compile API → **`artifact/api/`** (bukan di dalam `apps/api/`). Modul Node → **`artifact/mod/`**.

Deploy bundle: `npm run build:dist` → `cd dist/server && node index.js`.

## Endpoint

| Metode | Path | Auth | Keterangan |
|--------|------|------|------------|
| `GET` | `/health` | Tidak* | DB ping; **200** = siap (`ready`/`up`), **503** = DB down (`unavailable`/`down`) |
| `GET` | `/api/auth/login-captcha` | Tidak | Captcha login opsional |
| `POST` | `/api/auth/login` | Tidak | JWT (HS256) + bcrypt + `fw_sessions`; body plain wajib `_t` (anti-replay); set `FW_JWT_SECRET` (≥32 karakter) |
| `POST` | `/api/auth/logout` | Bearer | Revoke `jti` + tutup sesi (`fw_sessions`) |
| `PUT` | `/api/auth/profile` | Bearer | Update profil / ganti password (JSON) |
| `POST` | `/api/auth/profile/avatar` | Bearer | `multipart/form-data`, field `avatar` |
| `GET` | `/api/fw/boot` | Bearer JWT; `X-Session-Id` kosong atau sama dengan klaim `sid` | Menu tree, config, permissions |
| `POST` | `/api/m/:module/:option/:action` | Bearer JWT; `X-Session-Id` kosong atau sama dengan `sid` | Dispatcher modul |
| `GET` | `/api/dev-file-explorer/preview` | URL bertanda tangan | Streaming media preview |

### Modul Node

- Lokasi: **`apps/mod/{module_id}/{module_id}.ts`** — nama file mengikuti **`module_id`** (kebab-case).
- Build: `npm run server:build` menjalankan `tsc -p ../mod/tsconfig.node.json` → keluaran ke **`artifact/mod/`**.
- Ekspor **default** objek dengan `handle(knex, ctx, option, action, params)`; `ctx.authorize` disediakan dispatcher.

```bash
npm test
```

## Struktur

| Path | Keterangan |
|------|------------|
| `src/config/fastifyLogger.ts` | Pino produksi (JSON, redaksi, `LOG_LEVEL`) |
| `src/config/env.ts` | Variabel lingkungan & koneksi DB |
| `src/config/paths.ts` | Resolver path monorepo / deploy |
| `src/db/knex.ts` | Singleton Knex |
| `src/auth/jwt.ts` | JWT access token (HS256), denylist `fw_jwt_revoked_jti` |
| `src/services/rbac.ts` | RBAC + permission hash (CRC32) |
| `src/services/boot.ts` | `GET /api/fw/boot` |
| `src/middleware/fwRbac.ts` | RBAC untuk dispatcher |
| `src/services/moduleLoader.ts` | `import()` dinamis `artifact/mod/` |
| `src/framework/apiResponse.ts` | `ok`, `list`, `sendError`, … |
| `../mod/{module_id}/{module_id}.ts` | Handler modul TypeScript |

Kontrak respons: `apps/api/src/framework/apiResponse.ts` · **`AGENTS.md`**.
