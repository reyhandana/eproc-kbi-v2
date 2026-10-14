<!-- Standar Vue 3 — struktur file .vue, composables, stores. FW-Integra. -->


# Standar penulisan kode Vue 3

Aturan UI & PrimeVue: `.claude/rules/fw/03-ui-primevue.md` · skill `primevue-development`.

**SSOT UI (pilih jenis modul):** rule **`fw/03-ui-primevue.md`**.
- **Modul biasa** (list/detail/form): `apps/mod/dev-ref-customer/` — shell **header · body · footer**.
- **Dashboard**: `apps/mod/dev-ref-dashboard-customer/` — **tanpa** shell; full-scroll.

**Acuan struktur script:** `docs/RefStrukturScript.vue` — skill **`ref-struktur-script-vue`** (urutan blok; visual ikut acuan di atas).

## 1. Struktur file `.vue`

Urutan blok: `script` → `template` → `style`. Selalu `<script setup>`. TypeScript opsional (`lang="ts"`).

```vue
<script setup>
// 1. Import → 2. Props & Emits → 3. Composables → 4. State → 5. Computed
// 6. Methods → 7. Lifecycle → 8. Watchers
</script>

<template>
  <div class="module-xxx">
    <!-- Modul biasa: shell header/body/footer di apps/mod/dev-ref-customer/ -->
    <!-- Dashboard: tanpa shell — apps/mod/dev-ref-dashboard-customer/ -->
  </div>
</template>

<style scoped>
/* CSS modul: pola --drc-* (biasa) atau --ddc-* (dashboard) */
</style>
```

Root `div.module-{id}` + CSS modul dengan token disarankan untuk modul yang meniru standar baru.

## 2. Urutan dalam `<script setup>`

Gunakan pemisah komentar (`// ── 1. IMPORT ──`) — pola: import → props/emits → composables (`useApi`, `useRbac`) → state → computed → methods → lifecycle → watchers.

## 2a. Komentar variabel dan logika

- **Wajib (selaras `01-core.md`):** satu baris (`/** … */` atau `//`) di atas **setiap** fungsi bernama dan di atas **setiap** `ref` / `reactive` / `computed` state layar; untuk destructuring composable berturut, boleh **satu** komentar grup di atas blok tersebut. Pengecualian ringkas: lihat tabel **Wajib minimum** di `.claude/rules/fw/01-core.md` → **Komentar kode**.
- **Pelengkap — variabel / `ref` / `computed`:** jika satu baris wajib belum cukup — asal data API, makna flag, batasan tampilan, singkatan domain — tambah satu frasa singkat (boleh baris kedua).
- **Fungsi `handle*` / alur async:** setelah baris wajib di atas fungsi, tambahkan komentar di **dalam** cabang untuk aturan bisnis, urutan panggilan yang tidak boleh dibalik, atau penanganan error khusus.
- **Template:** komentar HTML untuk memisahkan blok besar (toolbar, dialog, tabel) — selaras §12; tambahkan penjelasan jika struktur bersarang sulit dipahami sekilas.
- **Tetap ringkas:** utamakan nama deskriptif; komentar wajib harus **bermakna** (peran/tujuan/sumber), bukan menyalin nama variabel. Acuan lengkap: `.claude/rules/fw/01-core.md` bagian **Komentar kode**.

## 3. Pola modul FW-Integra

Referensi: `apps/mod/dev-modules/`. `{modul}.vue` (list), `{modul}Edit.vue` (form). List: `module()`, `can()`, `loading`, `error`, `items`, `load()`.

### 3a. Dispatcher: satu `module_id` per layar (wajib)

