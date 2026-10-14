<!-- Inti FW-Integra — arsitektur modul, API dispatcher, payload/response, RBAC, SQL manual; API utama Node (TypeScript) di apps/api/; kontrak API di apps/api/src/framework/apiResponse.ts. -->


# FW-Integra — inti framework

Dokumen desain: `README.md` + `AGENTS.md`. Aturan UI PrimeVue: `.claude/rules/fw/03-ui-primevue.md`.

## IDENTITAS PROJECT

Repo ini memakai **API Node.js** untuk API FW-Integra:

- **Node.js** — Fastify di **`apps/api/`**; handler modul TypeScript **`apps/mod/{id}/{id}.ts`** (build: `npm run server:build`, output **`artifact/mod/`**). Kontrak HTTP untuk Vue: **`apps/api/src/framework/apiResponse.ts`** + **`AGENTS.md`**.
- **Web (`apps/web`):** Vue 3 (Composition API, `<script setup>`), Vite
- **State:** Pinia | **Auth:** **JWT** (HS256) di `Authorization: Bearer` — klaim `sub` = `fw_users.user_id`, `username`, `sid` = `fw_sessions.session_id`; revoke `jti` di **`fw_jwt_revoked_jti`**; konfigurasi **`FW_JWT_SECRET`** / `FW_JWT_ISS` / `FW_JWT_AUD` / `FW_JWT_EXPIRES_SEC` di **`apps/api/.env`** (`apps/api/src/auth/jwt.ts`). | **DB:** Knex di **`apps/api/`** — **proyek ini: PostgreSQL** (`DB_CLIENT=pg`, driver **`pg`**). Baseline DB: **`docs/database/fw26-postgres-structure.sql`** (DDL) + **`docs/database/fw26-postgres-data.sql`** (data inisialisasi). Mutasi harian lewat skrip **`docs/database/script/`** — lihat **`README.md`**.

## PRINSIP ARSITEKTUR — JANGAN DILANGGAR

### 1. Isolated-Modular

Setiap modul fitur/domain WAJIB self-contained di folder **`apps/mod/{module_id}/`** (kebab-case; nama folder = `fw_modules.module_id`). Isolasi **bukan** berarti satu modul = satu skema DB — yang diikat adalah UI, kode, dan URL dispatcher.

#### Empat lapisan isolasi

| Lapisan | Wajib | Dilarang |
|--------|--------|----------|
| **UI → API** | Di `.vue` modul, `useApi().module(moduleId, …)` memakai **`moduleId` = folder modul itu** (satu sumber: `const MODULE_ID = '…'`) | Memanggil `module('modul-lain', …)` untuk picklist/list/data bisnis (proxy lewat klien ke modul tetangga) |
| **Kode antar modul** | Helper/komponen hanya di folder modul yang sama atau lewat `apps/mod/_shared` (lihat di bawah) | Impor handler/fungsi/komponen dari `apps/mod/{A}` ke `apps/mod/{B}` (A ≠ B; keduanya bukan `_shared`) |
| **Data** | Query Knex/SQL ke tabel domain dari **handler modul sendiri**; boleh join tabel yang sama dipakai modul lain | Impor fungsi query dari file handler modul lain |
| **Shell app** | Composable/komponen global di `apps/web` (`AppTable`, `useApi`, dll.) dan util di `apps/mod/_shared` sesuai whitelist | Meletakkan komponen **domain** di `apps/web` hanya agar dibagikan antar modul |

**Jika layar butuh data “wilayah” modul lain:** tambahkan **action read-only / picklist** di `apps/mod/{module_id}/{module_id}.ts`, daftarkan `fw_actions` + `fw_group_has_actions`, lalu panggil `module(module_id_sendiri, …)` dari Vue — jangan memanggil URL `POST /api/m/{modul_lain}/…`.

#### Whitelist file di `apps/mod/{module_id}/`

