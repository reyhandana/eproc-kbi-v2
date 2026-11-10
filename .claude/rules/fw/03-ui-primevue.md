<!-- PrimeVue + UI — SSOT dual (dev-ref-customer modul biasa; dev-ref-dashboard-customer dashboard); detail di skill primevue-development. -->


# PrimeVue & UI (aturan teknis)

**Sumber detail & contoh panjang:** skill `.claude/skills/primevue-development/` (`SKILL.md`, `COMPONENTS.md`). **Lookup import cepat:** `.claude/rules/fw/05-primevue-imports.md`.

---

## Acuan UI (SSOT) — pilih menurut jenis modul

| Jenis modul | Acuan visual (SSOT) | Layout kontainer |
|-------------|---------------------|------------------|
| **Modul biasa** (CRUD / list / detail / form) | **`apps/mod/dev-ref-customer/`** | **Wajib** shell **header · body · footer** (`drc-shell` / `drc-shell-header` / `drc-shell-body` / `drc-shell-footer`) |
| **Dashboard** (KPI, chart, ringkasan, widget) | **`apps/mod/dev-ref-dashboard-customer/`** | **Tanpa** shell header/body/footer — konten full-scroll (`ddc-scroll` + page header di dalam konten) |

**Jangan** meniru shell `dev-ref-customer` pada modul dashboard baru, dan **jangan** memakai layout flat dashboard sebagai acuan list/CRUD biasa.

### A. Modul biasa — `dev-ref-customer`

| File / area | Peran |
|-------------|--------|
| `dev-ref-customer.vue` | Orchestrator view (list / detail / error halaman) |
| `dev-ref-customer.css` | Token `--drc-*` (fallback `--fw-*` / `--p-*`), shell, tabel, form, dialog |
| `components/CustomerListView.vue` | List: shell header/body/footer, KPI, search/filter, `DataTable` native, paginator |
| `components/CustomerDetailView.vue` | Detail + tabs + tabel terkait (dalam shell) |
| `components/CustomerFormView.vue` / `OrderFormView.vue` | Form create/edit (layout mockup) |
| `components/Ref*.vue` | Pola status, highlight search, rating, KPI — **lokal modul**; tiru pola, jangan impor lintas-modul. Dialog: pakai **`AppModalDialog`** global |

### B. Dashboard — `dev-ref-dashboard-customer`

| File / area | Peran |
|-------------|--------|
| `dev-ref-dashboard-customer.vue` | Orchestrator + `useFwDashboardSource` (live/demo) |
| `dev-ref-dashboard-customer.css` | Token `--ddc-*`, layout grid widget, tanpa shell |
| `components/DashboardView.vue` | Page header (judul + switcher/periode) + KPI + chart + tabel/widget scroll |
| Backend live/dummy | `dashboardService*.ts` / `dashboardDummy.ts` — rule **`fw/13-dashboard-data-source.md`** |

Sumber data live vs demo: skill **`fw-dashboard-data-source`**.

**Modul baru:** tiru struktur, spacing, tipografi, dan pola dari acuan yang sesuai jenis modul (atau mockup layar bila berbeda eksplisit).

**Jangan jadikan acuan:** `fw-berita`, `dev-sample-customer`, `dev-sample-cutord`, dan pola `AppTable` / formgrid wajib lama — itu **legacy** sampai direfaktor.

---

## Kriteria UI/UX

Target: mudah dipakai, modern, profesional, production-ready — loading/error/empty, validasi, dark/light, `aria-label` pada tombol ikon. **Kemiripan dengan acuan yang tepat** (`dev-ref-customer` atau `dev-ref-dashboard-customer`, atau mockup tugas) mengalahkan pola boilerplate lama.

---

## 1. Prinsip dasar

- **Komponen:** utamakan **PrimeVue native** (`DataTable`, `Select`, `Button`, `Drawer`, dll.) + **`AppModalDialog`** untuk dialog modul (header terang, `variant="light"`).
- **Wrapper `@/components/ui` presentasi:** tidak wajib kecuali **`AppModalDialog`** (standar dialog baru), `AppPageAlert`, dan helper list opsional (`AppTableSearchBar`, `AppPaginatorBar`). **Bukan** `AppTable` / `AppStatusBadge` / `AppFilterPanel` untuk modul baru.
- **Styling:** CSS modul + token (`--drc-*` atau `--ddc-*`) dan/atau Tailwind/PrimeFlex; warna lewat token dengan fallback `--fw-*` / `--p-*`.
- **Ikon:** PrimeIcons (UI) + Tabler (menu/modul) — **`fw/15-fw-icons.md`**.
- **Tema:** Aura/Material/Lara/Nora di `app.js`. Dark: `p-dark` pada `<html>` + `data-theme="dark"`.
- **Root modul:** `div.module-{module_id}` + file CSS modul bila perlu.

### Versi & hindari deprecated

