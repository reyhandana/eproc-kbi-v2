# AGENTS — FW-Integra (Node + Vue)

Panduan agen untuk proyek ini. Aturan rinci framework: `.cursor/rules/fw/01-core.mdc` dan skill di `.cursor/skills/`.

> **Rules baseline frozen:** file `.cursor/rules/fw/00-*.mdc` … `16-*.mdc` (daftar di **`00-rules-immutability.mdc`**) **jangan diubah** tanpa izin eksplisit. Aturan baru = file baru **`{NN}_addon_{deskripsi}.mdc`** (nomor urut, prefiks `addon_`; disarankan mulai `20`). Skills: folder skill baru; jangan rewrite skill baseline tanpa izin.

> **Konteks Boilerplate:** Repo ini adalah boilerplate siap-pakai FW-Integra yang mencakup modul framework, developer tools, dan sample (**24 modul**). DDL bisnis produk **belum** ada di boilerplate — tambahkan di proyek fork lewat skill **`domain-product-template`** (isi path DDL bisnis + prefiks). Konsep organisasi/jabatan/multi-cabang **bukan** aturan framework; ikuti dokumen proses bisnis + DDL produk bila ada. Baseline database: restore **`docs/database/fw26-postgres-structure.sql`** (DDL) lalu **`docs/database/fw26-postgres-data.sql`** (data inisialisasi). Inventaris modul lengkap tersedia di `README.md` § *Inventaris Modul*.

## Stack

- **Web (`apps/web`):** Vue 3 (Composition API, `<script setup>`), Vite, PrimeVue, Pinia, Tailwind CSS v4 — di **`apps/web/`** (`apps/web/resources/`, `apps/web/index.html`, `apps/web/vite.config.js`).
- **API (`apps/api`):** Node.js 20+, Fastify di **`apps/api/`**.
- **Autentikasi API (Node):** JWT HS256 (`apps/api/src/auth/jwt.ts`); set **`FW_JWT_SECRET`** (≥32 karakter) di **`apps/api/.env`**. Header **`X-Session-Id`** harus kosong atau cocok dengan klaim **`sid`** di JWT.
- **Anti-replay & payload:** field **`_t`** wajib pada dispatcher dan login (window **`FW_REPLAY_WINDOW`**) — **tidak** bergantung **`FW_ENCRYPT=true`**; enkripsi payload opsional (`FW_ENCRYPT` / `VITE_ENCRYPT`).
- **Observability API:** **`GET /health`** mengembalikan **HTTP 503** saat DB down; logging produksi Pino JSON via **`LOG_LEVEL`** (`apps/api/src/config/fastifyLogger.ts`). Rinci: **`docs/security-review-2026-07-05.html`**, **`docs/deployment-release.md`**.
- **Modul:** UI di `apps/mod/{module_id}/*.vue`; handler API Node di **`apps/mod/{module_id}/{module_id}.ts`** (build: `npm run server:build` → `artifact/mod/`).
- **Konfigurasi:** **`apps/api/.env`** untuk runtime API (acuan `apps/api/.env.example`); `.env` di root untuk Vite / variabel `VITE_*` / proxy dev.
- **Layout monorepo:** **`docs/architecture-repo-layout.md`**.

## Pengembangan lokal

**Quick start + checklist environment:** [`docs/quick-start-dev.md`](docs/quick-start-dev.md).

- **UI + API:** `npm run dev:all` *(disarankan)* atau `npm run dev` + `npm run server:dev` terpisah. Vite mem-proxy **`/api`** ke Node (default `127.0.0.1:3002` — sesuaikan `FW_SERVER_PORT` di `.env` root dan `apps/api/.env`).
- **Hanya UI berubah:** `npm run build` di root jika perlu cek bundle; bila tidak terlihat di browser, pastikan dev server Vite jalan.
- **Produksi SPA lewat Node:** `npm run build` di root, lalu konfigurasi `FW_SPA_ENABLED` dan path di `apps/api/.env` (lihat komentar di file tersebut).

## Skills (aktifkan sesuai domain)

