---
name: fw-integra-development
description: "Membangun modul dan fitur FW-Integra — isolated-modular, single API dispatcher, RBAC. Backend TypeScript di apps/mod/ + apps/api/. Aktif saat modul, API, RBAC, atau apps/api/."
license: MIT
---

# FW-Integra Development

## Agent — database

Ikuti `.cursor/rules/fw/01-core.mdc` §6b (akses DB agent) dan §6a (skrip SQL manual). **Tidak ada MCP Postgres wajib** — agent boleh memakai tool DB yang tersedia, atau `psql`/shell. **Mutasi/eksekusi skrip:** konfirmasi user dulu (sebut target koneksi + nama skrip). Baca **`DB_PG_SCHEMA`** dari `apps/api/.env` sebelum inspeksi/menulis SQL. SSOT skrip: **`docs/database/script/`**. Acuan struktur dari snapshot DDL **`docs/database/fw26-postgres-structure.sql`** (**`fw-fwintegra26-schema`**). **Domain bisnis (tabel non-`fw_*`):** skill **`domain-product-template`**.

**PostgreSQL (repo ini):** skrip baru di **`docs/database/script/`** — **dialek Postgres** (§6a `01-core.mdc`): idempoten dengan **`ON CONFLICT DO NOTHING`**; encoding **UTF-8**. Skrip: header menyebut **`DB_PG_SCHEMA`**; tabel/objek ditulis **`{DB_PG_SCHEMA}.pengenal`** (baca nilai dari `apps/api/.env`; jangan hardcode nama schema).

## When to Apply

- Membuat modul baru (handler `*.ts` + Vue)
- Mengubah/menambah action di modul existing
- API format, payload, response
- RBAC, actions, groups
- Debugging alur request/response modul
- Referensi: `.cursor/rules/fw/01-core.mdc` (**§1 Isolated-Modular** wajib)

## Isolated-Modular (ringkas)

Rinci: **`.cursor/rules/fw/01-core.mdc` §1**. Empat lapisan:

| Lapisan | Inti |
|--------|------|
| UI → API | `.vue` hanya `module(MODULE_ID, …)` milik folder modul |
| Kode | Dilarang impor `apps/mod/{A}` ↔ `apps/mod/{B}`; boleh `apps/mod/_shared` + shell `apps/web` |
| Data | Knex di handler sendiri (boleh join tabel yang sama dipakai modul lain) + action RBAC sendiri |
| Shell | Composable/`App*` global — bukan tempat komponen domain antar-modul |

**Whitelist file** di `apps/mod/{module_id}/`: wajib `{id}.ts` + `{id}.vue`; boleh `Edit` / `ActionEdit` / `-filter` / `.css` / `components/` / helper lokal / `template/`. **Jangan** taruh `.sql` di folder modul.

**`apps/mod/_shared`:** util/framework lintas modul; fitur → `_shared` boleh; `_shared` → folder fitur **dilarang**; single-owner domain → pindah ke folder modul (contoh sudah: profil → `fw-my-profile/`, welcome dashboard → `dashboard/`, dll. — rinci `01-core` §1).

**Bundel modul:** kode `apps/mod/{module_id}/` + skrip SQL di **`docs/database/script/`** (nama mengandung `{module_id}`). SQL **tetap** di `docs/database/script/`.

Alias Vite **`~modules/`** = `apps/mod/`.

### Verifikasi isolasi

Setelah mengubah impor / struktur `apps/mod/`, jalankan:

```bash
npm run verify:module-isolation   # cross-import folder + _shared → fitur + module('…') literal di Vue
npm run lint:modules              # ESLint boundaries (fw-mod/no-cross-module-import (+ Vue module call))
```

Skrip: [`script/verify-module-isolation.mjs`](script/verify-module-isolation.mjs) · config: [`eslint.config.mjs`](eslint.config.mjs).
## Quick Checklist Modul Baru

1. **API Node — TypeScript** `apps/mod/{nama}/{nama}.ts`:
   - Ekspor handler sesuai **`FwNodeModule`** (`apps/api/src/types/fwNodeModule.ts`); dispatch `option` / `action`.
   - **Wajib** otorisasi RBAC per action (`ctx.authorize` / `apps/api/src/services/rbac.ts` — selaras dispatcher).
   - Respons selaras **`apps/api/src/framework/apiResponse.ts`** + **`AGENTS.md`**; data bisnis: **Knex** / SQL terikat (hindari ORM sembarangan untuk domain).
   - **Komentar:** **wajib** satu baris di atas setiap fungsi bernama dan di atas variabel state/konstanta sesuai tabel **Wajib minimum** di `.cursor/rules/fw/01-core.mdc` → **Komentar kode**; tambah komentar **mengapa** pada blok SQL/agregasi/cabang bisnis non-trivial.
   - Build: `npm run server:build` → `artifact/mod/`.

