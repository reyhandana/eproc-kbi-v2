<!-- Formatter tampilan & highlight pencarian tabel — SSOT formatters.js + highlight.js, pipe template. -->


# Formatter & util tampilan (FW-Integra)

Skill detail: **`.claude/skills/fw-formatters-utils/SKILL.md`**.

## SSOT — satu sumber implementasi

| File | Peran |
|------|--------|
| **`apps/web/resources/js/utils/formatters.js`** | **Wajib** — formatter tampilan (token tanggal, rupiah, bytes, …) |
| **`apps/web/resources/js/utils/general.js`** | Util umum (`nvl`, `generateUUID`, `isJson`, …) |
| **`apps/web/resources/js/composables/useUtils.js`** | **Hanya re-export** + util Vue (`debounce`, `rootURL`, validasi telepon, …) |
| Acuan | **`apps/web/resources/js/utils/formatters.js`** (`Vue.filter`, `_.format*`) |
| **`apps/web/resources/js/plugins/vueFilters.js`** | Registrasi `globalProperties` + `$filters` (template) |
| **`apps/web/resources/js/plugins/viteVueLegacyFilters.js`** | Transform build: `{{ x \| formatDate('DMY') }}` → pemanggilan fungsi |

## Pemakaian di modul

**Template (disarankan — pipe filter):**

```html
{{ item.tanggal | formatDate('HARI_DMY') }}
{{ item.nominal | formatRupiah }}
```

**`<script setup>`:**

```js
import { useUtils } from '@/composables/useUtils.js';
const { formatDate, formatRupiah } = useUtils();
```

**Langsung (tes / non-Vue):** `import { formatDate } from '@/utils/formatters.js'`

## Token `formatDate`

| Token | Contoh keluaran |
|-------|-----------------|
| default / `DMY` | `19 Mei 2026` (bukan slash) |
| `HARI_DMY` | `Selasa, 19 Mei 2026` |
| `HARI_DMY_JAM` | + ` 14:30` |
| `JAM` / `JAM3` | jam saja |
| `DMY_SLASH` | `19/05/2026` |

Filter pipe: `formatDate`, `formatBytes`, `formatNumber`, `lpad`, `rpad`, `formatRupiah`, `romanize`, … — **`VUE_FILTER_NAMES`** di `formatters.js`. Detail: skill **`fw-formatters-utils`**.

## Tanggal & waktu di UI (wajib)

- **Jangan** tampilkan nilai mentah ISO / timestamp DB (`2026-06-14T17:00:00.000Z`, `YYYY-MM-DD` mentah) ke pengguna di tabel, kartu, dialog, atau detail.
- **Wajib** `formatDate` / `formatDateTime` dari **`useUtils()`** (atau pipe `| formatDate('…')` di template) — SSOT **`formatters.js`**.
- **Kolom tabel tanggal:** slot `#body` + `formatDate(data.kolom_tanggal, 'DMY')` (atau token lain sesuai konteks); fallback `'—'` / `'-'` bila kosong — **jangan** andalkan `field` saja pada `Column` tanpa formatter.
- **Tanggal + jam:** `formatDate(…, 'HARI_DMY_JAM')` atau `formatDateTime(…)`; jam saja: `'JAM'` / `'JAM3'`.
- **Form input tanggal:** tetap pakai `DatePicker` / nilai edit `YYYY-MM-DD`; formatter hanya untuk **tampilan** read-only.

Acuan kolom tabel: `apps/mod/dev-sample-customer/dev-sample-customer.vue`, `apps/mod/log-user-activity/log-user-activity.vue`.

Util script (bukan pipe): `nvl`, `generateUUID`, `romanize`, … — lihat **`general.js`** + skill **`fw-formatters-utils`**.

## Menambah helper baru

**Formatter tampilan** → `formatters.js` → `vueFilters` + `VUE_FILTER_NAMES` (jika pipe) → `useUtils`.

**Util umum** → `general.js` (atau `utils/{nama}.js`) → `useUtils` — **bukan** `formatters.js`.

**Backend-only** (upload, enkripsi, SQL) → Node `apps/api/` — jangan ke frontend.

Cek dulu skill **`fw-formatters-utils`** sebelum menulis ulang fungsi formatter.

## Highlight pencarian tabel (wajib)

Ringkas — detail: **`.claude/rules/fw/10-table-search-highlight.md`**.

- SSOT: **`apps/web/resources/js/utils/highlight.js`** · komponen: **`AppHighlightText`** (global).
- State: `appliedKeyword` di-set saat `loadList()` / setelah Cari, dari `keyword.trim()`.
- Kolom teks di `DataTable`: `<AppHighlightText :text="…" :keyword="appliedKeyword" />` di slot `#body`.

## Larangan

- Duplikasi `function formatDate` di modul domain.
- **Menampilkan tanggal/waktu mentah** (ISO, timestamp DB) di UI — wajib `formatDate` / `formatDateTime` (lihat § *Tanggal & waktu di UI*).
- Tabel dengan search tanpa highlight kolom teks (lihat rule **`10-table-search-highlight`**).
- Logika format tanggal/rupiah hanya di `useUtils.js` tanpa `formatters.js`.
- Impor `@/` di plugin Vite config — gunakan path relatif di `viteVueLegacyFilters.js`.