- **`fw-integra-development`** / **`fw-integra-framework`** — modul, dispatcher `POST /api/m/...`, RBAC, `apps/mod/`, `apps/api/`.
- **`primevue-development`** — komponen UI, layout, DataTable, dialog, pola PrimeVue.
- **`tailwindcss-development`** — utility Tailwind v4, styling.
- **`fw-rbac-fw-users`** — jika menyentuh `fw_users`, grup, atau skrip SQL RBAC.
- **`fw-fwintegra26-schema`** — struktur tabel framework dari snapshot DDL **`docs/database/fw26-postgres-structure.sql`**.
- **`domain-product-template`** — konvensi DDL bisnis eProcurement (terpisah `fw_*`), tabel tanpa prefiks produk, FK audit ke `fw_users.user_id`, registrasi modul/RBAC; rule **`fw/08-domain-product-template.mdc`**. Konfigurasi repo: nama produk E-Procurement Integra, skrip domain mulai **028**, `module_id` **tanpa** prefiks `eproc-` (lihat rule **`fw/24_addon_module-id-tanpa-eproc.mdc`**).
- **`eproc-module-spec`** — **wajib** saat membuat/mengubah modul domain: `docs/modules/{module_id}/SPEC.md` + `CHANGELOG.md` (flow, DB, hubungan modul). Rule **`fw/22_addon_eproc-module-spec.mdc`**. Plan implementasi: **`docs/plans/00-overview.md`**.
- **`ref-struktur-script-vue`** — pola `<script setup>` dari `docs/RefStrukturScript.vue` (selaras `04-vue-standards.mdc` §12).
- **`fw-formatters-utils`** — formatter SSOT `formatters.js`, **highlight pencarian tabel** (`highlight.js`, `AppHighlightText`); rules **`fw/09-formatters-utils.mdc`**, **`fw/10-table-search-highlight.mdc`**.
- **UI list / detail / form modul baru:** ikuti rule **`.cursor/rules/fw/25_addon_ui-standar-list-detail-form.mdc`** — acuan visual & struktur = **`apps/mod/plan/`** (daftar dengan kartu ringkasan + filter, detail hero + timeline, dialog dua kolom); mengalahkan acuan `dev-ref-customer` untuk modul biasa.
- **Form tambah/ubah modul transaksi:** ikuti rule **`.cursor/rules/fw/26_addon_form-tab-modul-transaksi.mdc`** — modul `{id}-edit` sebagai **tab penuh** (bukan dialog), acuan **`apps/mod/request-edit/`** dan **`apps/mod/plan-edit/`**; mengalahkan §5 dialog di rule 25.
- **Pola list / view / edit transaksi:** rule **`.cursor/rules/fw/28_addon_modul-list-view-edit.mdc`** — daftar `{id}`, detail kompleks `{id}-view`, form kompleks `{id}-edit`, form sederhana = dialog; preview dokumen PDF/gambar di view; acuan **`request` / `request-view` / `request-edit`**.
- **Dialog input / unggah berkas:** skill **`fw-form-dialog-standard`** + rule **`.claude/rules/fw/27_addon_dialog-input-standar.md`** — `AppFormDialog` (form + Ringkasan Data) dan `AppFileDropzone`; acuan `apps/mod/vendor-edit/`.
- **Tabel / UI modul baru:** SSOT dual — rule **`fw/03-ui-primevue.mdc`**: modul biasa → **`apps/mod/dev-ref-customer/`** (shell header/body/footer, `DataTable`); dashboard → **`apps/mod/dev-ref-dashboard-customer/`** (tanpa shell). Jangan default ke `AppTable` / `AppStatusBadge` / `useFwFilterPanel` (legacy).
- **`fw-dashboard-data-source`** — dashboard live vs dummy + acuan UI `dev-ref-dashboard-customer`; rule **`fw/13-dashboard-data-source.mdc`**, composable `useFwDashboardSource.js`.
- **`fw-icons`** — PrimeIcons, Tabler subset (`ti ti-*`); legacy FA → Tabler; `fw_modules.icon`, `AppIconPicker`, `fwIcons.js`; rule **`fw/15-fw-icons.mdc`**.
- **`fw-user-facing-errors`** — pesan error dan teks info/petunjuk UI ramah pengguna: `fwUserFacingErrors.ts` (API, `apps/mod/_shared/`), `formatUserFacingError` + `AppPageAlert` (web); `Message` info tanpa nama tabel/kolom; rule **`fw/16-user-facing-errors.mdc`**.
- **Codegraph** — `.codegraph/` (index lokal; di-exclude `.gitignore`). Jalankan `codegraph init -i` setelah clone.

## Konvensi