2. **Frontend Vue** `apps/mod/{nama}/{nama}.vue`:
   - `useApi().module(moduleId, option, action, data)` — **`moduleId` harus identik** dengan nama modul / folder (`{nama}`); **dilarang** memanggil `module('modul-lain', …)` untuk data bisnis (picklist, list, dll.). Data dari “wilayah” modul lain → **action baru** di `{nama}.ts` + RBAC, lalu `module('{nama}', …)`.
   - `useRbac(moduleId).can(actionId)` untuk tombol/menu
   - Parsing list: `unwrapList(res.result)` — rule **`fw/11-module-api-response.mdc`**; `res.total` untuk paginasi
   - **UI (wajib):** pilih SSOT menurut jenis modul — rule **`fw/03-ui-primevue.mdc`** · skill **`primevue-development`**:
     - **Modul biasa** (list/detail/form): **`apps/mod/dev-ref-customer/`** — shell **header · body · footer**, `DataTable` native, token CSS, empty/loading/error.
     - **Dashboard** (KPI/chart/widget): **`apps/mod/dev-ref-dashboard-customer/`** — **tanpa** shell header/body/footer; full-scroll + live/demo (`fw-dashboard-data-source`).
     - **Jangan** acuan UI `fw-berita` / `dev-sample-*` untuk modul baru. Komponen `Ref*`/`Dash*` di acuan: **salin pola ke folder modul sendiri** (jangan impor lintas modul). Empty state tabel: aset global **`@/assets/fw-empty-table.png`** (`apps/web/resources/js/assets/`).
   - **Legacy (jangan pakai untuk modul baru):** `AppTable`, `AppStatusBadge`, `useFwFilterPanel`, formgrid/`Card` wrapper wajib — ikut **`03-ui-primevue.mdc`** / `dev-ref-customer`.
   - **Highlight search:** `RefHighlightText` / `AppHighlightText` + `appliedKeyword` — **`fw/10-table-search-highlight.mdc`**
   - **Error halaman:** `AppPageAlert` + `formatUserFacingError` — **`fw/16-user-facing-errors.mdc`**
   - **Toast / konfirmasi:** `useToast` / `useSwal` — bukan `alert`/`confirm`
   - **File `.vue` besar / struktur script:** `.cursor/rules/fw/04-vue-standards.mdc` §11–12 & §2a (**komentar wajib** per fungsi & `ref`/`reactive`/`computed`); **`docs/RefStrukturScript.vue`** — urutan blok; skill **`ref-struktur-script-vue`**; isi nyata: `useApi` / `useRbac`
   - **Tanggal / mata uang di UI:** SSOT **`apps/web/resources/js/utils/formatters.js`** — template boleh `{{ x | formatDate('HARI_DMY') }}`; script: `useUtils()`; jangan helper format lokal di modul — skill **`fw-formatters-utils`**, rule **`fw/09-formatters-utils.mdc`**

3. **Database — skema, seed, registrasi modul (SQL manual)**:
   - **Postgres:** skrip baru **`utf8`/UTF-8**, sintaks Postgres; seed idempoten **`ON CONFLICT DO NOTHING`** (sesuaikan constraint unik).
   - Baseline DB: **`docs/database/fw26-postgres-structure.sql`** + **`docs/database/fw26-postgres-data.sql`** (**PostgreSQL**).
   - DDL/seed/registrasi modul **tidak** melalui migrasi otomatis — **file `.sql`** di **`docs/database/script/`** saja (bukan di dalam `apps/mod/{module_id}/`).
   - **Nama file SQL:** disarankan **prefiks nomor urut** (`01_…`, `02_…`) + deskripsi yang **mengandung `{module_id}`** — urutan eksekusi jelas; rinci **`.cursor/rules/fw/01-core.mdc` §6a** + §1 *Bundel modul*.
   - Registrasi modul: `docs/database/script/insert_{module_id}_module.sql` (boleh `NN_insert_{module_id}_module.sql`)
   - Urutan: `fw_modules` → `fw_actions` → `fw_group_has_modules` → `fw_group_has_actions`; idempoten Postgres: **`INSERT … ON CONFLICT DO NOTHING`**
   - Minimal action: `action_id = 'data_list'` (option `data`, action `list`)
   - **`fw_group_has_*`:** `group_id` valid di `fw_groups`. **Wajib** menyertakan grup **`developer`** untuk modul baru — **semua** action modul tersebut di `fw_group_has_modules` + `fw_group_has_actions` (tim dev harus bisa akses); lalu assign grup bisnis produk (mis. `ops-admin`, `inv-staff`) sesuai kebutuhan. Rinci **`.cursor/rules/fw/01-core.mdc` §6a**.
   - **Modul fitur domain bisnis:** selaraskan **`fw_modules.menu`** / **`sort_order`** / ikon dengan dokumen produk yang dipetakan di skill **`domain-product-template`** (path DDL bisnis, matriks menu, pemetaan peran ↔ **`fw_groups`**). **`module_id` mengikuti perintah pembuat modul**; prefiks produk opsional adalah konvensi proyek, bukan syarat framework.