- **`useApi().module(moduleId, option, action, data)`** — untuk file `apps/mod/{module_id}/{module_id}.vue`, **`moduleId` wajib sama** dengan modul tersebut (biasanya `const MODULE_ID = '…'` satu sumber kebenaran). **Dilarang** memanggil **`module('modul-domain-lain', …)`** hanya untuk mengambil data (picklist, master, list) yang seharusnya dilayani modul ini.
- **Jika butuh data dari domain yang “dimiliki” modul lain:** tambahkan **action read-only / picklist** di **`apps/mod/{module_id}/{module_id}.ts`** (query Knex ke tabel; tidak impor handler modul lain), registrasi **`fw_actions`** + grant RBAC, lalu panggil **`module(MODULE_ID, '…', '…', payload)`** dari Vue. Rinci: `.claude/rules/fw/01-core.md` §1 *Isolated-Modular*.

## 4. Template

Urutan atribut: `v-if` → `v-for` + `:key` → `v-model` → `:prop` → `class` → `@event`. Pisahkan `v-if` dan `v-for`. `:key` = ID stabil.

## 5. Composables & stores

`useXxx` di `apps/web/resources/js/composables/`. Pinia setup store: `ref` / `computed` / `function`.

## 5a. Formatter tampilan (tanggal, rupiah, …)

- **SSOT:** `apps/web/resources/js/utils/formatters.js` — **bukan** duplikasi di modul atau hanya di `useUtils.js`.
- **Komponen:** `const { formatDate, formatRupiah } = useUtils()` atau pipe template `{{ x | formatDate('DMY') }}`.
- **Helper baru:** ikuti `.claude/rules/fw/09-formatters-utils.md` · skill **`fw-formatters-utils`**.

## 5b. Highlight pencarian tabel

- Ikuti **`dev-ref-customer`** (`RefHighlightText` atau `AppHighlightText` + `appliedKeyword`).
- Aturan: **`.claude/rules/fw/10-table-search-highlight.md`**.

## 5c. Teks info / petunjuk untuk pengguna (wajib)

- **`Message severity="info"`**, subtitle `Card`, tooltip, teks bantuan form → **Bahasa Indonesia untuk pengguna akhir**, bukan redaksi teknis.
- **Dilarang** di UI: nama tabel/kolom (`ex_customers.status`, `fw_berita.slug`), path API, istilah internal DB.
- **Pakai** konteks fitur bisnis (*form pelanggan*, *data berita yang sudah tersimpan*, *data master*).
- Aturan: **`.claude/rules/fw/16-user-facing-errors.md`** (bagian *Teks info*) · skill **`fw-user-facing-errors`**.

## 6. Struktur folder

`apps/web/resources/js/components`, `composables`, `pages`, `stores`, `themes` · `apps/mod/{kebab}/` berisi `.vue` + handler backend `.ts` (Node). Alias Vite `~modules/` → `apps/mod/`.

## 7. Penamaan

Komponen PascalCase · composables `use*` · modul folder kebab-case.

## 8. Style

**SSOT:** `apps/mod/dev-ref-customer/dev-ref-customer.css` + template views. Token lokal + fallback `--fw-*` / `--p-*`. Tailwind/PrimeFlex/`pt`/`scoped` boleh selaras acuan.

**Form:** ikut `CustomerFormView` / `OrderFormView` — bukan wajib formgrid lama.

Rule: **`.claude/rules/fw/03-ui-primevue.md`**. Skill: **`tailwindcss-development`**.

## 9. Anti-pattern

Mutasi props · `v-if`+`v-for` satu elemen · `:key="index"` untuk list yang berubah · Options API · logika berat di template · `console.log` tertinggal · **`formatDate` / `formatRupiah` lokal di modul** (pakai `formatters.js` / `useUtils`) .

## 10. Aksesibilitas

Semantic HTML · `aria-label` untuk tombol ikon-only · `alt` pada gambar.

## 11. Modul Vue besar — saran pemecahan (opsional)

**Ini hanya saran, bukan kewajiban** memecah file atau refactor massal.