| Status | File / folder |
|--------|----------------|
| **Wajib** | `{module_id}.ts` (handler Node), `{module_id}.vue` (UI utama) |
| **Boleh** | `{module_id}Edit.vue`, `{module_id}ActionEdit.vue`, `{module_id}-filter.vue`, `{module_id}.css` / `<style scoped>` minimal, subfolder `components/`, helper lokal (`*-helpers.ts`, `*-lib.ts`, dll.), `template/` |
| **Dilarang** | Impor lintas folder modul fitur; file `.sql` di dalam folder modul (SQL → `docs/database/script/` — lihat §6a + bundel di bawah) |

Alias Vite **`~modules/...`** = path ke `apps/mod/...` (bukan nama folder filesystem terpisah).

#### `apps/mod/_shared` — kontrak

Folder **`_shared`** adalah util/framework lintas modul, **bukan** modul fitur dan **bukan** tempat logika domain satu pemilik.

| | Aturan |
|--|--------|
| **Boleh** | Helper framework (paging/list, escape LIKE, error user-facing, sanitize HTML, path storage, appearance/boot framework, util tools yang memang dipakai bersama) |
| **Dilarang** | Service/domain yang hanya dipakai **satu** modul fitur (pindahkan ke folder modul itu); meletakkan picklist bisnis “milik” satu layar di sini hanya agar modul lain mengimpornya |
| **Arah impor** | Fitur → `_shared` **boleh**. `_shared` → `apps/mod/{modul_fitur}/` **dilarang**. Fitur → fitur lain **dilarang** |
| **Tetap di `_shared`** | Dipakai **≥2** modul fitur, atau dimuat dari `apps/api` sebagai shared artifact (contoh: util yang di-`require` lewat path `_shared` di route API) |

**Pola setelah refactor:** service/domain **satu pemilik** hidup di folder modul itu (bukan `_shared`). Contoh yang sudah dipindah: `dashboardWelcomeData` → `dashboard/`; `moduleFolderCopy` → `code-module/`; profil media/service → `fw-my-profile/`; `fwRealtimePublish` → `fw-inbox-message/`; `passwordReauthCache` → `dev-db-explorer/`. Tetap di `_shared` bila multi-konsumen atau artifact API (mis. `fwModuleHelpers`, `dbBackupImportService`, `devFileExplorerFs`, appearance, `devSampleCutordCore`).

Penegakan: skill **`fw-integra-development`**; **`npm run verify:module-isolation`**; **`npm run lint:modules`** (ESLint boundaries di `eslint.config.mjs`).

#### Pengecualian framework (bukan celah domain)

**Allowlist teknis** (bukan izin umum):

- Impor ke **`apps/mod/_shared`** dari modul fitur/tools sesuai kontrak di atas
- Shell **`apps/web`** (composable, `App*`, store, utils tampilan)
- Tools developer yang berbagi util **netral** lewat `_shared` yang sudah disetujui

**Bukan** pengecualian: modul domain/fitur memanggil `module('modul-lain', …)` atau mengimpor file dari folder modul tetangga “karena praktis”.

#### Bundel modul lengkap (kode + SQL)

Satu modul “lengkap” = kode di folder + skrip DB terkait, **lokasi terpisah**:

1. **Kode UI/API:** `apps/mod/{module_id}/`
2. **DDL / seed / registrasi RBAC:** **`docs/database/script/`** — SSOT; nama file baru sebaiknya mengandung `{module_id}` (boleh prefiks nomor, mis. `04_insert_{module_id}_module.sql`) — rinci §6a
3. **Jangan** menyimpan skrip `.sql` modul di dalam `apps/mod/{module_id}/`

### 2. Single API Dispatcher

SEMUA request API melewati SATU route:

`POST /api/m/{module_id}/{option}/{action}`

DILARANG membuat route per-modul di luar dispatcher Fastify (`apps/api/src/routes/fwModule.ts` dan pemuatan modul). Tetap **`POST /api/m/...`**.

