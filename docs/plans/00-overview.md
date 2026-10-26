# 00 — Overview Implementasi Sistem E-Procurement

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement each plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun satu platform e-procurement general (plug-and-play metode & tahap) di atas FW-Integra, sesuai `docs/requirement/` dan batasan isolasi modul di `docs/fw/`.

**Architecture:** Modular monolith. Satu API Fastify, dispatcher `POST /api/m/{module_id}/{option}/{action}`. Domain hidup di `apps/mod/{module_id}/` (tanpa prefiks `eproc-`). Stage Registry hanya di dalam `paket`. Modul saling berinteraksi lewat tabel PostgreSQL (Knex), bukan panggilan handler/Vue lintas modul.

**Tech Stack:** Vue 3, Vite 7, PrimeVue 4, Pinia, Tailwind 4, Node 20+, Fastify 5, Knex, PostgreSQL, JWT + RBAC `fw_*`.

## Global Constraints

- `module_id` = folder = `{module_id}.ts` = `{module_id}.vue`; **tanpa** prefiks wajib `eproc-` (contoh: `bidding`, `master-data`).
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
| `master-data` *(obsolete — lihat split di bawah)* | [03](03-master-data.md) | 1 | Inti |
| `master-metode` | [03](03-master-data.md) | 1 | Inti |
| `master-tahap` | [03](03-master-data.md) | 1 | Inti |
| `master-pemetaan` | [03](03-master-data.md) | 1 | Inti |
| `master-jenis-pengadaan` | [03](03-master-data.md) | 1 | Inti |
| `master-kbli` | [03](03-master-data.md) | 1 | Inti |
| `master-profil-evaluasi` | [03](03-master-data.md) | 1 | Inti |
| `master-instansi` | struktur organisasi (eoffice port) | 1 | Inti |
| `master-organisasi` | struktur organisasi (eoffice port) | 1 | Inti |
| `master-user-instansi` | struktur organisasi (eoffice port) | 1 | Inti |
| `config-engine` | [04](04-config-engine.md) | 1 | Inti |
| `vendor` | [05](05-vendor.md) | 1 | Inti |
| `plan` | [06](06-rencana.md) | 1 (on/off) | Pluggable |
| `prakondisi` | [07](07-prakondisi.md) | 2 | Pluggable |
| `request` | [08](08-usulan.md) | 1 | Inti |
| `request-approval` | 08b approval PR | 1 | Inti |
| `paket` | [09](09-paket.md) | 1 | Inti (jantung stage engine; N:M `paket_request` + plan-only) |
| `tender` | [10](10-tender.md) | 1 | Inti |
| `bidding` | [11](11-bidding.md) | 1 | Inti (lelang = Fase 3) |
| `evaluasi` | [12](12-evaluasi.md) | 1–2 | Inti (`lowest_price` + Weighted/HEA/MPV/FPPMKL + sanggah) |
| `penetapan` | [13](13-penetapan.md) | 1 | Inti |
| `contract-closure` | [14](14-kontrak.md) | 1–2 | Inti — **penutupan** (menggantikan `kontrak`, retired); BAST di `contract-bast` |
| `contract` | [21](21-contract-management.md) | 1–3 | Inti CM — daftar hub; detail `contract-view`, form `contract-edit` |
| `contract-view` / `contract-edit` | [21](21-contract-management.md) | 1 | Inti CM — profil + form (onmenu=0) |
| `contract-bast` | [21](21-contract-management.md) | 0–1 | Inti CM — pemeriksaan dan BAST (+ `contract-bast-view`) |
| `contract-progress` | [21](21-contract-management.md) | 1 | Inti CM — progres terverifikasi |
| `contract-payment` | [21](21-contract-management.md) | 1–2 | Inti CM — termin, tagihan, sinkron bayar |
| `contract-warranty` | [21](21-contract-management.md) | 2 | Inti CM — garansi dan klaim |
| `contract-vendor-eval` | [21](21-contract-management.md) | 3 | Inti CM — kinerja (+ `contract-vendor-eval-edit`) |
| `contract-dashboard` | [21](21-contract-management.md) | 3 | Inti CM — KPI portofolio |
| `dashboard-procurement` | [15](15-dashboard.md) | 1 | Inti |
| `laporan` | [16](16-laporan.md) | 1 | Inti |
| `inventory` | [17](17-inventory.md) | 3 | Pluggable |
| `customer` | [18](18-customer.md) | 3 | Pluggable |
| `vendor-katalog` / `katalog-marketplace` / `katalog-review` / penawaran & kontrak katalog | [22](22-e-katalog.md) | Pluggable | E-Katalog gelombang A–C aktif (flag `katalog_enabled`) |
| Verifikasi ujung-ke-ujung | [19](19-verifikasi-sistem.md) | 1–3 | — |

## Urutan ketergantungan

```text
01 shared + approval  →  02 RBAC
        ↓
03 master-data (6 modul `master-data-*`, tabel `md_*`)  →  04 config-engine
        ↓
master-instansi → master-organisasi → master-user-instansi
        ↓
05 vendor
        ↓
06 plan (opsional)  →  07 prakondisi (Fase 2)
        ↓
08 request  →  09 paket (stage registry; N:M request + plan-only)
        ↓
   ┌────┼────┬──────────┐
10 tender  11 bidding  12 evaluasi
        └────┬──────────┘
             ↓
      13 penetapan  →  14 contract-closure (penutupan; modul kontrak retired)
             ↓
      21 contract management (`contract` + view/edit, `contract-bast` + bast-view,
         `contract-progress`, `contract-payment`, `contract-warranty`,
         `contract-vendor-eval` + eval-edit, `contract-dashboard`)
             ↓
      15 dashboard-procurement  →  16 laporan
             ↓
      19 verifikasi MVP
             ↓
      17 inventory / 18 customer (Fase 3)
             ↓
      22 e-katalog (pluggable; prasyarat vendor aktif)
```

## Fase rilis (PRD §9)

| Fase | Isi |
|------|-----|
| **1 MVP** | Plan 01–05, 06 (tipe `none` + satu jenis rencana), 08–11 (e-Bidding tanpa lelang), 12 (`lowest_price` + kerangka weighted), 13–16, 19 jalur happy-path — seed `075` apply 2026-09-07 |
| **2** | 07 prakondisi, formula Weighted/HEA/MPV/FPPMKL, sanggah, approval publik+OTP, pola kontrak A/C, Kick Off — **implemented 2026-09-07** (TTE tetap Fase 3) |
| **3** | 17 inventory + 18 customer + Reverse Auction + TTE internal + blast vendor — **implemented 2026-09-07** |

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
