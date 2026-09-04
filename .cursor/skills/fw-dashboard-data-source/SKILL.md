---
name: fw-dashboard-data-source
description: "Pola sumber data dashboard live vs dummy — pisah service, matikan dummy di prod, composable useFwDashboardSource. Aktif saat membuat/mengubah modul dashboard, chart KPI, atau stats_summary."
license: MIT
---

# Dashboard data source (FW-Integra boilerplate)

Setiap modul dashboard domain mengikuti pola sumber data live vs dummy, dan **UI** mengacu **`apps/mod/dev-ref-dashboard-customer/`** (**tanpa** shell header/body/footer — beda dari `dev-ref-customer`).

## Kapan dipakai

- Modul baru bertipe dashboard / rekap / `stats_summary`
- Menambah chart KPI yang butuh data demo di dev
- Refactor dashboard yang masih satu fungsi DB + hardcoded
- Mendesain layout dashboard (KPI, chart, widget) — juga aktifkan skill **`primevue-development`** + rule **`fw/03-ui-primevue.mdc`**

## Arsitektur backend

```
{modul}DashboardService.ts     → facade (resolve source)
{modul}DashboardServiceLive.ts → Knex / SQL only
{modul}DashboardDummy.ts       → static payload, shape = live
{modul}DashboardSource.ts      → resolveDashboardDataSource + prod guard
```

Modul dashboard domain memakai `module_id` sesuai nama fitur / konvensi produk (mis. `inv-dashboard`, `ops-dashboard`) dan file shared di `apps/mod/_shared/` bila perlu.

### Facade (contoh)

```typescript
const source = resolveDashboardDataSource(params);
if (source === 'dummy') return getXxxSummaryDummy(params, user, userJabatan);
const result = await getXxxSummaryLive(knex, params, user, userJabatan);
return { ...result, data_source: 'live', is_dummy: false };
```

### Guard production (server)

```typescript
// smDashboardSource.ts
isDashboardDummyAllowedOnServer() =>
  NODE_ENV !== 'production' && FW_DASHBOARD_DUMMY_ENABLED === 'true'
```

### Dummy

- Tidak import Knex; tidak query DB.
- Field respons **identik** dengan live (KPI, `by_status`, SLA, tren, dll.).
- Set `data_source: 'dummy'`, `is_dummy: true`, opsional `_dummy_note`.

## Frontend

```javascript
import { useFwDashboardSource } from '@/composables/useFwDashboardSource';

const { dataSource, sourceOptions, dummySelectable, isDummyActive, apiPayload } =
  useFwDashboardSource('dashboard');

await module(MODULE_ID, 'stats', 'summary', apiPayload({ tgl_from, tgl_to }));
```

- `Select` sumber: `v-if="dummySelectable"`.
- `Tag` warna: `v-if="isDummyActive || summary.is_dummy"`.
- `watch(dataSource, reload)`.

## Environment

| Lingkungan | Root `.env` | `apps/api/.env` |
|------------|-------------|---------------|
| Dev + dummy | `VITE_FW_DASHBOARD_DUMMY=true` | `FW_DASHBOARD_DUMMY_ENABLED=true`, `NODE_ENV=development` |
| Production | unset / `false` | unset / `false`, `NODE_ENV=production` |

Vite: `import.meta.env.PROD` → UI tidak menampilkan opsi dummy.

## Checklist modul dashboard baru

- [ ] UI mengikuti **`apps/mod/dev-ref-dashboard-customer/`** — **tanpa** shell header/body/footer (`fw/03-ui-primevue.mdc`)
- [ ] `*ServiceLive.ts` — semua query DB
- [ ] `*Dummy.ts` — dataset contoh lengkap / menarik untuk demo UI
- [ ] `*Service.ts` — dispatcher + `data_source` di respons
- [ ] `*Source.ts` — validasi prod
- [ ] Vue: `useFwDashboardSource(moduleId)` + `apiPayload` + switcher live/demo
- [ ] Env example diperbarui bila perlu
- [ ] Rule `fw/13-dashboard-data-source.mdc` dipatuhi

## Referensi

- Rule UI: `.cursor/rules/fw/03-ui-primevue.mdc` (SSOT dual)
- Rule data: `.cursor/rules/fw/13-dashboard-data-source.mdc`
- **UI + live/dummy acuan:** `apps/mod/dev-ref-dashboard-customer/`
- Framework lama (bukan SSOT visual): `apps/mod/dashboard/dashboard.ts`