### 3. Standar Request Payload

`{ "_t": timestamp_ms, "_r": "uuid-v4", "_v": "1.0", "data": {...params} }`

Field **`_t`** wajib ada dan dalam window **`FW_REPLAY_WINDOW`** (detik, default 30) — ditegakkan di jalur **plain** maupun terenkripsi (`assertPlainRequestReplay` / `checkReplay` di `apps/api/src/services/payload.ts` + `dispatcherPayload.ts`). Login plain juga mengirim `_t` (Vue `auth.js`).

Jika `FW_ENCRYPT=true`: `{ "_e":1, "_t":ts, "_r":"uuid", "payload":"base64(AES-GCM)" }`

API: params bisnis dari body `data` — parser & dekripsi di **`apps/api/src/services/dispatcherPayload.ts`** (dan layanan terkait).

### 4. Standar Response Format

`{ "success": bool, "message": str, "result": data|null, "_req_id": echo_r, "_ts": server_ts }`

List tambahkan: `total`, `page`, `limit`, `pages`

Error tambahkan: `"error": { "code": "ERR_XXX", "detail": "..." }`

**Node (apps/api):** bangun respons dengan **`apps/api/src/framework/apiResponse.ts`** (`sendFwSuccess`, kode error standar).

**Return handler & parsing Vue (wajib, cegah `result` berlapis):** `.claude/rules/fw/11-module-api-response.md` — array / `listResponse` di handler; `unwrapList(res.result)` + `res.total` di modul `.vue`.

### 5. RBAC Wajib di Setiap Action

Identitas RBAC memakai **`user_id`** string (`fw_users`).

**Node** — wajib memanggil otorisasi per action (`authorize` / middleware RBAC di **`apps/api/src/middleware/fwRbac.ts`** + **`apps/api/src/services/rbac.ts`**). Jangan lewati pengecekan.

DILARANG skip RBAC check.

### 6. Naming Convention

- **`fw_modules.module_id` vs folder `apps/mod/` — jangan disamakan dengan kolom `module`:**
  - **`module_id` (kebab-case):** satu-satunya pengidentitas yang dipakai untuk **path runtime** — harus **persis sama** dengan nama folder `apps/mod/{module_id}/`, nama file **`{module_id}.ts`** (handler Node), dan **`{module_id}.vue`** (komponen utama). Dipakai di URL dispatcher **`POST /api/m/{module_id}/{option}/{action}`**, RBAC (`fw_actions`, `fw_group_has_*`), boot menu, serta dynamic import UI (`import(\`~modules/${module_id}/${module_id}.vue\`)` di `apps/web/resources/js/stores/modules.js`). Jika di DB salah ketik (mis. `inv-stok` atau `eref-customer`) sedangkan folder **`inventory-stock`** / **`dev-ref-customer`**, **handler dan Vue tidak akan termuat** — itu kesalahan konfigurasi.
  - **`fw_modules.module` (PascalCase, contoh `DevUserGroups`, `FwBerita`):** nama **kelas / metadata** registrasi framework. **Tidak** menentukan path file dan **sengaja** berbeda dari `module_id` — folder dan file mengikuti **`module_id`**, bukan kolom `module`.
  - **`module_id` mengikuti nama fitur** (kebab-case) yang diminta — **tidak ada prefiks wajib** dari framework (contoh: `parameter-sistem`, `inv-barang`, `hr-karyawan`, `dev-ref-customer`). Prefiks produk opsional (mis. `inv-*`, `ops-*`) adalah **konvensi proyek**, bukan syarat framework — jangan mengganti nama yang diminta pengguna tanpa arahan eksplisit.
- Action ID: `{option}_{action}` (`user_list`, `group_insert`)
- Modul Node: ekspor handler sesuai **`FwNodeModule`** (`apps/api/src/types/fwNodeModule.ts`); **`module_id`**, nama folder, dan nama file selaras; kolom **`fw_modules.module`** PascalCase terpisah (bukan path).
- Vue composables: prefix `use` (`useRbac`, `useApi`)

