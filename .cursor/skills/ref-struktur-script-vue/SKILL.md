---
name: ref-struktur-script-vue
description: >-
  Acuan struktur penulisan `<script setup>` modul Vue — urutan blok, komentar section, pola handlers & template
  di docs/RefStrukturScript.vue. Bukan modul terdaftar; modul nyata memakai useApi/useRbac. Aktif saat refactor .vue,
  modul panjang, atau menyebut RefStrukturScript.
license: MIT
---

# Acuan struktur script Vue — `RefStrukturScript.vue`

## Sumber kebenaran

- **File contoh:** `docs/RefStrukturScript.vue` — pola **urutan blok**, **pemisah komentar** (`IMPORTS`, `COMPOSABLES`, `LOCAL STATE`, `HANDLERS`, `LIFECYCLE`), dan **template** (`Card`, `DataTable`, kolom pertama nomor urut, `toast`, `aria-label`).
- **Aturan resmi:** `.cursor/rules/fw/04-vue-standards.mdc` (§1–§2 dasar; **§12** menjelaskan pemetaan acuan → modul nyata).
- **UI:** `.cursor/rules/fw/03-ui-primevue.mdc` · skill **`primevue-development`**.

## Yang harus disalin ke modul produksi

1. Urutan file: `script` → `template` → `style`; selalu `<script setup>`.
2. Di `<script setup>`: impor Vue & composable → (opsional) helper domain di file yang sama atau impor lokal → `useToast` (**`@/composables/useToast`**: `toast.success` / `toast.error` / `info` / `warning` — **bukan** PrimeVue `toast.add`) / `useApi` / `useRbac` → state `ref`/`computed` → fungsi `handleXxx` → `onMounted` / watchers.
3. **Jangan** menyalin simulasi `useUser` / `useCart` kecuali untuk demo; ganti dengan **`useApi().module(...)`**, **`useRbac(moduleId).can(...)`**, dan pemuatan data dari handler Node.
4. Template: wrapper `module-xxx` + `font-size: var(--fw-font-size-md)`; komentar HTML memisahkan section; **`Card`** dengan slot standar.
5. **Komentar (wajib + pelengkap):** **Wajib** satu baris di atas setiap fungsi bernama dan di atas setiap `ref` / `reactive` / `computed` state (pengecualian grup composable: lihat `.cursor/rules/fw/01-core.mdc` → **Komentar kode** → tabel **Wajib minimum**). **Tambahan** di dalam handler untuk cabang bisnis, error, atau batasan tampilan. Komentar harus bermakna (peran/tujuan/sumber), bukan menyalin nama identifier — rinci §2a `.cursor/rules/fw/04-vue-standards.mdc`.

## Yang tidak perlu ditiru

- File di `docs/` biasanya **bukan** entry Vite — salin pola ke `apps/mod/{module_id}/{module_id}.vue`.
