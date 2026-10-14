<!-- Ikon FW-Integra — PrimeIcons, Tabler; format fw_modules.icon, AppIconPicker, AppMenuIcon -->


# FW-Integra — ikon (PrimeIcons · Tabler)

Proyek memuat **dua** keluarga ikon webfont runtime. Pilih satu keluarga per modul/menu; jangan campur prefiks dalam satu string kelas.

| Keluarga | Paket / aset | Kelas | Contoh |
|----------|--------------|--------|--------|
| **PrimeIcons** (default UI PrimeVue) | `primeicons` | `pi pi-{name}` | `pi pi-home`, `pi pi-fw pi-inbox` |
| **Tabler Icons** | subset commit: `apps/web/resources/css/tabler-icons-fw.css` + `apps/web/resources/fonts/tabler-icons.woff2` | `ti ti-{name}` | `ti ti-mail`, `ti ti-database` |

**Font Awesome dihapus** dari dependency npm. String legacy `fas`/`far`/`fab fa-*` di DB atau kode lama dinormalisasi ke Tabler lewat `mapLegacyFontAwesomeToTabler()` di `fwIcons.js`.

CSS global: `apps/web/resources/js/app.js` mengimpor `primeicons` dan `tabler-icons-fw.css` (bukan `@tabler/icons-webfont`).

**Regenerate subset Tabler** (hanya saat menambah ikon baru): pasang sementara dev dependency lalu jalankan skrip — **tidak** masuk `npm install` bootstrap:

```bash
npm install -D @tabler/icons-webfont@^3.44.0
npm run assets:tabler
```

## Penyimpanan `fw_modules.icon` / meta

Format string (parser: `apps/web/resources/js/utils/iconField.js`):

- Kelas saja: `ti ti-inbox`
- + warna hex: `ti ti-inbox|#3b82f6`
- + severity PrimeVue: `pi pi-home|sv:primary`
- + bentuk container (legacy sidebar): `|shape:circle` — bentuk global dari Konfigurasi Tampilan disarankan

**Jangan** simpan nama ikon tanpa prefiks (`inbox` saja) — selalu kelas lengkap.

## Komponen & util

| File | Peran |
|------|--------|
| `apps/web/resources/js/utils/fwIcons.js` | `detectIconFamily`, `normalizeMenuIcon`, `mapLegacyFontAwesomeToTabler`, `getTablerIconClass` |
| `apps/web/resources/js/data/icon-list.js` | Daftar kurasi `AppIconPicker` (`primeIcons`, `tablerIcons`) |
| `apps/web/resources/js/components/ui/AppIconPicker.vue` | Tab PrimeIcons / Tabler |
| `apps/web/resources/js/components/ui/AppMenuIcon.vue` | Render ikon menu (sidebar, tab) |
| `apps/web/resources/js/composables/useMenuTree.js` | Normalisasi ikon pohon menu |
| `apps/web/resources/js/stores/modules.js` | Ikon tab modul |

## Kapan memakai apa

- **Tombol / input PrimeVue** (`icon="pi pi-check"`): utamakan **PrimeIcons** (selaras komponen).
- **Ikon modul di DB / sidebar / tab**: **PrimeIcons** atau **Tabler** — Tabler disarankan untuk ikon baru (outline konsisten).
- **Brand / browser**: `ti ti-brand-*` (Tabler brands di subset).

## Template & a11y

```html
<i class="ti ti-mail" aria-hidden="true" />
<Button icon="pi pi-check" label="Simpan" />
```

Tombol **icon-only** wajib `aria-label`. Ikon dekoratif: `aria-hidden="true"`.

## Larangan

- Jangan impor SVG Tabler per ikon di modul domain (bundle besar) — pakai **webfont subset** + kelas `ti ti-*`.
- Jangan menambah `@fortawesome/fontawesome-free` atau impor CSS Tabler penuh di `app.js` untuk runtime.
- Jangan hardcode path CDN Tabler jika subset commit sudah ada.

Skill: **`.claude/skills/fw-icons/SKILL.md`**. UI umum: **`fw/03-ui-primevue.md`** §3.