### 6a. Skema database, data, seed — skrip SQL

- **Kebijakan proyek**: Perubahan **skema (DDL)**, **isi/seed data**, **registrasi modul & RBAC**, dan **mutasi data referensi** dicatat sebagai **skrip SQL** di `docs/database/script/` (nama deskriptif) sebagai SSOT. **Jangan** meletakkan file `.sql` di dalam `apps/mod/{module_id}/` — bundel modul = folder kode + skrip di path ini (§1 *Bundel modul*). Eksekusi ke database target boleh dilakukan agent (lihat §6b) atau pengembang — **jangan** mengandalkan migrasi framework untuk menerapkan perubahan itu di lingkungan pengguna.
- **Nama file & urutan eksekusi (disarankan):** awali nama file dengan **nomor urut** (biasanya **2–3 digit** dengan **nol di depan**: `01`, `02`, … atau `001`, `002`, …) agar urutan pembuatan/eksekusi terbaca di penjelajah file — contoh: `01_insert_inv_fw_groups.sql`, `02_insert_inv_barang_module.sql`, `03_insert_inv_master_data_modules.sql`. Setelah nomor, **underscore**, lalu deskripsi singkat (`snake_case`). Subfolder (mis. `sample_data_fase1/`) boleh memakai rangka nomor tersendiri. File lama tanpa prefix tetap sah; **file baru** sebaiknya mengikuti pola ini.
- **Acuan struktur framework DB (proyek ini):** snapshot DDL **`docs/database/fw26-postgres-structure.sql`** — detail tabel `fw_*` dan terkait; skill **`fw-fwintegra26-schema`**, rule **`fw/07-fw-itg26-schema.md`**. Data inisialisasi baseline: **`docs/database/fw26-postgres-data.sql`**.
- **Acuan struktur domain / bisnis:** DDL tabel bisnis (bukan `fw_*`) di path yang ditetapkan per proyek — isi tabel konfigurasi di skill **`domain-product-template`**; rule **`fw/08-domain-product-template.md`**. Konvensi umum: prefiks tabel produk, FK audit ke **`fw_users.user_id`** (string); pemisahan organisasi/cabang hanya jika dokumen proses bisnis + DDL produk mendefinisikannya.
- **Peran agent/kode**: **Menyediakan isi file `.sql`** (SSOT) dan boleh menerapkannya ke DB dev atas instruksi (§6b); jangan mengandalkan migrasi framework otomatis.
- **Registrasi modul + RBAC**: `docs/database/script/insert_{module_id}_module.sql` (boleh berprefiks nomor, mis. `04_insert_{module_id}_module.sql` — **sertakan `{module_id}` di nama file** agar bundel modul mudah dilacak). Urutan: `fw_modules` → `fw_actions` → `fw_group_has_modules` → `fw_group_has_actions`; idempoten di **Postgres**: **`INSERT … ON CONFLICT DO NOTHING`** (sesuaikan kunci unik/PK). `group_id` di `fw_group_has_*` harus ada di `fw_groups`. **Wajib:** untuk setiap modul baru, berikan juga otoritas penuh (`fw_group_has_modules` + `fw_group_has_actions` untuk **semua** `action_id` modul itu) kepada grup **`developer`** — agar tim pengembang selalu bisa mengakses modul di lingkungan dev; gunakan `WHERE EXISTS (SELECT 1 FROM {schema}.fw_groups WHERE group_id = 'developer')` (ganti `{schema}` = nilai **`DB_PG_SCHEMA`** dari `apps/api/.env`) bila skrip harus aman saat grup belum ada. Setelah itu, assign ke grup bisnis produk (mis. `ops-admin`, `inv-staff`) sesuai kebutuhan.
- **PostgreSQL (proyek ini) — skrip baru di `docs/database/script/`:** tulis **dialek Postgres**. **Header skrip:** sebut **`DB_PG_SCHEMA`** (`apps/api/.env`) — schema PostgreSQL untuk tabel framework (sama dengan `search_path` koneksi Node). **Isi SQL:** setiap rujukan tabel/type enum yang dituju skrip harus **terkualifikasi** `{DB_PG_SCHEMA}.pengenal` (baca nilai aktual dari `apps/api/.env`; jangan hardcode nama schema di rules/skills). Idempoten: **`INSERT ... ON CONFLICT DO NOTHING`** (atau kunci unik eksplisit). Encoding teks: **UTF-8** (default database Postgres). Tipe teks: `text` / `varchar`; collation mengikuti database — dokumentasikan bila peka huruf/locale khusus.
- **Seed data (Postgres) — hindari `record[]/unnest`**: jangan menulis seed memakai `unnest(ARRAY[ROW(...)]::record[])` karena dapat memicu error `ERROR: record type has not been registered`. Gunakan pola yang lebih kompatibel seperti `WITH ... AS (VALUES (...), (...))` atau `INSERT ... VALUES (...), (...)` lalu `ON CONFLICT ...`.
- **Minimal action**: Wajib `action_id = 'data_list'` (option `data`, action `list`).
- **Otorisasi**: Selaras bullet registrasi modul di atas — **`developer` tidak boleh terlewat** untuk modul baru; tambahkan grup bisnis lain sesuai matriks hak.

