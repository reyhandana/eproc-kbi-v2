---
name: fw-formatters-utils
description: Formatter & util tampilan + highlight pencarian tabel — SSOT formatters.js, highlight.js, general.js. Pipe template, useUtils, AppHighlightText. Aktif saat formatDate, DataTable search, highlight keyword.
---

# FW-Integra — Formatter & util

**SSOT formatter tampilan:** `apps/web/resources/js/utils/formatters.js` (`Vue.filter` / pipe template, ekstensi `_.format*`).

Aturan: **`.cursor/rules/fw/09-formatters-utils.mdc`** · highlight tabel: **`.cursor/rules/fw/10-table-search-highlight.mdc`**. Pesan error pengguna (terpisah dari formatter): skill **`fw-user-facing-errors`**, rule **`fw/16-user-facing-errors.mdc`** (`userErrors.js`, `AppPageAlert`).

## Arsitektur (wajib)

```
apps/web/resources/js/utils/formatters.js   ← formatter tampilan (SSOT)
apps/web/resources/js/utils/highlight.js    ← highlight keyword pencarian tabel (SSOT)
apps/web/resources/js/utils/general.js      ← util umum (SSOT)
apps/web/resources/js/components/ui/AppHighlightText.vue ← komponen global (app.js)
apps/web/resources/js/composables/useUtils.js ← re-export + debounce, rootURL, …
apps/web/resources/js/plugins/vueFilters.js
apps/web/resources/js/plugins/viteVueLegacyFilters.js
apps/web/resources/js/themes/base.css       ← .fw-search-highlight
```

**Prinsip:** `formatDate('DMY')` menghasilkan `19 Mei 2026`, bukan `19/05/2026`. Untuk slash: `formatDate(x, 'DMY_SLASH')`.

## Pemakaian

### Template (pipe — sama seperti legacy)

```html
{{ order_date | formatDate }}
{{ event_start | formatDate('HARI_DMY') }}
{{ a.updated_at | formatDate('HARI_DMY JAM') }}
{{ a.updated_at | formatDate('HARI_DMY_JAM3') }}
{{ file.size | formatBytes }}
{{ total | formatNumber(2) }}
{{ nomor | lpad(4, '0') }}
```

### Script

```js
const { formatDate, romanize, lpad, formatBytes, formatRupiah, formatRupiahCompact } = useUtils();

formatDate(row.tgl); // default DMY panjang
formatRupiah(18_750_000_000); // Rp18.750.000.000
formatRupiahCompact(18_750_000_000); // Rp18,75 Milyar
this.bulan_romawi = romanize(new Date(val).getMonth() + 1);
this.sk_no_urut = lpad(nomor, 4, '0');
```

### Rupiah ringkas (`formatRupiahCompact`)

Untuk KPI dashboard / sumbu chart. Ambang: **Triliun** (≥1e12), **Milyar** (≥1e9), **Juta** (≥1e6); di bawah itu sama `formatRupiah`. Pipe: `{{ n | formatRupiahCompact }}`.

---

## Highlight pencarian tabel (wajib)

**Kebijakan proyek:** Setiap modul dengan **`DataTable` + pencarian teks** (toolbar search yang memfilter list ke API) **wajib** menandai kecocokan keyword di **kolom teks** baris hasil.

### State

```js
const keyword = ref('');
/** Keyword terakhir diterapkan — dipakai highlight, di-set saat load list. */
const appliedKeyword = ref('');

async function loadList() {
  appliedKeyword.value = keyword.value.trim();
  // ... API dengan keyword.value
}
```

- Highlight memakai **`appliedKeyword`**, bukan `keyword` langsung (agar tidak berkedip saat mengetik sebelum Cari/Enter).

### Template

```vue
<Column header="Nama pelanggan" style="min-width: 12rem">
  <template #body="{ data }">
    <AppHighlightText :text="data.customer_name" :keyword="appliedKeyword" />
  </template>
</Column>
```

- **`AppHighlightText`** — global, tidak perlu import.
- Terapkan pada **semua kolom teks** yang ikut dicari backend (nama, judul, kode, label status, dll.).
- Kolom tanggal/angka murni: `formatDate` tanpa highlight, kecuali ikut filter keyword.
- Di dalam **`Tag`**: `AppHighlightText` dengan `tag="span"`.

### Util (script / edge case)

```js
import { highlightKeywordParts, hasHighlightKeyword } from '@/utils/highlight';
// atau: const { highlightKeywordParts } = useUtils();
```

| Export | Peran |
|--------|--------|
| `highlightKeywordParts(text, keyword)` | Array `{ text, highlight }` untuk render manual |
| `highlightKeywordHtml(text, keyword)` | HTML aman + `<mark class="fw-search-highlight">` |
| `hasHighlightKeyword(keyword)` | truthy bila ada string non-kosong setelah trim |
| `escapeHtml` | escape sebelum markup highlight |