- Samakan dengan **versi `primevue` di `package.json`**.
- Jangan menambah API/komponen **deprecated** (lihat [Migration](https://primevue.org/guides/migration/)); utamakan `Select` (bukan `Dropdown`), `DatePicker`, `Tabs`/`Tab`, dll.
- Kode lama: migrasi saat file disentuh; tidak wajib massal.

---

## 2. Pola dari acuan (ringkas)

### Modul biasa (`dev-ref-customer`)

| Area | Ikuti |
|------|--------|
| Shell | `drc-shell` + **header / body / footer** |
| List tabular | `DataTable` + `Column` native; highlight search; status via `RefStatusTag` |
| Search / filter | Toolbar search + drawer filter — bukan wajib `useFwFilterPanel` |
| Paginator | `AppPaginatorBar` **atau** `Paginator` native (biasanya di **footer** shell) |
| Form / dialog | Layout form views / **`AppModalDialog`** (global) |
| Error halaman | `AppPageAlert` + `formatUserFacingError` |
| Toast / konfirmasi | `useToast` / `useSwal` |

### Dashboard (`dev-ref-dashboard-customer`)

| Area | Ikuti |
|------|--------|
| Shell | **Tidak** memakai header/body/footer shell |
| Page header | Judul + subtitle + aksi (periode, switcher live/demo) di dalam area scroll |
| Konten | Grid KPI, chart (`primevue/chart` + `chart.js`), widget, tabel ringkas |
| Sumber data | `useFwDashboardSource` + Tag mode demo — **`fw/13-dashboard-data-source.md`** |

---

## 3. Styling

- Token lokal di CSS modul (contoh `--drc-*` / `--ddc-*`) dengan fallback tema framework.
- Utility Tailwind/PrimeFlex di template boleh; `:deep(.p-…)` untuk internal PrimeVue sesuai acuan.
- Jangan hardcode warna tanpa fallback dark/light.

---

## 4. Form & dialog

Ikuti `CustomerFormView` / `OrderFormView` / modal di list-detail (modul biasa). Label di atas kontrol umum; `FloatLabel` hanya jika diminta. Validasi field: `Message` atau pola error di acuan.

### `AppModalDialog` (wajib untuk dialog modul baru)

Komponen global: `apps/web/resources/js/components/ui/AppModalDialog.vue` + CSS `fw-modal-dialog.css`. Terdaftar di `app.js` — **tidak** perlu import di modul.

| Prop | Nilai | Kapan |
|------|--------|--------|
| `size` | `sm` | Konfirmasi hapus / sukses (~26rem) |
| `size` | `md` | Default / detail ringkas (~28rem) |
| `size` | `form` | Form CRUD panjang (~52rem) + biasanya `maximizable` |
| `width` | string CSS | Override eksplisit (mengalahkan `size`) |
| `variant` | `light` | Header dialog. Selalu terang (latar permukaan, teks biasa, garis bawah). Jangan pakai header berwarna. |
| `maximizable` | boolean | Form/preview panjang — **jangan** buka default full-width |

**Jangan** set lebar awal ke `80vw` / hampir fullscreen. Pakai `size="form"` dulu; user maximize bila konten banyak. Pakai `width`, bukan `maxWidth`. Remount (`:key`) jika state maximized menempel setelah tutup.

```vue
<AppModalDialog
  v-model:visible="showForm"
  variant="light"
  icon="pi pi-pencil"
  title="Ubah data"
  subtitle="Lengkapi formulir"
  size="form"
  maximizable
>
  <!-- konten -->
  <template #footer>
    <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
    <Button label="Simpan" @click="onSave" />
  </template>
</AppModalDialog>
```

Helper body (opsional): kelas `fw-modal-status`, `fw-modal-info-box` di CSS global.

---

## 5. Swal, Toast

`useSwal`, `useToast` (`@/composables/useToast`) — jangan `window.confirm` / `window.alert`.

---

## 6. Tabel & highlight

- **Default modul list/CRUD:** pola `CustomerListView` (`DataTable` native).
- **Highlight search:** direkomendasikan (`RefHighlightText` di acuan, atau `AppHighlightText` global) + `appliedKeyword` — **`fw/10-table-search-highlight.md`**.
- `AppTable` = **legacy only** — modul baru ikut **`DataTable`** di `dev-ref-customer` (`03-ui-primevue.md`).

---

## 7. Input & Button

Ikuti ukuran/severity di acuan / mockup. Icon-only wajib `aria-label`.

---

## 8. Tabs

`Tabs`/`Tab` (bukan `TabView` deprecated). Ikon + teks = saran UX. Pola tabs detail: `CustomerDetailView`.

---

## 9. Menu, Tree, Overlay, Chart, Media

Pilih komponen PrimeVue sesuai kebutuhan; selaraskan visual dengan token/acuan bila memungkinkan. Dashboard: chart mengikuti `dev-ref-dashboard-customer`. Skill: **`primevue-development`**.

---

## 10. Variabel CSS framework (`base.css`)

`--fw-header-height`, `--fw-sidebar-width`, `--fw-bg`, `--fw-text`, `--fw-border`, `--fw-accent`, `--fw-radius`, `--fw-font-size-*`. Tema: `data-theme="light"` / `"dark"`. Modul acuan memetakan ke `--drc-*` atau `--ddc-*`.

---

## 11. DO / DON'T

**DO:** Pilih SSOT menurut jenis modul (`dev-ref-customer` vs `dev-ref-dashboard-customer`); PrimeVue native; **`AppModalDialog`** untuk dialog (size sm/md/form, bukan default 80vw); token warna + dark/light; `useToast`/`useSwal`; `AppPageAlert` + `formatUserFacingError`; highlight search bila ada keyword; hindari deprecated.

**DON'T:** Menjadikan `fw-berita` / `dev-sample-*` sebagai target UI modul baru; memaksa shell header/body/footer pada dashboard; memakai layout flat dashboard untuk list/CRUD; memaksa `AppTable` / formgrid / `Card` wrapper / `AppStatusBadge` / `useFwFilterPanel` hanya karena rules lama; buka modal form langsung full-width (`80vw`); `window.alert`/`confirm`; hardcode warna tanpa fallback tema; toast ganda untuk error yang sudah di `AppPageAlert`; copy teknis DB di UI.