### 6b. Agent / asisten AI — akses & eksekusi database

Tidak ada saluran MCP database wajib di boilerplate ini. Agent boleh memakai tool DB yang tersedia di lingkungan user, atau `psql`/shell, dengan batasan di bawah.

- **Schema:** kualifikasi objek dengan **`{nilai DB_PG_SCHEMA}.pengenal`** — baca **`DB_PG_SCHEMA`** dari **`apps/api/.env`** sebelum inspeksi/menulis/menjalankan SQL; jangan mengasumsikan nama schema tetap.
- **Konfirmasi user — setiap mutasi/eksekusi skrip:** sebelum DDL/DML/seed/RBAC atau aksi merusak (drop, truncate, wipe, restore menimpa), **tanyakan** apakah user yakin; sebut **target koneksi** (host/database/schema) dan **nama skrip** atau ringkasan SQL. Jalankan **hanya** setelah user mengiyakan.
- **Baca-only (`SELECT`, introspeksi skema):** boleh tanpa konfirmasi bila hanya inspeksi/debug.
- **SSOT skrip:** tetap utamakan menulis/simpan `.sql` di `docs/database/script/`; eksekusi ke DB adalah penerapan, bukan pengganti pencatatan skrip.
- **Tes lokal:** `npm run test` untuk tes API Node dibolehkan.
- **`pg_dump` / `pg_restore`** (regenerate snapshot `fw26-postgres-*.sql` atau restore menimpa): wajib jelaskan tujuan + konfirmasi user dulu.

### 7. Error Code Standar

| Kode | HTTP | Situasi |
|------|------|------|
| ERR_AUTH_401 | 401 | Token invalid/expired |
| ERR_RBAC_403 | 403 | Tidak punya izin action |
| ERR_MODULE_404 | 404 | Module ID tidak ditemukan |
| ERR_ACTION_404 | 404 | Action tidak dikenal |
| ERR_VALIDATE_422 | 422 | Input tidak valid |
| ERR_REPLAY_400 | 400 | Timestamp di luar window |
| ERR_DECRYPT_400 | 400 | Payload gagal didekripsi |
| ERR_RUNTIME_500 | 500 | Exception tidak terduga |

Daftar ringkas: `ERR_AUTH_401` | `ERR_RBAC_403` | `ERR_MODULE_404` | `ERR_ACTION_404` | `ERR_VALIDATE_422` | `ERR_REPLAY_400` | `ERR_DECRYPT_400` | `ERR_RUNTIME_500`