- Ikuti pola file yang sudah ada di folder sejenis; nama variabel/fungsi deskriptif. **`fw_modules.module_id`** (kebab-case) wajib sama dengan folder `apps/mod/{module_id}/` dan nama file `{module_id}.vue` / `{module_id}.ts` — **nama `module_id` mengikuti perintah / nama fitur**; prefiks produk opsional adalah konvensi proyek, bukan syarat framework. Kolom **`fw_modules.module`** (PascalCase) hanya nama kelas/metadata, bukan path — `.cursor/rules/fw/01-core.mdc` §6.
- **Vue modul domain:** `useApi().module()` hanya ke **`module_id`** folder modul itu; jangan memanggil **`module_id` lain** dari `.vue` — data dari modul/konsep lain dilayani lewat **action baru** di **`{module_id}.ts`** + RBAC (`.cursor/rules/fw/01-core.mdc` §1, `04-vue-standards.mdc` §3a).
- **Respons modul API:** handler return array / `listResponse` (bukan `{ result: await … }`); Vue pakai `unwrapList(res.result)` + `res.total` untuk paginasi — rule **`fw/11-module-api-response.mdc`**.
- **Komentar kode:** **wajib** satu baris dokumentasi ringkas di atas setiap fungsi bernama dan variabel state utama (web: `ref` / `reactive` / `computed`; API: top-level & hasil query/flag domain di fungsi — lihat pengecualian di tabel). Tambahkan komentar **mengapa** pada logika non-trivial (aturan bisnis, workaround, urutan wajib). Pemisah section: `04-vue-standards.mdc` / `ref-struktur-script-vue`. Detail: `.cursor/rules/fw/01-core.mdc` (**Komentar kode**, subbagian **Wajib minimum**), `04-vue-standards.mdc` §2a.
- **Formatter tampilan:** implementasi di **`apps/web/resources/js/utils/formatters.js`**; komponen memakai **`useUtils()`** atau pipe template — jangan duplikasi di `apps/mod/**/*.vue` (rule **`fw/09-formatters-utils.mdc`**).
- **Highlight pencarian tabel:** ikut pola **`dev-ref-customer`** (`RefHighlightText` / `AppHighlightText` + `appliedKeyword`) — rule **`fw/10-table-search-highlight.mdc`**.
- **Pesan error & teks info pengguna:** API **`errValidate` / `errRbac`** + **`FW_MSG`** (opsional `{DOMAIN}_MSG` di modul/domain); web **`formatUserFacingError`**; error muat halaman lewat **`AppPageAlert`** (bukan toast ganda); info/petunjuk UI tanpa istilah teknis DB — rule **`fw/16-user-facing-errors.mdc`**, skill **`fw-user-facing-errors`**.
- **Filter panel:** standar baru = drawer/filter seperti **`CustomerListView`** — jangan menambah `useFwFilterPanel` pada modul baru.
- Utamakan komponen yang sudah ada sebelum menambah yang baru.
- Jangan menambah dependensi npm tanpa persetujuan tim / kebutuhan jelas.

## Database (wajib FW-Integra)

- **PostgreSQL (repo ini):** driver Knex **`pg`** (`DB_CLIENT=pg`); restore baseline dari **`docs/database/fw26-postgres-structure.sql`** + **`docs/database/fw26-postgres-data.sql`** (lihat **`README.md`**). Skrip manual di **`docs/database/script/`** (`001`–`007`) — **dialek Postgres** (idempoten: **`ON CONFLICT DO NOTHING`**, dll.). Terapkan skrip lewat **`script/run-pg-sql.sh`** bila diperlukan pasca-restore/fork.
- **Akses DB oleh agent:** tidak ada MCP database wajib. Mutasi/eksekusi skrip **WAJIB konfirmasi user dulu** (target koneksi + nama skrip) — **`.cursor/rules/fw/01-core.mdc` §6b**. **Tetap** simpan perubahan sebagai `.sql` di **`docs/database/script/`** (SSOT). **Penamaan (disarankan):** prefiks nomor urut (`001_…sql`, `002_…sql`) — §6a.
- Skema / seed / registrasi modul: ikuti `.cursor/rules/fw/01-core.mdc` (§6a–§6b). Modul baru: assign RBAC ke grup **`developer`** (semua action) + grup bisnis yang relevan.
- **Handler modul Node:** akses data dengan **Knex** atau SQL terikat di `apps/mod/**/*.ts` — tidak memakai ORM sembarangan untuk data bisnis; selaras skill **`fw-integra-development`**.

## Debugging & konfigurasi

- Baca **`apps/api/.env`** dan **`apps/api/.env.example`** untuk perilaku API.
- Untuk skema, baca file di repo (`docs/database/script/`, snapshot DDL); inspeksi runtime DB dengan tool yang tersedia + konfirmasi user untuk mutasi (§6b).
- Variabel lingkungan: root `.env` (Vite) vs **`apps/api/.env`** (Node).

## Uji otomatis (API Node)

- Tes server: `npm run test` / `npm run typecheck` (alias root → `apps/api/`). Jalankan setelah mengubah `apps/api/` atau kontrak modul Node.

## Dokumentasi

- Jangan membuat file dokumentasi baru kecuali pengguna meminta.

## Tailwind & PrimeVue

- **SSOT UI dual** — rule **`.cursor/rules/fw/03-ui-primevue.mdc`**:
  - Modul biasa → **`apps/mod/dev-ref-customer/`** (shell header/body/footer)
  - Dashboard → **`apps/mod/dev-ref-dashboard-customer/`** (tanpa shell)
- Jangan acuan `fw-berita` / `dev-sample-*` untuk UI baru.
- Styling: CSS modul / Tailwind / PrimeFlex / `pt` OK; warna lewat token dengan fallback `--fw-*` / `--p-*`.
- Skill **`tailwindcss-development`** dan **`primevue-development`**; versi di `package.json`.

## Gaya balasan

- Jawaban ringkas, fokus pada yang penting untuk tugas saat ini.