- **Tujuan:** keterbacaan dan tanggung jawab per bagian — **bukan** ambang baris kaku. Modul dengan banyak baris boleh diterima jika tim nyaman; **jangan** memaksa pecah hanya karena ukuran file.
- **Kapan *mempertimbangkan* pecah:** blok UI/domain yang jelas terpisah (mis. peta vs tabel vs dialog), **pola template berulang**, atau saat **menyentuh bagian tertentu** untuk fitur/refactor — ekstrak ke komponen anak **bertahap**.
- **Isolasi modul:** komponen turunan hanya di **folder modul yang sama** `apps/mod/{module_id}/` (mis. file `.vue` sejajar atau subfolder `components/`). **Dilarang** mengimpor komponen dari folder modul lain (selaras isolated-modular — `01-core.md` §1).
- **Tidak wajib:** mengubah seluruh modul besar sekaligus; prioritas pada area yang sedang dikerjakan.

## 12. Pola struktur modul besar (acuan `docs/RefStrukturScript.vue`)

File `docs/RefStrukturScript.vue` adalah **contoh urutan blok, komentar section, dan UI PrimeVue** — **bukan** modul FW-Integra terdaftar (tidak memakai `useApi` / `useRbac`; domain di situ **disimulasikan** dengan fungsi `useUser()` / `useCart()` **di file yang sama**). Saat **membuat atau mengedit** modul panjang, pola ini membantu keterbacaan; terapkan kontrak nyata (`module()`, `can()`, SQL/RBAC di handler modul TypeScript Node) mengganti simulasi.

**Apa yang ditunjukkan file acuan (selaras repo saat ini):**

- **Urutan file:** `script` → `template` → `style` (lihat §1).
- **`<script setup>` — blok berurutan dengan komentar pembatas:**
  1. **IMPORTS** — `vue`; composable app (`useToast` dari `@/composables/useToast`; di modul nyata tambahkan `useApi`, `useRbac`); impor eksplisit komponen PrimeVue yang dipakai (`Card`, `Button`, `DataTable`, `Column`, dll. — lihat `.claude/rules/fw/05-primevue-imports.md`).
  2. **COMPOSABLES / domain** — di acuan: definisi fungsi simulasi (`function useUser() { … }`, `function useCart() { … }`) lalu destructuring per fitur. **Di modul nyata:** tidak perlu pola ini jika seluruh state ada di satu file; utamakan **`useApi`**, **`useRbac`**, dan helper domain sesuai kebutuhan (boleh file `*-lib` / composable di folder modul yang sama, tetap **jangan** impor modul lain).
  3. **Feedback** — `const toast = useToast()` dari **`@/composables/useToast`**; panggil `toast.success` / `toast.error` / `toast.info` / `toast.warning` (satu string per pesan). **Jangan** `primevue/usetoast` atau `toast.add({ … })`. Hindari notifikasi HTML manual; untuk konfirmasi berat gunakan **`useSwal`** sesuai kebiasaan modul.
  4. **State lokal** — `ref` / `reactive` khusus komponen.
  5. **Handlers** — fungsi `handleXxx` yang menggabungkan logika + `toast` / API / RBAC.
  6. **Lifecycle** / **watchers** (jika ada).
- **`<template>`:** komentar HTML memisahkan bagian besar; **visual ikut SSOT jenis modul** (`dev-ref-customer` atau `dev-ref-dashboard-customer`); **error muat halaman** → **`AppPageAlert`** + `formatUserFacingError`; **`Message`** validasi; **`Button`** ikon-only → **`aria-label`**. Detail: `.claude/rules/fw/03-ui-primevue.md`.
- **Handlers (modul nyata):** kumpulkan panggilan `module()`, cek `can()`, dan umpan balik pengguna di `handleXxx`; hindari alur non-trivial hanya di inline `@click`.

**Catatan:** file di `docs/` biasanya **bukan** entry Vite — pola disalin ke `apps/mod/{module_id}/{module_id}.vue`. Ini **opsional**; §1–§2 tetap dasar. Jika bertentangan singkat, utamakan kontrak FW-Integra (dispatcher API, RBAC, isolated-modular).
