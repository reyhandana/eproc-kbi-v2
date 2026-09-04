# E-Procurement Integra

Produk **e-procurement general** di atas **FW-Integra 2026** (Vue 3 + Fastify + PostgreSQL).

| Dokumen | Isi |
|---------|-----|
| `docs/requirement/` | BRD, PRD, FSD, Technical Spec, Stage Module Architecture |
| `docs/fw/` | Panduan framework untuk penulis requirement |
| `docs/plans/00-overview.md` | Indeks plan implementasi bernomor |
| `.cursor/skills/eproc-module-spec/` | Skill wajib SPEC.md + CHANGELOG.md per modul |

Repo Git: `git@git.integra.id:integra/eproc.git` (branch `development`). Sumber boilerplate: remote `fw26` → `git@git.integra.id:integra/fw26node-versi-02.git`.

---

# FW-Integra 2026 — Kerangka Aplikasi (Node + Vue)

Repo ini adalah **boilerplate FW-Integra** siap dikembangkan: web Vue, API Node, modul terisolasi, dan RBAC berbasis tabel **`fw_*`**.  
Remote boilerplate: `git@git.integra.id:integra/fw26node-versi-02.git`

| Lapisan | Teknologi | Lokasi |
|---------|-----------|--------|
| Web | Vue 3 · Vite · PrimeVue · Pinia · Tailwind | `apps/web/` |
| API | Node.js 20+ · Fastify · TypeScript · Knex | `apps/api/` |
| Modul | UI + handler per fitur | `apps/mod/{module_id}/` |
| Database | PostgreSQL | snapshot di `docs/database/` |

Domain bisnis (tabel non-`fw_*`, menu produk) ditambahkan di atas kerangka ini — konvensi di skill **`domain-product-template`**.

---

## Apa itu FW-Integra?

FW-Integra adalah kerangka aplikasi internal yang menekankan:

1. **Isolated-modular** — setiap fitur hidup di folder sendiri (`apps/mod/{module_id}`): UI Vue, handler API, aset, dan action RBAC terkait.
2. **Satu pintu API** — semua panggilan bisnis lewat dispatcher terpusat, bukan route per-modul.
3. **RBAC di database** — hak akses per modul/action di tabel `fw_*` (users, groups, modules, actions).
4. **Kontrak request/response seragam** — payload klien dan respons API mengikuti format framework (termasuk anti-replay dan opsi enkripsi).
5. **Baseline DB dari snapshot** — struktur + seed awal dari file SQL; perubahan skema/modul baru dicatat sebagai skrip di `docs/database/script/`.

Dengan pola ini, tim bisa menambah modul domain tanpa merombak shell aplikasi atau kontrak API inti.

---

## Alur aplikasi (global)

```text
Browser (Vue)
    │  login → JWT + sesi
    │  boot → menu, permission, preferensi UI
    ▼
POST /api/m/{module_id}/{option}/{action}
    │  auth → RBAC → handler modul
    ▼
PostgreSQL (fw_* + tabel domain)
```

- **Web** memanggil API lewat composable `useApi()`; Vite mem-proxy `/api` ke server Node saat development.
- **API** memuat handler dari `apps/mod/` (hasil build di `artifact/mod/`), menjalankan otorisasi, lalu mengembalikan respons standar framework.
- **Modul baru** = folder di `apps/mod/` + registrasi `fw_modules` / `fw_actions` / hak grup lewat skrip SQL.

Detail kontrak, aturan isolasi, dan pola kode: **`AGENTS.md`** serta `.cursor/rules/fw/`.

---

## Quick start

```bash
npm install
npm run db:init                 # bootstrap PostgreSQL + tulis .env
npm run db:apply-migrations     # sekali pasca-restore (idempoten)
npm run dev:all                 # UI + API → http://127.0.0.1:5173
```

| Keperluan | File | Catatan |
|-----------|------|---------|
| JWT | `apps/api/.env` | `FW_JWT_SECRET` (≥32 karakter) |
| Database | `apps/api/.env` | `DB_*`, `DB_PG_SCHEMA` |
| Proxy Vite | `.env` (root) | `FW_SERVER_PORT` sama dengan API (default `3002`) |

Tanpa `db:init`, salin `.env.example` → `.env` dan `apps/api/.env.example` → `apps/api/.env`, lalu restore:

1. `docs/database/fw26-postgres-structure.sql`
2. `docs/database/fw26-postgres-data.sql`

API saja: `npm run server:dev` · Web saja: `npm run dev`.

---

## Fitur kerangka

- Modul self-contained di `apps/mod/{module_id}` (Vue + TypeScript handler)
- Dispatcher tunggal `POST /api/m/...` dengan RBAC per action
- Autentikasi JWT + sesi framework
- Tema terang/gelap dan konfigurasi tampilan
- Tools developer (DB/file explorer, backup, manajemen modul & pengguna)
- Acuan UI: modul biasa → `dev-ref-customer`; dashboard → `dev-ref-dashboard-customer`
- Pesan error ramah pengguna di UI (`AppPageAlert` / `formatUserFacingError`)