4. **Folder modul** kebab-case. **`fw_modules.module_id`** harus **identik** dengan nama folder `apps/mod/{module_id}/` dan nama file `{module_id}.ts` / `{module_id}.vue` — itu pengikat ke API, RBAC, dan dynamic import UI. **`module_id` = nama fitur yang diminta** (contoh: `inv-barang`, `hr-karyawan`; **tidak ada prefiks wajib**). Kolom terpisah **`fw_modules.module`** (PascalCase) adalah nama kelas/metadata; **bukan** path — beda dengan `module_id` itu normal; jangan pakai kolom `module` untuk menyimpulkan nama folder. Salah isi `module_id` di DB vs nama folder (mis. `inv-stok` di DB vs folder `inventory-stock`, atau `eref-customer` vs `dev-ref-customer`) membuat modul gagal dimuat. Rinci: `.cursor/rules/fw/01-core.mdc` §6.

## API Contract

- Route: `POST /api/m/{module_id}/{option}/{action}`
- Request: `{ _t, _r, _v, data }` atau encrypted `{ _e, _t, _r, payload }`
- **Anti-replay:** `_t` wajib dan dalam window **`FW_REPLAY_WINDOW`** (detik, default 30) — jalur **plain** maupun terenkripsi (`assertPlainRequestReplay` / `checkReplay`); login plain juga wajib `_t`. **`FW_ENCRYPT=false`** tetap sah; enkripsi opsional untuk kerahasiaan payload, bukan syarat anti-replay.
- Response success: `{ success: true, result, message, _req_id, _ts }`
- List: `total`, `page`, `limit`, `pages`
- Error: `{ success: false, error: { code, detail } }` — termasuk `ERR_REPLAY_400` (timestamp invalid/expired)
- **Return handler & Vue:** wajib ikuti **`.cursor/rules/fw/11-module-api-response.mdc`** (tanpa `{ result: data }` berlapis; `unwrapList(res.result)` di `.vue`).

## Observability (API)

- **`GET /health`:** **HTTP 200** + `result.status: ready` / `result.db: up` bila DB OK; **HTTP 503** + `unavailable` / `down` bila DB gagal — LB/deploy wajib cek **status HTTP**, bukan hanya `success: true`.
- **Logging produksi:** Pino JSON via `apps/api/src/config/fastifyLogger.ts`; level **`LOG_LEVEL`**; redaksi field sensitif.

## Jangan

- Skrip registrasi modul yang **tidak** meng-assign grup **`developer`** (selain grup domain) — §6a `01-core.mdc`
- Route di luar dispatcher `POST /api/m/...` untuk modul
- Skip RBAC di handler
- **Web:** `useApi().module()` ke **`module_id` selain** folder modul yang sedang diedit
- **Impor lintas folder** `apps/mod/{modul_lain}/` dari handler/Vue modul lain; **`_shared` mengimpor folder fitur**
- Akses data boleh lewat **Knex** ke tabel yang sama, dari **`apps/mod/{ini}/{ini}.ts`** (bukan impor handler tetangga)
- Ubah signature `useApi.module()`, `useRbac.can()`, kontrak `apps/api/src/framework/apiResponse.ts` / `apps/api/src/services/moduleLoader.ts` tanpa koordinasi
- Andalkan migrasi/seeder framework untuk skema produksi — gunakan **`docs/database/script/*.sql`** (manual); jangan simpan `.sql` di `apps/mod/`
- Eksekusi/mutasi DB oleh agent tanpa konfirmasi user — §6b `01-core.mdc`