Lempar dengan kode konsisten (`ERR_ACTION_404`, dll.) — di Node gunakan helper **`apiResponse`/`sendError`**; jangan mengubah nama kode tanpa koordinasi.

**Teks `message` untuk pengguna:** handler/service domain memakai **`apps/mod/_shared/fwUserFacingErrors.ts`** (`errValidate` / `errRbac` + **`FW_MSG`**; opsional `{DOMAIN}_MSG` di modul/domain) — isi pesan **bukan** untuk developer (tanpa nama tabel/fungsi internal). Vue: **`formatUserFacingError`** + **`AppPageAlert`** untuk error halaman — rule **`fw/16-user-facing-errors.md`**, skill **`fw-user-facing-errors`**.

## Alur request (modul)

1. Vue → `useApi().module(moduleId, option, action, payload)` — untuk modul fitur/domain, **`moduleId` = modul layar tersebut** (bukan modul lain); rinci §1 *Isolated-Modular*.
2. Axios `POST /api/m/{module}/{option}/{action}` + Bearer token
3. RBAC → 403 jika tidak berhak
4. **Node:** Fastify memuat handler dari **`artifact/mod/`** dan/atau sumber **`apps/mod/{id}/{id}.ts`** — **`apps/api/src/services/moduleLoader.ts`** — lalu handler → respons selaras kontrak di atas

## Konvensi file modul

Inventaris wajib/boleh/dilarang: **§1** (*Whitelist file* + *Bundel modul*). Ringkas: folder **`apps/mod/{module_id}/`** kebab-case; wajib `{module_id}.ts` + `{module_id}.vue`; ekspor handler sesuai **`FwNodeModule`** (`apps/api/src/types/fwNodeModule.ts`). SQL registrasi/DDL **bukan** di folder modul — **`docs/database/script/`** (§6a).

## Handler modul — pola Node (cuplikan)

Params dari `data` request. RBAC **wajib** di awal path yang menangani action.

```typescript
// Ringkas: lihat apps/mod/dashboard/dashboard.ts dan apps/api/src/services/moduleLoader.ts
await ctx.authorize(ctx.moduleId, `${option}_${action}`);
// dispatch option/action → return data untuk sendFwSuccess
```

## Web — useApi & useRbac

```javascript
const { module } = useApi();
const { can } = useRbac('dev-user-groups');
const res = await module('dev-user-groups', 'user', 'list', { page: 1 });
// List: Array.isArray(res.result) ? res.result : (res.result?.result ?? [])
```

## Security (ringkas)

- HTTPS; enkripsi payload **bukan** pengganti transport aman; **anti-replay `_t`** independen dari `FW_ENCRYPT` (window `FW_REPLAY_WINDOW`)
- JWT Bearer setiap request ke `/api/...`; header **`X-Session-Id`** kosong atau sama dengan klaim **`sid`** JWT (selaras `apps/api/src/auth/jwt.ts` + boot/dispatcher)
- RBAC per action di handler
- Jangan commit **`FW_JWT_SECRET`** atau `FW_ENCRYPT_KEY`

## KONVENSI KODE NODE (modul TypeScript)

- **Handler `apps/mod/{id}/{id}.ts`:** Knex / SQL parameter binding untuk data bisnis (modul domain: hindari pola ORM yang melanggar kebijakan SQL native).
- Payload, RBAC, format response: **`apps/api/src/framework/apiResponse.ts`** dan kontrak di `apps/api/src/`.

## KONVENSI KODE VUE 3

- Selalu `<script setup>`
- Composables untuk logika reusable; jangan fetch di template
- Font modul: `var(--fw-font-size-md)`
- UI/UX & layout modul: `.claude/rules/fw/03-ui-primevue.md`

## Komentar kode (Node & Vue)

