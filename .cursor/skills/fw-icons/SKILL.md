---
name: fw-icons
description: Ikon FW-Integra — PrimeIcons, Tabler webfont subset; format fw_modules.icon, AppIconPicker, AppMenuIcon, fwIcons.js. Aktif saat menu icon, modul icon, sidebar, tab, atau menambah ikon Tabler ke subset.
---

# FW-Integra — ikon (PrimeIcons · Tabler)

## Stack ikon

| Keluarga | Import / aset | Kelas |
|----------|---------------|--------|
| PrimeIcons | `primeicons/primeicons.css` di `app.js` | `pi pi-{name}` — modifier `pi-fw`, `pi-spin` |
| Tabler Icons | `../css/tabler-icons-fw.css` (subset commit) + `apps/web/resources/fonts/tabler-icons.woff2` | `ti ti-{name}` |

**Font Awesome:** tidak lagi dependency npm. Legacy `fas fa-*` / `fab fa-*` dikonversi ke Tabler di `mapLegacyFontAwesomeToTabler()` (`fwIcons.js`).

Aturan ringkas: **`.cursor/rules/fw/15-fw-icons.mdc`**.

## Regenerate subset Tabler

Bootstrap **`npm install` tidak memuat `@tabler/icons-webfont`** (menghindari compile native `ttf2woff2` dari rantai `svgtofont`).

Saat menambah ikon baru ke picker atau DB:

1. Tambahkan nama ke `tablerIcons` di `icon-list.js` (atau `EXTRA_ICONS` di `script/generate-tabler-icons-fw.mjs`).
2. Pasang sementara paket sumber + jalankan:

```bash
npm install -D @tabler/icons-webfont@^3.44.0
npm run assets:tabler
```

3. Commit `tabler-icons-fw.css` + `tabler-icons.woff2`.

Skrip memakai `subset-font` (dev dependency root) — bukan runtime browser.

## Format kolom `icon` (DB)

Parser: `apps/web/resources/js/utils/iconField.js`.

```
pi pi-inbox
ti ti-mail|#2563eb
ti ti-database|sv:primary
```

Segment setelah `|`: hex, `sv:primary`, `shape:circle` (legacy).

## Util SSOT

`apps/web/resources/js/utils/fwIcons.js`:

- `detectIconFamily(classNames)` → `'prime' | 'fontawesome' | 'tabler' | 'unknown'` (`fontawesome` = legacy string sebelum konversi)
- `mapLegacyFontAwesomeToTabler(classNames)` — FA → Tabler
- `normalizeIconClasses(raw)` — perbaiki `pi-foo` → `pi pi-foo`, `ti-foo` → `ti ti-foo`
- `getTablerIconClass(name)` → `ti ti-{name}`
- `normalizeMenuIcon(icon)` — PrimeIcons + `pi-fw` untuk menu; FA legacy → Tabler

Menu & tab: `useMenuTree.js`, `stores/modules.js` memakai util ini.

## UI pemilih ikon

`AppIconPicker.vue` — tab **PrimeIcons** dan **Tabler**; daftar kurasi di `apps/web/resources/js/data/icon-list.js`.

Render menu: `AppMenuIcon.vue` — prop `icon` = string kelas penuh.

## Contoh modul / konfigurasi

```javascript
// fw_modules.icon (contoh seed SQL)
icon: 'ti ti-inbox'
icon: 'ti ti-printer|sv:info'
```

```vue
<AppMenuIcon icon="ti ti-mail" shape="circle" />
<Button icon="pi pi-check" label="Simpan" />
<i class="ti ti-search" aria-hidden="true" />
```

## PrimeVue Button

Prop `icon` pada `<Button>` hanya menerima kelas (biasanya PrimeIcons). Untuk Tabler di tombol PrimeVue, gunakan slot/icon template atau `<i class="ti ti-*">` di label — jangan paksa `icon="ti ti-*"` jika tidak ter-render di versi proyek; uji di browser.

## Menambah ikon Tabler baru ke picker

1. Pastikan nama ada di [tabler.io/icons](https://tabler.io/icons).
2. Tambahkan string nama (tanpa `ti-`) ke array `tablerIcons` di `icon-list.js`.
3. Jalankan `npm run assets:tabler` (setelah pasang `@tabler/icons-webfont` dev — lihat atas).
4. Simpan modul dengan `ti ti-{nama}` via `AppIconPicker` atau SQL.

## Checklist

1. CSS subset Tabler sudah di `app.js` — jangan impor `@tabler/icons-webfont/dist/...` untuk runtime.
2. Kelas lengkap di DB (`ti ti-*`, bukan hanya `mail`).
3. Sidebar/tab memakai `AppMenuIcon` atau `getMenuItemIconFields` — jangan hardcode hanya `pi`.
4. Setelah ubah subset CSS/font, restart `npm run dev` bila ikon tidak muncul.

## Referensi

- Tabler webfont: https://tabler.io/docs/icons/libraries/webfont
- Optimasi bundle: `docs/frontend-bundle-optimization.md` §4
