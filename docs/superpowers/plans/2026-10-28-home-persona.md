# Home Persona Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tujuh modul beranda persona `home-*` dengan chrome yang sama seperti `vendor-dashboard` / `dashboard`, plus first-load per grup. `dashboard` (tim pengadaan) dan `vendor-dashboard` (vendor) tidak diubah isinya.

**Architecture:** Satu folder `apps/mod/{module_id}/` per persona. Handler tipis + service live/dummy + Vue orkestrator + `*HomeView`. Isolasi: Vue hanya `module(MODULE_ID, …)`. First-load lewat `fw_groups.meta.first_load_module`.

**Tech Stack:** Vue 3 `<script setup>`, PrimeVue, Knex, Node `tsx --test`, SQL Postgres di `docs/database/script/`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-28-home-persona-design.md`
- `module_id` tanpa prefiks `eproc-` (rule 24)
- Vue tidak memanggil `module('modul-lain', …)` (rule 01 §1)
- Live/dummy field identik (rule 13); **tanpa** switch demo di UI
- Komentar satu baris di atas fungsi/state (01-core)
- SPEC + CHANGELOG per `module_id` (rule 22)
- Skrip SQL ditulis dulu; **jangan dieksekusi** sampai user konfirmasi target + nama skrip (rule 23)
- Commit hanya jika user meminta
- Jangan ubah `DEFAULT_HOME_MODULE_ID` di `apps/web/resources/js/utils/fwStartupModule.js`
- Jangan rename `dashboard` atau `vendor-dashboard`
- Acuan file: `apps/mod/dashboard/` (internal + instansi) dan `apps/mod/vendor-dashboard/` (chrome)

## File map per modul baru `{id}`

| File | Peran |
|------|--------|
| `apps/mod/{id}/{id}.ts` | Dispatch `data.list` / `stats.summary` (+ `picklist.user_instansi` bila pakai instansi) |
| `apps/mod/{id}/{id}Service.ts` | Facade live/dummy |
| `apps/mod/{id}/{id}Source.ts` | Salin `dashboard/dashboardSource.ts` (rename fungsi) |
| `apps/mod/{id}/{id}Dummy.ts` | Tipe payload + dummy |
| `apps/mod/{id}/{id}ServiceLive.ts` | Query Knex |
| `apps/mod/{id}/helpers.ts` | Label/persen murni |
| `apps/mod/{id}/helpers.test.ts` | Tes helper + dummy |
| `apps/mod/{id}/{id}.vue` | Orkestrator |
| `apps/mod/{id}/components/{Id}HomeView.vue` | Presentasi |
| `apps/mod/{id}/{id}.css` | Salin `dashboard.css`; ganti `.module-dashboard` → `.module-{id}` |
| `docs/modules/{id}/SPEC.md` | Spec |
| `docs/modules/{id}/CHANGELOG.md` | Added |
| `docs/database/script/NNN_insert_{id}_module.sql` | Registrasi + RBAC |

## Scaffold SQL (isi `{id}`, Pascal, nama, deskripsi, grup pemilik)

```sql
-- Header: DB_PG_SCHEMA dari apps/api/.env; v_schema_default 'eproc'
--   bash ./script/run-pg-sql.sh docs/database/script/NNN_insert_{id}_module.sql

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES (
            '{id}', '{Pascal}', '{Nama menu}', '{Deskripsi}',
            '005;Dashboard;ti ti-layout-dashboard/', 'ti ti-home',
            1, 1, 'tab-no-close', {sort}, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module, name = EXCLUDED.name, description = EXCLUDED.description,
            menu = EXCLUDED.menu, icon = EXCLUDED.icon, active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu, onview = EXCLUDED.onview, sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('{id}', 'data_list', 'data', 'list', 'Akses {nama}', 0, NOW(), NOW()),
            ('{id}', 'stats_summary', 'stats', 'summary', 'Ringkasan {nama}', 0, NOW(), NOW()),
            ('{id}', 'user_instansi_picklist', 'picklist', 'user_instansi', 'Picklist instansi actor', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', '{owner_group}']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, '{id}', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = '{id}'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
```

Untuk `home-developer` / `home-admin`: action `user_instansi_picklist` **boleh dihilangkan** jika handler tidak memakai instansi.

## Scaffold handler internal (bukan sistem)

Salin `apps/mod/dashboard/dashboard.ts`. Ganti impor service, `MODULE` export, dan komentar. Tetap `dashboardInstansiPicklist` + `dashboardTenantOf` dari `_shared/eprocDashboardInstansi.js`.

## Scaffold Vue orkestrator

Salin `apps/mod/dashboard/dashboard.vue`. Ganti `MODULE_ID`, impor view/css, hapus `useProcurementProcess` kecuali persona yang membuka kertas kerja paket.

---

### Task 1: `home-unit-pemohon`

**Files:**
- Create: seluruh file map dengan `{id}=home-unit-pemohon`
- Create: `docs/database/script/422_insert_home-unit-pemohon_module.sql`
- Create: `docs/modules/home-unit-pemohon/SPEC.md` + `CHANGELOG.md`

**Interfaces:**
- Produces: `getUnitPemohonHomeSummary(knex, ctx, params) → UnitPemohonHomeSummary`
- Stats: `draft`, `menunggu`, `dikembalikan`, `disetujui_tahun`

- [ ] **Step 1: Tulis tes dummy + helper gagal**

Buat `helpers.test.ts`:

```typescript
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getUnitPemohonHomeSummaryDummy } from './home-unit-pemohonDummy.js';
import { bebanPersen } from './helpers.js';

describe('dummy home-unit-pemohon', () => {
    it('memuat field wajib', () => {
        const s = getUnitPemohonHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.draft, 'number');
        assert.equal(typeof s.stats.menunggu, 'number');
        assert.equal(typeof s.stats.dikembalikan, 'number');
        assert.equal(typeof s.stats.disetujui_tahun, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});
```

`helpers.ts`:

```typescript
/** Persen 0–100; total 0 → 0. */
export function bebanPersen(bagian: number, total: number): number {
    if (!total) return 0;
    return Math.round((bagian / total) * 100);
}
```

- [ ] **Step 2: Jalankan tes — gagal karena dummy belum ada**

Run: `cd apps/api && npx tsx --test ../mod/home-unit-pemohon/helpers.test.ts`  
Expected: FAIL (modul dummy tidak ditemukan)

- [ ] **Step 3: Dummy + helper**

`UnitPemohonHomeSummary.stats`: `{ draft, menunggu, dikembalikan, disetujui_tahun }`.  
`daftar_kerja` baris: `{ request_id, kode, judul, status, status_severity }`.  
Dummy: 2 draf, 3 menunggu, 1 dikembalikan, 5 disetujui tahun ini.

- [ ] **Step 4: Tes hijau**

Run perintah Step 2. Expected: PASS

- [ ] **Step 5: Live query**

Di `home-unit-pemohonServiceLive.ts`, hitung dari `request` (cek `knex.schema.hasTable('request')`):

- Filter tenant lewat `ctx.tenantId` / join `organisasi` seperti modul `request` (bukan `fw_users.meta.tenant_id`).
- Scope: `request.user_id = ctx.userId` **atau** `pengusul_organisasi_id` / `organisasi_id` = organisasi jabatan aktif dari `getActorJabatanContext`.
- `draft` = `request_status = 'draft'`
- `menunggu` = `request_status IN ('dikirim','pending')`
- `dikembalikan` = `request_status = 'dikembalikan'`
- `disetujui_tahun` = `disetujui` dan `EXTRACT(YEAR FROM created_at) = tahun berjalan`
- `daftar_kerja`: ORDER dikembalikan dulu, lalu draft, limit 8
- `antrian`: PR menunggu, limit 8, `deep_link` modul `request-view`
- `perlu_tindakan`: dikembalikan + draft lama (>7 hari)
- `aktivitas`: `audit_log` entity request milik user, limit 8, bila tabel ada

Facade + source + handler: pola `dashboard.ts` (termasuk `picklist.user_instansi`).

- [ ] **Step 6: Vue**

Eyebrow: `Portal pemohon`. KPI labels: Draf / Menunggu / Dikembalikan / Disetujui tahun ini.  
Akses cepat: `request`, `request-edit`, `plan`, `prakondisi`.  
Klik baris → `openModule('request-view', …)` dengan `request_id` (composable `useRequestView` jika sudah ada di web; else `openModule`).

- [ ] **Step 7: SQL 422 + SPEC**

Scaffold SQL: `{id}=home-unit-pemohon`, Pascal `HomeUnitPemohon`, nama `Beranda Pemohon`, owner `unit-pemohon`, sort 1.  
SPEC: aktor `developer` + `unit-pemohon`; bukan tanggung jawab = analitik `dashboard-permintaan`.

Jangan eksekusi SQL di task ini.

---

### Task 2: `home-approver`

**Files:** `apps/mod/home-approver/**`, `docs/database/script/423_insert_home-approver_module.sql`, `docs/modules/home-approver/*`

**Interfaces:**
- Produces: `getApproverHomeSummary` → stats `{ menunggu, tertunda, diputus_minggu, antrian }`
- Consumes: `listPendingForUser` dari `apps/mod/_shared/eprocApproval.ts`

- [ ] **Step 1: Tes dummy gagal**

```typescript
const s = getApproverHomeSummaryDummy({});
assert.equal(typeof s.stats.menunggu, 'number');
assert.ok(Array.isArray(s.antrian));
assert.ok(s.antrian.length <= 8);
```

- [ ] **Step 2: Dummy + helper umur tugas**

```typescript
/** Hari tertunda dari created_at vs today YYYY-MM-DD. */
export function hariTertunda(createdAt: string | null, today: string): number {
    if (!createdAt) return 0;
    const a = createdAt.slice(0, 10);
    const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
    return Math.max(0, Math.round(ms / 86400000));
}
```

Dummy: menunggu 4, tertunda 1, diputus minggu 2, antrian 4 baris.

- [ ] **Step 3: Tes hijau**

Run: `cd apps/api && npx tsx --test ../mod/home-approver/helpers.test.ts`  
Expected: PASS

- [ ] **Step 4: Live**

`listPendingForUser(knex, ctx)` → `menunggu = length`, `tertunda` = tugas umur ≥ 3 hari, `antrian` = 8 pertama.  
`diputus_minggu`: count `audit_log` / `approval` milik user 7 hari bila tabel ada; else 0.  
Deep-link: fungsi yang sama dengan `deepLinkForTipeDokumen` di `apps/mod/dashboard/helpers.ts` — **salin** ke helper lokal (jangan impor folder `dashboard`).

- [ ] **Step 5: Vue**

Eyebrow `Portal persetujuan`. Akses cepat: `request-approval`, `plan-approval`, `inbox`, `request-inbox`.  
Klik antrian → `openModule` dari deep_link (salin `moduleIdFromDeepLink` dari `dashboard.vue`).

- [ ] **Step 6: SQL 423 + SPEC**

Owner `approver`, sort 2, nama `Beranda Approver`.

---

### Task 3: `home-approver-pengadaan`

**Files:** `apps/mod/home-approver-pengadaan/**`, `424_insert_home-approver-pengadaan_module.sql`, `docs/modules/home-approver-pengadaan/*`

**Interfaces:**
- Stats: `{ review_paket, pr_masuk, paket_berjalan, monitoring }`

- [ ] **Step 1: Tes dummy** — field `review_paket`, `pr_masuk`, `paket_berjalan`, `monitoring`

- [ ] **Step 2: Dummy + tes hijau**

- [ ] **Step 3: Live**

Tenant dari instansi actor.  
`review_paket`: count `paket` status `disetujui` / `draft` / `pending` (yang memang masuk Review Paket — samakan filter list `procurement-paket-view` bila ada helper; jangan impor folder `paket`, salin kondisi whitelist status).  
`pr_masuk`: count `request` `disetujui` di instansi (baca `request` + `organisasi`).  
`paket_berjalan`: `paket_status IN ('published','berjalan','evaluasi')`.  
`monitoring`: sama dengan PR pending/dikirim se-instansi.  
Daftar kerja: paket review limit 8. Akses cepat: `request-inbox`, `procurement-paket-view`, `dashboard-procurement`, `request-monitoring`.

- [ ] **Step 4: Vue + SQL 424 + SPEC**

Owner `approver-pengadaan`, sort 3, nama `Beranda Approver Pengadaan`. Eyebrow `Portal pengadaan`.

---

### Task 4: `home-legal`

**Files:** `apps/mod/home-legal/**`, `425_insert_home-legal_module.sql`, `docs/modules/home-legal/*`

**Interfaces:**
- Stats: `{ draf, menunggu, aktif, selesai_tahun }` dari `contract`

- [ ] **Step 1–2: Dummy tes**

- [ ] **Step 3: Live**

`knex.schema.hasTable('contract')`. Filter `tenant_id` dari actor.  
`draf` = `contract_status = 'draft'`  
`menunggu` = `pending_approval`  
`aktif` = `active` / `suspended`  
`selesai_tahun` = `completed`/`closed` tahun berjalan  
Daftar: draf + pending, limit 8. Klik → `openModule('contract-view', …)` (composable `useContractView` bila ada).  
Akses cepat: `contract-closure`, `contract-view`, `contract`, `inbox`.

- [ ] **Step 4: Vue + SQL 425 + SPEC**

Owner `legal`, sort 4, nama `Beranda Legal`. Eyebrow `Portal legal`.

---

### Task 5: `home-executive`

**Files:** `apps/mod/home-executive/**`, `426_insert_home-executive_module.sql`, `docs/modules/home-executive/*`

**Interfaces:**
- Stats: `{ rup_disetujui, pr_disetujui, paket_berjalan, kontrak_aktif }`
- **Jangan** panggil service `dashboard-eksekutif`; query Knex sendiri (agregat ringkas, tanpa chart/insight)

- [ ] **Step 1–2: Dummy tes**

- [ ] **Step 3: Live**

Tahun berjalan. Tenant actor.  
`rup_disetujui`: count `plan_item` status disetujui/final tahun itu (cek nama kolom status di live `dashboard-eksekutif/dashboardServiceLive.ts` — **salin kondisi**, jangan impor folder itu).  
`pr_disetujui`: `request_status = 'disetujui'` tahun itu.  
`paket_berjalan`: `published`/`berjalan`/`evaluasi`.  
`kontrak_aktif`: `contract_status = 'active'`.  
Akses cepat: `dashboard-eksekutif`, `dashboard-procurement`, `laporan`, `inbox`.  
Tidak ada chart ApexCharts.

- [ ] **Step 4: Vue + SQL 426 + SPEC**

Owner `executive`, sort 5, nama `Beranda Eksekutif`. Eyebrow `Portal pimpinan`. SPEC: bukan pengganti `dashboard-eksekutif`.

---

### Task 6: `home-developer`

**Files:** `apps/mod/home-developer/**`, `427_insert_home-developer_module.sql`, `docs/modules/home-developer/*`

**Interfaces:**
- Stats: `{ pengguna_aktif, modul_aktif, sesi, jejak_hari_ini }`
- Tanpa `picklist.user_instansi` kecuali UI butuh (default: tidak)

- [ ] **Step 1–2: Dummy tes**

- [ ] **Step 3: Live — hanya `fw_*`**

```typescript
const pengguna_aktif = Number((await knex('fw_users').where({ active: 1 }).count('* as c').first())?.c ?? 0);
const modul_aktif = Number((await knex('fw_modules').where({ active: 1 }).count('* as c').first())?.c ?? 0);
```

Sesi: jika `fw_sessions` punya `logout_at` / `active`, hitung sesi hidup; else count `created_at >= now()-24h`.  
Jejak: `fw_log_activity` `created_at::date = CURRENT_DATE` bila tabel ada.  
`perlu_tindakan`: modul `active=0` yang onmenu, atau 0.  
Akses cepat: `dev-modules`, `user-group-management`, `config-engine`, `log-user-activity`.

Handler: authorize + summary saja (tanpa tenant pengadaan).

- [ ] **Step 4: Vue + SQL 427 + SPEC**

Owner `developer` saja pada FOREACH (array `['developer']`). Sort 6, nama `Beranda Pengembang`. Eyebrow `Portal pengembang`.  
SQL tetap grant `developer` (wajib).

---

### Task 7: `home-admin`

**Files:** `apps/mod/home-admin/**`, `428_insert_home-admin_module.sql`, `docs/modules/home-admin/*`

**Interfaces:**
- Stats **identik bentuk** `home-developer` (boleh salin query live ke file sendiri — jangan impor `home-developer`)
- Pintasan berbeda

- [ ] **Step 1–2: Dummy tes** (field sama: `pengguna_aktif`, `modul_aktif`, `sesi`, `jejak_hari_ini`)

- [ ] **Step 3: Live** — query `fw_*` mandiri di `home-adminServiceLive.ts`

- [ ] **Step 4: Vue**

Eyebrow `Portal admin`. Akses cepat: `config-engine`, `user-group-management`, `master-organisasi`, `konfigurasi-tampilan`.  
Jangan tautkan `dev-db-explorer` / `code-module`.

- [ ] **Step 5: SQL 428 + SPEC**

Owner `admin-sistem`, sort 7, nama `Beranda Admin`. Grant `developer` + `admin-sistem`.

---

### Task 8: First-load + cabut `dashboard` dari unit-pemohon + katalog

**Files:**
- Create: `docs/database/script/429_home_persona_first_load.sql`
- Modify: `apps/mod/presentation/content.ts` (daftar `MODULES`)
- Modify: `docs/modules/presentation/CHANGELOG.md`
- Modify: `docs/modules/rbac-eproc/SPEC.md` + `CHANGELOG.md` (first-load)
- Modify: `docs/modules/dashboard/SPEC.md` — hapus klaim unit-pemohon memakai `dashboard` sebagai beranda

- [ ] **Step 1: Skrip 429**

```sql
-- Cabut grant dashboard dari unit-pemohon
DELETE FROM {schema}.fw_group_has_actions
 WHERE group_id = 'unit-pemohon' AND module_id = 'dashboard';
DELETE FROM {schema}.fw_group_has_modules
 WHERE group_id = 'unit-pemohon' AND module_id = 'dashboard';

-- First-load (timpa nilai lama persona ini)
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-developer'), updated_at = NOW()
 WHERE group_id = 'developer';
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-admin'), updated_at = NOW()
 WHERE group_id = 'admin-sistem';
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-unit-pemohon'), updated_at = NOW()
 WHERE group_id = 'unit-pemohon';
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-approver'), updated_at = NOW()
 WHERE group_id = 'approver';
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-approver-pengadaan'), updated_at = NOW()
 WHERE group_id = 'approver-pengadaan';
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-legal'), updated_at = NOW()
 WHERE group_id = 'legal';
UPDATE {schema}.fw_groups SET meta = COALESCE(meta, '{}'::jsonb)
  || jsonb_build_object('first_load_module', 'home-executive'), updated_at = NOW()
 WHERE group_id = 'executive';
-- tim-pengadaan + vendor tidak diubah
```

Tulis sebagai `DO $$` + `format('%I.fw_groups', v_schema)` seperti skrip 378.

- [ ] **Step 2: Katalog penjelasan**

Di `MODULES` (setelah `mod('dashboard', …)` jika ada; jika belum, tambahkan semua `home-*`):

```typescript
mod('home-developer', 'Beranda pengembang', 'Dasbor & laporan', 'Beranda setelah login untuk pengembang.', [G.dev]),
mod('home-admin', 'Beranda admin', 'Dasbor & laporan', 'Beranda setelah login untuk admin sistem.', [G.dev, G.sys]),
mod('home-unit-pemohon', 'Beranda pemohon', 'Dasbor & laporan', 'Beranda pekerjaan unit pemohon.', [G.unit]),
mod('home-approver', 'Beranda approver', 'Dasbor & laporan', 'Beranda tugas persetujuan.', [G.appr]),
mod('home-approver-pengadaan', 'Beranda approver pengadaan', 'Dasbor & laporan', 'Beranda review paket dan PR masuk.', [G.tim]), // G tidak punya approver-pengadaan — tambahkan ke const G
mod('home-legal', 'Beranda legal', 'Dasbor & laporan', 'Beranda handoff kontrak.', [G.legal]),
mod('home-executive', 'Beranda eksekutif', 'Dasbor & laporan', 'Beranda pimpinan; analitik tetap di dasbor eksekutif.', [G.ex]),
```

Tambah `G.apprProc: 'approver-pengadaan'` di objek `G`. Pakai itu untuk `home-approver-pengadaan`.  
Tes `catalogIssues()` harus `[]`. Tes “menyebut setiap folder modul” harus ikut folder baru.

- [ ] **Step 3: Isolasi**

Run: `npm run verify:module-isolation`  
Expected: PASS

- [ ] **Step 4: Jangan eksekusi SQL**

Setelah semua file ada, tanyakan konfirmasi user untuk menjalankan **berurutan**:

1. `422_insert_home-unit-pemohon_module.sql`
2. `423_insert_home-approver_module.sql`
3. `424_insert_home-approver-pengadaan_module.sql`
4. `425_insert_home-legal_module.sql`
5. `426_insert_home-executive_module.sql`
6. `427_insert_home-developer_module.sql`
7. `428_insert_home-admin_module.sql`
8. `429_home_persona_first_load.sql`

Target: `DB_HOST` / `integra_app` / schema `eproc` dari `apps/api/.env`.

Setelah apply: login tiap persona, pastikan tab pertama = `home-*` (kecuali tim-pengadaan/`dashboard` dan vendor/`vendor-dashboard`).

---

## Urutan kerja yang disarankan

Task 1 dulu (pola lengkap). Task 2–7 bisa paralel setelah Task 1 merged. Task 8 terakhir (butuh semua folder + SQL 422–428).

## Self-review

| Spec | Task |
|------|------|
| Tujuh `home-*` | 1–7 |
| First-load + cabut unit-pemohon dari `dashboard` | 8 |
| Tidak rename dashboard/vendor-dashboard | Global |
| Executive analitik tetap | Task 5 akses cepat |
| Developer/admin = KPI sistem | Task 6–7 |
| Isolasi Vue | Global + Task 8 verify |
