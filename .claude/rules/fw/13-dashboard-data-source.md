<!-- Pola sumber data dashboard (live vs dummy) — modul dashboard boilerplate FW-Integra. -->


# Dashboard — sumber data live & dummy (proyek ini)

Berlaku untuk **modul dashboard** di boilerplate (mis. `dashboard`, `*-dashboard` domain produk).

## Wajib

1. **Pisahkan file backend**
   - **Live:** query Knex/DB — `*DashboardServiceLive.ts` (atau `*Live.ts`).
   - **Dummy:** data statis — `*DashboardDummy.ts` (tanpa Knex).
   - **Facade:** `*DashboardService.ts` memanggil `resolveDashboardDataSource(params)` lalu mengarahkan ke live atau dummy.
   - **Sumber:** `*DashboardSource.ts` (atau shared `smDashboardSource.ts` jika modul SM) — `resolveDashboardDataSource`, `isDashboardDummyAllowedOnServer`.

2. **Parameter API**
   - Request body `data` wajib mendukung `data_source`: `"live"` | `"dummy"` (alias: `source`).
   - Respons ringkasan/list sertakan `data_source` dan `is_dummy: boolean`.

3. **Production — dummy mati**
   - **Server:** dummy hanya jika `NODE_ENV !== 'production'` **dan** `FW_DASHBOARD_DUMMY_ENABLED=true` di `apps/api/.env`.
   - Jika klien kirim `data_source=dummy` di prod → `ERR_VALIDATE_422`.
   - **Web (`apps/web`):** opsi dummy hanya jika `!import.meta.env.PROD` **dan** `VITE_FW_DASHBOARD_DUMMY=true` di root `.env`.
   - Gunakan composable **`useFwDashboardSource(moduleId)`** — jangan duplikasi logika prod/dev di tiap `.vue`.

4. **UI**
   - **Acuan visual dashboard:** **`apps/mod/dev-ref-dashboard-customer/`** — **tanpa** shell header/body/footer (full-scroll). Jangan meniru shell `dev-ref-customer` untuk dashboard. Rule **`fw/03-ui-primevue.md`**.
   - Switcher live/demo (SelectButton / Select) di page header (hanya tampil bila `dummySelectable`).
   - `Tag` peringatan bila `isDummyActive` atau `result.is_dummy`.
   - Setiap `module(..., payload)` untuk stats/list dashboard: **`apiPayload({ ...filter })`**.

## Larangan

- Jangan mencampur query DB dan angka hardcoded dalam satu fungsi agregat.
- Jangan mengaktifkan dummy di production (env maupun bypass di kode).
- Jangan mengandalkan dummy sebagai data uji otomatis server — dummy untuk **demo UI** saja.
- Jangan memaksa layout shell header/body/footer (`drc-shell`) pada modul dashboard.

## Chart (opsional)

- Bila modul dashboard butuh grafik, import **`Chart`** dari `primevue/chart` **lokal di modul** (lazy) — jangan register global di `app.js`.
- Pasang `chart.js` hanya saat fitur chart benar-benar dipakai.
- Acuan chart + grid widget: **`apps/mod/dev-ref-dashboard-customer/`**.

## Acuan implementasi

| Artefak | Path |
|--------|------|
| **UI dashboard (SSOT)** | `apps/mod/dev-ref-dashboard-customer/` |
| Composable | `apps/web/resources/js/composables/useFwDashboardSource.js` |
| Contoh live/dummy di modul | `apps/mod/dev-ref-dashboard-customer/dashboard*.ts` |
| Source resolver (shared lama, jika ada) | `apps/mod/_shared/smDashboardSource.ts` |
| UI contoh framework lama | `apps/mod/dashboard/dashboard.vue` (bukan SSOT visual baru) |
| Skill | `.claude/skills/fw-dashboard-data-source/SKILL.md` |
| Rule UI | `.claude/rules/fw/03-ui-primevue.md` |

## Env (dev lokal)

Root `.env`: `VITE_FW_DASHBOARD_DUMMY=true`  
`apps/api/.env`: `FW_DASHBOARD_DUMMY_ENABLED=true` (dan `NODE_ENV=development`)

Production: **jangan set** kedua flag di atas (atau eksplisit `false`).