**Jangan:** `v-html` dengan keyword mentah; duplikasi regex di modul.

### Acuan modul

`apps/mod/dev-ref-customer/` (`RefHighlightText` + `appliedKeyword`) — acuan standar baru. Legacy: `apps/mod/dev-sample-customer/dev-sample-customer.vue`.

---

## Mapping filter / helper → JavaScript

### `Vue.filter` (template `|`)

| Filter | JS | Catatan |
|--------|-----|---------|
| `formatDate` | `formatDate` | lihat token di bawah |
| `formatBytes` | `formatBytes` | alias UI: `formatFileSize` |
| `formatNumber` | `formatNumber` | ribuan `.`, desimal `,` |
| `lpad` | `lpad` | di `general.js`, terdaftar di `vueFilters` |
| `rpad` | `rpad` | idem |

### Ekstensi `_.*` / modul (script)

| Helper | JS | File |
|--------|-----|------|
| `formatMoney` | `formatMoney` | formatters |
| `formatBytes` | `formatBytes` | formatters |
| `formatNumber` | `formatNumber` | formatters |
| `namaHari` | `NAMA_HARI` | formatters |
| `namaBulan` | `NAMA_BULAN` | formatters (indeks 0 = Januari) |
| `lpad` / `rpad` | `lpad` / `rpad` | general |
| `romanize` | `romanize` | formatters |
| `isJson` | `isJson` | general |
| `shortNumber`, `timeAgo`, `strftime` | — | belum di-port; tambah `general.js` bila perlu |
| `setArrayTotal`, `getTotalPrefix` | — | belum; saat tabel agregat laporan |

---

## Token `formatDate`

| Argumen | Keluaran contoh |
|---------|-----------------|
| *(kosong)* / `DMY` | `19 Mei 2026` |
| `DM3Y` | `19 Mei 2026` |
| `HARI` | `Selasa` |
| `HARI_DMY` | `Selasa, 19 Mei 2026` |
| `HARI_DM3Y` | `Selasa, 19 Mei 2026` |
| `JAM` | `14:30` |
| `JAM3` | `14:30:00` |
| `HARI_DMY_JAM` / `HARI_DMY JAM` | `Selasa, 19 Mei 2026 14:30` |
| `HARI_DMY_JAM3` | + detik |
| `DMY_SLASH` / `SLASH` | `19/05/2026` |
| `INDO` / `HARI_INDO` | alias `formatTanggalIndonesia` |
| `short` / `long` | locale `id-ID` |

Nilai kosong → `''` (kecuali `short`/`long` invalid → `'-'`).

---

## Helper di `formatters.js` / `general.js`

### `formatters.js`

| Fungsi | Catatan |
|--------|---------|
| `NAMA_BULAN_1` / `NAMA_BULAN` | indeks bulan |
| `formatTanggalIndonesia`, `tanggalHariIni` | tanggal Indo |
| `formatJamMenit`, `reverseDate`, `reverseDateTime` | jam / reverse |
| `formatSizeUnits`, `formatRupiah`, `formatCurrency`, `truncate` | angka / uang / teks |
| `romanize`, `renderNip`, `isDecimal` | util tampilan |

### `general.js`

| Fungsi | Catatan |
|--------|---------|
| `nvl`, `nvl2`, `generateUUID`, `generateRandomString` | util umum |
| `addRandomFilename`, `isJson`, `stringToSeconds` | util umum |
| `isAssoc`, `keyToLowercase`, `likeString` | util umum |
| `paramsDefault` | default params |

### Tetap backend (jangan port ke frontend)

Upload file, enkripsi payload, SQL bindings, unduhan MIME, dll. → `apps/api/`.

---

## Menambah helper baru

1. Tentukan: **tampilan** (`formatters.js`) vs **umum** (`general.js`).
2. Implementasi murni (tanpa Vue).
3. Jika pipe: `vueFilters` + `VUE_FILTER_NAMES`.
4. Re-export `useUtils.js`.
5. `npm run build`.

## Anti-pattern

- `formatDate` lokal di `apps/mod/**/*.vue` dengan logika beda dari SSOT `formatters.js`.
- Menganggap `DMY` = `dd/mm/yyyy` (itu `DMY_SLASH`).
- Memasukkan enkripsi / upload / logika API ke `formatters.js`.
- Lupa daftarkan nama filter baru di `VUE_FILTER_NAMES`.
- **DataTable dengan search tanpa `AppHighlightText`** pada kolom teks yang relevan.
- Highlight dari `keyword` sebelum load/Cari (pakai **`appliedKeyword`**).

## File terkait

- `apps/web/resources/js/utils/formatters.js` — SSOT formatter
- `apps/web/resources/js/app.js`, `apps/web/vite.config.js`
- `.cursor/rules/fw/10-table-search-highlight.mdc`
- `apps/web/resources/js/utils/highlight.js`, `apps/web/resources/js/components/ui/AppHighlightText.vue`
