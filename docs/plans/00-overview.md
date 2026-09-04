# 00 — Overview Implementasi Sistem E-Procurement

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement each plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun satu platform e-procurement general (plug-and-play metode & tahap) di atas FW-Integra, sesuai `docs/requirement/` dan batasan isolasi modul di `docs/fw/`.

**Architecture:** Modular monolith. Satu API Fastify, dispatcher `POST /api/m/{module_id}/{option}/{action}`. Domain hidup di `apps/mod/eproc-*`. Stage Registry hanya di dalam `eproc-paket`. Modul saling berinteraksi lewat tabel PostgreSQL (Knex), bukan panggilan handler/Vue lintas modul.

**Tech Stack:** Vue 3, Vite 7, PrimeVue 4, Pinia, Tailwind 4, Node 20+, Fastify 5, Knex, PostgreSQL, JWT + RBAC `fw_*`.

## Global Constraints

- `module_id` = folder = `{module_id}.ts` = `{module_id}.vue`; prefiks produk `eproc-`.
- Vue hanya `module(module_id_sendiri, …)`. Handler boleh query tabel milik modul lain.
- Setiap modul: `docs/modules/{module_id}/SPEC.md` + `CHANGELOG.md` (skill `eproc-module-spec`).
- SQL idempoten di `docs/database/script/`, nomor **≥ 028**, header `DB_PG_SCHEMA`, `ON CONFLICT`.
- Konvensi tabel Tech Spec §6.0: PK `entitas_id`, kolom bisnis `entitas_atribut`, audit `created_by`/`updated_by`/`created_at`/`updated_at` → `fw_users.user_id`.
- Identitas login hanya `fw_users`; vendor dihubungkan lewat `vendor_user`.
- Group baru wajib + assign `developer` penuh.
- UI CRUD: `apps/mod/dev-ref-customer/`. Dashboard: `dev-ref-dashboard-customer`.
- Bahasa UI: Indonesia. Jangan hardcode rumus bobot / daftar metode / jumlah ronde.
- Snapshot `docs/database/fw26-postgres-*.sql` tidak diedit.
- Realtime lelang (Fase 3): polling atau kanal FW yang sudah ada; jangan bangun event bus lintas modul.

---

## Peta modul (Tech Spec §4)

| `module_id` | Plan | Fase | Inti / Pluggable |
|-------------|------|------|------------------|
| `_shared` (helper, bukan fw_module) | [01](01-shared-helpers.md) | 1 | Inti |
| RBAC groups + seed | [02](02-rbac-groups.md) | 1 | Inti |
| `eproc-master-data` | [03](03-eproc-master-data.md) | 1 | Inti |
| `eproc-config-engine` | [04](04-eproc-config-engine.md) | 1 | Inti |
| `eproc-vendor` | [05](05-eproc-vendor.md) | 1 | Inti |
| `eproc-rencana` | [06](06-eproc-rencana.md) | 1 (on/off) | Pluggable |
| `eproc-prakondisi` | [07](07-eproc-prakondisi.md) | 2 | Pluggable |
| `eproc-usulan` | [08](08-eproc-usulan.md) | 1 | Inti |
| `eproc-paket` | [09](09-eproc-paket.md) | 1 | Inti (jantung stage engine) |
| `eproc-tender` | [10](10-eproc-tender.md) | 1 | Inti |
| `eproc-bidding` | [11](11-eproc-bidding.md) | 1 | Inti (lelang = Fase 3) |
| `eproc-evaluasi` | [12](12-eproc-evaluasi.md) | 1 | Inti (`lowest_price`; formula lain Fase 2) |
| `eproc-penetapan` | [13](13-eproc-penetapan.md) | 1 | Inti |
| `eproc-kontrak` | [14](14-eproc-kontrak.md) | 1 | Inti (pola B dulu; A/C Fase 2) |
| `eproc-dashboard` | [15](15-eproc-dashboard.md) | 1 | Inti |
| `eproc-laporan` | [16](16-eproc-laporan.md) | 1 | Inti |
| `eproc-inventory` | [17](17-eproc-inventory.md) | 3 | Pluggable |
| `eproc-customer` | [18](18-eproc-customer.md) | 3 | Pluggable |
| Verifikasi ujung-ke-ujung | [19](19-verifikasi-sistem.md) | 1–3 | — |

## Urutan ketergantungan

```text
01 shared + approval  →  02 RBAC
        ↓
03 master-data  →  04 config-engine
        ↓
05 vendor
        ↓
06 rencana (opsional)  →  07 prakondisi (Fase 2)
        ↓
08 usulan  →  09 paket (stage registry)
        ↓
   ┌────┼────┬──────────┐
10 tender  11 bidding  12 evaluasi
        └────┬──────────┘
             ↓
      13 penetapan  →  14 kontrak
             ↓
      15 dashboard  →  16 laporan
             ↓
      19 verifikasi MVP
             ↓
      17 inventory / 18 customer (Fase 3)
```

## Fase rilis (PRD §9)

| Fase | Isi |
|------|-----|
| **1 MVP** | Plan 01–05, 06 (tipe `none` + satu jenis rencana), 08–11 (e-Bidding tanpa lelang), 12 (`lowest_price` + kerangka weighted), 13–16, 19 jalur happy-path |
| **2** | 07 prakondisi, formula Weighted/HEA/MPV/FPPMKL, sanggah, approval publik+OTP, pola kontrak A/C, Kick Off |
| **3** | 17 inventory, 18 customer, Reverse Auction, TTE, blast vendor |

## Checklist setiap plan modul

1. SPEC.md + CHANGELOG.md
2. Skrip SQL: tabel + `fw_modules` + `fw_actions` + group assignment
3. Handler `.ts` + `ctx.authorize`
4. Vue mengikuti `dev-ref-customer` / dashboard ref
5. `npm run server:build` + `npm run typecheck`
6. Uji RBAC (403 tanpa hak, 200 dengan hak)
7. Update changelog

## Dokumen sumber (baca sebelum eksekusi)

- `docs/requirement/01-BRD-Business-Requirement-Document.md`
- `docs/requirement/02-PRD-Product-Requirement-Document.md`
- `docs/requirement/03-FSD-Functional-Specification-Document.md`
- `docs/requirement/04-Technical-Specification.md`
- `docs/requirement/05-Stage-Module-Architecture.md`
- `docs/fw/00-FW-INTEGRA-GUIDE.md`
- `docs/fw/01-FW-INTEGRA-DB-RBAC.md`
- `docs/fw/02-FW-INTEGRA-MODULE-DEVELOPMENT.md`