- **Pemisah section** (`// ── … ──`, komentar HTML di template) — pertahankan untuk struktur file; rinci: `.claude/rules/fw/04-vue-standards.md`.

### Wajib minimum — dokumentasi ringkas per fungsi & variabel state

Kebijakan ini melengkapi pemisah section: **setiap** titik di bawah wajib punya **tepat satu baris** penjelasan (`/** … */` atau `//`) kecuali pengecualian yang disebut. Isi komentar: **peran / tujuan** atau **sumber nilai** — bukan menyalin ulang nama identifier secara literal.

| Lingkup | Wajib komentar satu baris di atas… | Pengecualian (tidak wajib baris sendiri) |
|--------|-------------------------------------|------------------------------------------|
| **API** (`apps/mod/**/*.ts`, `apps/api/src/**/*.ts` untuk kode aplikasi) | Setiap `function` / `async function` / `const namaFn = … =>` **bernama** di file (termasuk helper file-scope, bukan callback inlined satu baris di argumen). Setiap `const` / `let` **level modul** (top-level file). Setiap `const` / `let` **di dalam fungsi** yang menyimpan hasil query Knex/SQL, payload response, flag domain, atau objek/array yang dipakai lintas cabang fungsi. | Iterator (`i`, `j`, `idx`), `key` pada `for…of`/`map` bila isi loop sudah jelas. Binding yang hanya alias satu properti (`const id = row.user_id`) jika nama kolom sudah menjelaskan. Callback anonim satu baris yang hanya meneruskan (mis. `.filter(Boolean)`). |
| **Web** (`apps/mod/**/*.vue`, composable `apps/web/resources/js/composables/*.js` bila disentuh) | Setiap `function` / `const handleXxx = async ()` / helper bernama di `<script setup>`. Setiap `ref(…)`, `reactive(…)`, `computed(…)` yang memuat state atau derivasi UI. | Destructuring dari composable tunggal: **satu** komentar di atas **blok** binding berturut (mis. setelah pemisah COMPOSABLES) boleh menjelaskan keseluruhan, mis. `// Dispatcher API + RBAC modul ini`. Variabel penengah `e` pada `catch (e)` tidak wajib jika handler sudah berkomentar. |

Setelah wajib minimum terpenuhi, tambahan komentar **logika** (mengapa cabang ini, urutan wajib, workaround) tetap mengikuti bullet di bawah.

- **Variabel / konstanta / state (pelengkap):** jika masih ambigu setelah satu baris wajib — akronim, unit/waktu, batasan bisnis, asal response API — tambahkan informasi di baris yang sama atau baris kedua singkat.
- **Logika (cabang, loop, urutan langkah):** beri komentar **mengapa** untuk alur non-trivial, invariant, workaround, edge case domain, atau urutan yang harus dijaga.
- **Handler modul TypeScript (`apps/mod/**/*.ts`):** di atas blok query agregasi, transformasi data, atau aturan RBAC/bisnis yang tidak segera terlihat dari nama fungsi (selain satu baris wajib di atas fungsi itu sendiri).
- **Hindari:** komentar yang **hanya** mengulang identifier tanpa informasi baru; paragraf panjang; mengganti penamaan buruk dengan komentar panjang — utamakan nama baik + satu baris bermakna.

## FILE YANG TIDAK BOLEH DIUBAH STRUKTURNYA

- `apps/web/resources/js/composables/useApi.js` — jangan ubah signature `module()`
- `apps/web/resources/js/composables/useRbac.js` — jangan ubah signature `can()`
- **Node:** jangan ubah format response/kode error di **`apps/api/src/framework/apiResponse.ts`** dan kontrak muat-modul di **`apps/api/src/services/moduleLoader.ts`** tanpa migrasi menyeluruh.

Checklist modul baru, registrasi SQL, dan detail API: skill **`fw-integra-development`**. DDL bisnis & konvensi produk: **`domain-product-template`** (`fw/08-domain-product-template.md`).