---

## Inventaris modul

Repo menyertakan modul framework, tools developer, dan contoh/acuan UI.

### Framework

| `module_id` | Deskripsi |
|-------------|-----------|
| `dashboard` | Beranda aplikasi |
| `code-module` | Manajemen modul & menu |
| `konfigurasi-tampilan` | Tema, warna, sidebar, preferensi UI |
| `fw-berita` | Pengumuman / berita internal |
| `fw-chat` | Chat antar pengguna |
| `fw-inbox-message` | Kotak pesan |
| `fw-notifikasi` | Notifikasi sistem |
| `fw-my-profile` | Profil, kata sandi, spesimen TTD |
| `user-group-management` | Manajemen grup & hak akses |
| `log-user-activity` | Log aktivitas pengguna |
| `doc-teknis` | Dokumentasi teknis (mode dev) |

### Developer tools

| `module_id` | Deskripsi |
|-------------|-----------|
| `dev-modules` | CRUD `fw_modules` |
| `dev-module-user` | CRUD `fw_users` |
| `dev-user-groups` | Grup & assignment RBAC |
| `dev-user-otoritas` | Override otoritas per pengguna |
| `dev-backup-db` | Backup / restore database |
| `dev-db-explorer` | SQL explorer |
| `dev-file-explorer` | Penjelajah file server |

### Sample & acuan UI

| `module_id` | Deskripsi |
|-------------|-----------|
| `dev-sample-main` | Indeks modul contoh |
| `dev-sample-customer` | CRUD sample (pola lama) |
| `dev-sample-cutord` | Contoh dokumen CUTord (server) |
| `dev-sample-cutord-local` | CUTord mode lokal |
| `dev-ref-customer` | **Acuan UI** modul list/CRUD (shell header · body · footer) |
| `dev-ref-dashboard-customer` | **Acuan UI** dashboard (KPI, chart, tanpa shell) |

---

## Struktur repositori

```text
.
├── apps/
│   ├── web/          # SPA Vue (Vite)
│   ├── api/          # Fastify + TypeScript
│   └── mod/          # Modul fitur (*.vue + *.ts)
├── artifact/         # Output build (gitignored)
├── data/             # Storage & log lokal (dev)
├── dist/             # Paket deploy (gitignored)
├── docs/database/    # Snapshot Postgres + skrip SQL
├── script/           # Bootstrap DB, build, verifikasi modul
├── AGENTS.md         # Panduan teknis untuk agen / kontributor
└── README.md
```

---

## Database

| Artefak | Peran |
|---------|--------|
| `docs/database/fw26-postgres-structure.sql` | Snapshot DDL |
| `docs/database/fw26-postgres-data.sql` | Snapshot data inisialisasi |
| `docs/database/script/` | Skrip mutasi / registrasi modul (SSOT) |

Kebijakan singkat:

- Baseline dari snapshot di atas; mutasi harian lewat skrip bernomor di `script/` (mis. `003_….sql`).
- Modul baru: daftarkan `fw_modules` → `fw_actions` → hak grup (termasuk grup **`developer`**).
- Identitas pengguna aplikasi = **`fw_users.user_id`** (string); jangan menambah tabel `users` terpisah untuk auth FW.

Helper: `npm run db:init`, `npm run db:apply-migrations` (`script/run-pg-sql.sh`).

---

## Build & uji

```bash
npm run build:prod     # SPA + API + modul → artifact/
npm run build:dist     # paket deploy dist/
npm run typecheck      # TypeScript API
npm run test           # unit test API
npm run verify:modules # cek artefak modul
```

Production-like (SPA dilayani Node): set `FW_SPA_ENABLED=true` di `apps/api/.env`, lalu `npm run server:start`.

---

## Dokumentasi terkait

| Lokasi | Isi |
|--------|-----|
| `AGENTS.md` | Stack, konvensi modul, DB, UI SSOT, kebijakan agen |
| `.cursor/rules/fw/` | Aturan framework (inti, UI, RBAC, respons API, …) |
| `.cursor/skills/` | Skill domain (modul, PrimeVue, schema, dashboard, …) |
| `apps/api/README.md` | Endpoint & struktur API (bila ada) |
| `docs/database/script/README.md` | Konvensi skrip SQL |
| `docs/RefStrukturScript.vue` | Acuan struktur `<script setup>` |

---

## Keamanan (ringkas)

- Jangan commit `.env` / `apps/api/.env` atau secret (`FW_JWT_SECRET`, password DB, kunci enkripsi).
- Ganti secret sebelum produksi; pakai HTTPS di lingkungan live.

---

## Lisensi

Hak cipta dan lisensi mengikuti kebijakan pemilik repositori.

**Stack:** Node.js 20 · Vue 3 · Fastify 5 · PostgreSQL — **FW-Integra 2026**.
