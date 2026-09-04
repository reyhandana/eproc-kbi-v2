---
name: primevue-development
description: "Membangun UI dengan PrimeVue (komponen, theming, PrimeFlex). UI/UX modul harus mudah dipakai, modern, elegan, profesional, production-ready. Aktif saat layout, tabel, form, dialog, styling, atau perubahan UI/UX."
license: MIT
metadata:
  author: fw-integra
---

# PrimeVue Development

## Ikon (PrimeIcons + FA + Tabler)

Tombol/input PrimeVue: utamakan **`pi pi-*`**. Ikon modul/menu di DB (`fw_modules.icon`): PrimeIcons atau **Tabler** (`ti ti-*`) — skill **`fw-icons`**, rule **`fw/15-fw-icons.mdc`**.

## Kapan Dipakai

Aktifkan skill ini saat:

- Mendesain atau merombak UI/UX modul (tabel, form, input, dialog, tabs, menu, panel, layout shell)
- Membuat form, input field, validasi, atau dialog edit
- Membuat menu (Menubar, TieredMenu, ContextMenu), message, panel, overlay, timeline, chart, list
- Membuat Tree, TreeTable, Carousel, Galleria, ProgressBar, Badge, Chip, Avatar
- Membuat komponen baru dengan PrimeVue
- Mengatur tema (Aura, Material, Lara, Nora) dan dark mode
- Menyusun layout dengan PrimeFlex

## Kriteria UI/UX (modul & elemen)

**SSOT visual (pilih jenis modul):** rule `.cursor/rules/fw/03-ui-primevue.mdc`.

| Jenis | Acuan | Layout |
|-------|--------|--------|
| Modul biasa (list/detail/form) | `apps/mod/dev-ref-customer/` | Shell **header · body · footer** |
| Dashboard (KPI/chart/widget) | `apps/mod/dev-ref-dashboard-customer/` | **Tanpa** shell; full-scroll |

| Kriteria | Arti praktis |
|----------|----------------|
| **Ikuti acuan** | Layout & token sesuai jenis modul di atas (atau mockup tugas bila berbeda) |
| **Mudah bagi pengguna** | Alur jelas, loading/sukses/error, empty bermakna; tombol ikon `aria-label` |
| **Production-ready** | Dark/light via token (`--drc-*` / `--ddc-*` / `--fw-*` / `--p-*`); bukan prototipe setengah jadi |

### Wrapper modul

- **Jangan** default ke `Card` wajib.
- **Modul biasa:** shell seperti `dev-ref-customer` (`drc-shell` + header/body/footer + CSS token).
- **Dashboard:** tiru `dev-ref-dashboard-customer` — **jangan** menambah shell header/body/footer.
- Komponen lokal `Ref*` / `Dash*` di acuan: **tiru/salin ke folder modul sendiri** — jangan impor lintas `apps/mod/dev-ref-*`.

## Struktur `<script setup>` (modul panjang)

Urutan blok: **`docs/RefStrukturScript.vue`** · skill **`ref-struktur-script-vue`** · `04-vue-standards.mdc` §12. Visual: **`dev-ref-customer`** (modul biasa) atau **`dev-ref-dashboard-customer`** (dashboard).

```vue
<div class="module-my-module">
  <!-- Modul biasa: apps/mod/dev-ref-customer/ (shell header/body/footer) -->
  <!-- Dashboard: apps/mod/dev-ref-dashboard-customer/ (tanpa shell) -->
</div>
```

**Referensi Diamond UIKit**: [Tree](https://diamond.primevue.org/uikit/tree), [Misc](https://diamond.primevue.org/uikit/misc), [Form Layout](https://diamond.primevue.org/uikit/formlayout), [Media](https://diamond.primevue.org/uikit/media)

**Referensi lengkap semua komponen**: [COMPONENTS.md](COMPONENTS.md) — import, props, slot, contoh. Quick reference: `.cursor/rules/fw/05-primevue-imports.mdc`

## Penting

- **SSOT UI dual:** modul biasa → `dev-ref-customer`; dashboard → `dev-ref-dashboard-customer` — `.cursor/rules/fw/03-ui-primevue.mdc`.
- PrimeVue **native** + CSS token modul; `AppTable` / `AppStatusBadge` / `useFwFilterPanel` = **legacy**.
- Helper opsional di acuan list: `AppTableSearchBar`, `AppPaginatorBar` (atau `Paginator` native).
- **Theme:** token dengan fallback `--fw-*` / `--p-*`.
- **Toast:** `@/composables/useToast`. Error halaman: `AppPageAlert` + `formatUserFacingError`.
- Hindari komponen PrimeVue **deprecated**.
- Detail: `.cursor/rules/fw/03-ui-primevue.mdc`

### Versi PrimeVue & komponen deprecated

- **Versi sumber kebenaran:** field `primevue` di `package.json` root proyek (mis. seri 4.x).
- **Jangan** menambahkan import atau markup untuk komponen yang di [dokumentasi PrimeVue](https://primevue.org/) atau [Migration](https://primevue.org/guides/migration/) untuk versi tersebut sudah **deprecated** atau diganti nama/API.
- **Untuk fitur baru:** selalu pilih **pengganti resmi** dari panduan migrasi (mis. tanggal → utamakan `DatePicker` jika docs mengarahkan demikian; tab → `Tabs`/`Tab` — **label tab utamakan ikon + teks**, lihat `.cursor/rules/fw/03-ui-primevue.mdc` §8; pilihan dari daftar → **`Select`** — komponen **`Dropdown` deprecated** di PrimeVue 4 — **bukan menyalin contoh lama dari blog**).
- **Kode existing** yang memakai API lama: refactor ke pengganti resmi ketika file diubah; tidak wajib migrasi massal satu kali.
- **Quick reference** `.cursor/rules/fw/05-primevue-imports.mdc` bisa memuat banyak nama komponen; jika docs menyatakan salah satunya deprecated, **utamakan docs & migration**, bukan tabel rule.

## Contoh Dasar

### Toolbar + Input + Button

```vue
<Toolbar class="mb-3">
  <template #start>
    <span class="font-semibold text-lg">Judul</span>
  </template>
  <template #center>
    <span class="p-input-icon-left">
      <i class="pi pi-search" />
      <InputText v-model="keyword" placeholder="Cari..." />
    </span>
  </template>
  <template #end>
    <Button icon="pi pi-plus" label="Tambah" @click="onCreate" />
  </template>
</Toolbar>
```

### Tabs — ikon di label

Untuk **`Tabs`** (bukan `TabView` deprecated), **utamakan ikon PrimeIcons di samping teks** pada label tiap tab — detail & a11y: `.cursor/rules/fw/03-ui-primevue.mdc` §8. Contoh pola (sesuaikan slot/struktur dengan docs versi terpasang):

```vue
<Tab value="0">
  <span class="inline-flex align-items-center gap-2">
    <i class="pi pi-user" aria-hidden="true" />
    Profil
  </span>
</Tab>
```

### DataTable + Tag + Button Aksi

**Acuan:** `apps/mod/dev-ref-customer/components/CustomerListView.vue` — `DataTable` native, highlight, status tag lokal, paginator.

Highlight: `RefHighlightText` / `AppHighlightText` + `appliedKeyword` — `fw/10-table-search-highlight.mdc`.  
`AppTable` / `AppStatusBadge` / `useFwFilterPanel` = **legacy** — ikut **`03-ui-primevue.mdc`** / `dev-ref-customer` untuk modul baru.

```vue
<!-- Toolbar: Search (wajib) + Filter (opsional) + Tombol aksi -->
<div class="grid grid-cols-12 gap-2 w-full mb-3">
  <div class="col-span-8 flex gap-2 align-items-center flex-wrap">
    <IconField>
      <InputIcon class="pi pi-search" />
      <InputText
        v-model="keyword"
        placeholder="Cari nama / username / email..."
        class="w-full"
        @keyup.enter="onFilterChange"
        size="small"
      />
    </IconField>
    <Select
      v-model="filterGroup"
      :options="[{ id: '', name: 'Semua' }, ...filterOptions]"
      placeholder="Pilih filter"
      option-label="name"
      option-value="id"
      class="w-12rem"
      size="small"
      @update:model-value="onFilterChange"
    />
  </div>
  <div class="col-span-4 flex gap-2 flex-wrap">
    <Button label="Refresh" icon="pi pi-refresh" severity="secondary" variant="outlined" size="small" @click="load" />
    <Button label="Tambah" icon="pi pi-plus" size="small" @click="onCreate" />
  </div>
</div>
<DataTable :value="items" dataKey="id" :loading="loading" scrollable scrollHeight="flex"
  class="p-datatable-sm" stripedRows showGridlines>
  <Column header="No." style="width: 3.5rem">
    <template #body="{ index }">
      {{ (page - 1) * limit + index + 1 }}
    </template>
  </Column>
  <Column header="Nama" sortable>
    <template #body="{ data }">
      <AppHighlightText :text="data.name" :keyword="appliedKeyword" />
    </template>
  </Column>
  <Column field="status" header="Status">
    <template #body="{ data }">
      <Tag class="text-xs" :severity="data.active ? 'success' : 'secondary'">{{ data.active ? 'Aktif' : 'Nonaktif' }}</Tag>
    </template>
  </Column>
  <Column header="Aksi">
    <template #body="{ data }">
      <Button icon="pi pi-pencil" text rounded size="small" aria-label="Edit" @click="onEdit(data)" />
      <Button icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Hapus" @click="onDelete(data)" />
    </template>
  </Column>
  <template #empty><div class="p-4 text-center text-color-secondary">Tidak ada data.</div></template>
  <template #footer>
    <AppPaginatorBar
      :first="(page - 1) * limit"
      :rows="limit"
      :total-records="total"
      :rows-per-page-options="[10, 20, 50, 100]"
      record-label="data"
      rows-dropdown-input-id="my-module-list-rows"
      @page="onPageChange"
    />
  </template>
</DataTable>
```

**Script (server-side list):** `onPageChange(event)` membaca `event.page` (0-based), `event.rows`, `event.first`; sinkronkan state halaman/limit lalu panggil `load()`. `AppPaginatorBar` tidak perlu di-import — terdaftar global di `apps/web/resources/js/app.js`.

### Dialog Form — `AppModalDialog`

Komponen global (terdaftar `app.js`). Form/preview panjang: `size="form"` + **`maximizable`**. Konfirmasi/sukses: `size="sm"` tanpa maximize. **Jangan** default `80vw`. Rinci: rule **`fw/03-ui-primevue.mdc`** §4.

```vue
<AppModalDialog
  v-model:visible="visible"
  variant="primary"
  icon="pi pi-pencil"
  title="Edit"
  subtitle="Perbarui data"
  size="form"
  maximizable
>
  <div class="flex flex-column gap-3">
    <div>
      <label for="name" class="block mb-1 font-medium">Nama</label>
      <InputText id="name" v-model="form.name" class="w-full" />
    </div>
  </div>
  <template #footer>
    <Button label="Batal" severity="secondary" outlined @click="visible = false" />
    <Button label="Simpan" @click="onSave" />
  </template>
</AppModalDialog>
```

**Catatan maximize:** pakai `width` / `size`, bukan `maxWidth` — `.p-dialog-maximized` tidak menghapus `max-width` inline. Hindari `breakpoints` dengan `width: … !important` bila dialog maximizable.
### Input (Gaya Diamond)

```vue
<!-- Search dengan ikon -->
<span class="p-input-icon-left">
  <i class="pi pi-search" />
  <InputText v-model="keyword" placeholder="Cari..." />
</span>

<!-- Form field dengan label & error -->
<div class="flex flex-column gap-2">
  <label for="username" class="font-medium">Username</label>
  <InputText id="username" v-model="form.username" class="w-full" :invalid="!!errors.username" />
  <Message v-if="errors.username" severity="error" size="small" variant="simple">{{ errors.username }}</Message>
</div>
```

**Komponen**: InputText, InputNumber, Textarea, Select, DatePicker, ColorPicker, InputSwitch, Checkbox, InputGroup. **`FloatLabel`** opsional — hanya jika eksplisit diminta (bukan default).

### Button (Gaya Diamond)

```vue
<!-- Aksi utama / simpan -->
<Button label="Simpan" icon="pi pi-check" @click="onSave" />

<!-- Batal / sekunder -->
<Button label="Batal" severity="secondary" variant="outlined" @click="onCancel" />

<!-- Hapus -->
<Button label="Hapus" icon="pi pi-trash" severity="danger" @click="onDelete" />

<!-- Icon-only di tabel (wajib aria-label) -->
<Button icon="pi pi-pencil" text rounded size="small" aria-label="Edit" @click="onEdit(data)" />
<Button icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Hapus" @click="onDelete(data)" />

<!-- Loading -->
<Button label="Muat" icon="pi pi-refresh" :loading="loading" @click="load" />
```

**Severity**: primary, secondary, success, info, warn, help, danger, contrast  
**Variant**: filled (default), outlined, text, link  
**Size**: small, large

### Menu, Message, Panel, Overlay, Timeline, Chart, List

```vue
<!-- Message: error/success/info, variant simple untuk validasi -->
<Message severity="error">Pesan error</Message>
<Message severity="error" variant="simple" size="small">Username wajib</Message>

<!-- Panel: pengelompokan konten -->
<Panel header="Judul">
  <p>Konten...</p>
</Panel>

<!-- OverlayPanel: popover -->
<Button @click="op.toggle($event)">Tampilkan</Button>
<OverlayPanel ref="op">Konten popover</OverlayPanel>

<!-- Timeline: urutan event -->
<Timeline :value="events">
  <template #content="{ item }">{{ item.status }}</template>
</Timeline>

<!-- Chart: line, bar, pie (perlu chart.js) -->
<Chart type="line" :data="chartData" />
```

**Komponen**: Message, Panel, Menubar, TieredMenu, ContextMenu, Breadcrumb, OverlayPanel, Timeline, Chart, DataView.

### Tree & TreeTable (Diamond)

Lihat [Diamond Tree](https://diamond.primevue.org/uikit/tree), [PrimeVue Tree](https://primevue.org/tree/), [PrimeVue TreeTable](https://primevue.org/treetable/).

```vue
<!-- Tree: data hierarki -->
<Tree :value="nodes" v-model:expandedKeys="expandedKeys" selectionMode="single" :filter="true" filterMode="lenient">
  <template #default="slotProps"><b>{{ slotProps.node.label }}</b></template>
</Tree>

<!-- TreeTable: tree dalam tabel -->
<TreeTable :value="nodes" v-model:expandedKeys="expandedKeys">
  <Column field="name" header="Name" expander />
  <Column field="size" header="Size" />
  <Column field="type" header="Type" />
</TreeTable>
```

### Misc (Diamond)

Lihat [Diamond Misc](https://diamond.primevue.org/uikit/misc).

```vue
<!-- ProgressBar, Badge, Tag, Chip, Avatar, ScrollTop -->
<ProgressBar :value="60" />
<Badge value="5" />
<Tag value="Aktif" severity="success" />
<Chip label="Action" removable />
<Avatar label="P" shape="circle" />
<ScrollTop />
```

### Form Layout (Diamond)

Lihat [Diamond Form Layout](https://diamond.primevue.org/uikit/formlayout).

**Default:** label di atas field (bukan floating). Contoh grid:

```vue
<!-- Grid: p-formgrid, p-grid, p-field, p-fluid — pola default label -->
<div class="p-formgrid p-grid">
  <div class="p-field p-col-12 p-md-6">
    <label for="firstname" class="block mb-1 font-medium">Firstname</label>
    <InputText id="firstname" v-model="form.firstname" class="w-full" />
  </div>
</div>
```

**FloatLabel** (over / in / on) — **hanya** jika permintaan secara eksplisit menginginkan floating label; bukan default:

```vue
<FloatLabel variant="over">
  <InputText id="username" v-model="value" />
  <label for="username">Username</label>
</FloatLabel>
```

### Media (Diamond)

Lihat [Diamond Media](https://diamond.primevue.org/uikit/media), [PrimeVue Carousel](https://primevue.org/carousel/), [PrimeVue Galleria](https://primevue.org/galleria/).

```vue
<!-- Carousel: slider konten -->
<Carousel :value="items" :numVisible="3" :numScroll="1" :responsiveOptions="responsiveOptions">
  <template #item="slotProps">
    <div class="border rounded p-4">{{ slotProps.data.name }}</div>
  </template>
</Carousel>

<!-- Galleria: galeri gambar -->
<Galleria :value="images" :numVisible="5" :showItemNavigators="true">
  <template #item="slotProps">
    <img :src="slotProps.item.itemImageSrc" :alt="slotProps.item.alt" />
  </template>
  <template #thumbnail="slotProps">
    <img :src="slotProps.item.thumbnailImageSrc" :alt="slotProps.item.alt" />
  </template>
</Galleria>
```

## Common Pitfalls

- Modul baru: **list/CRUD** → **`dev-ref-customer`** (shell header/body/footer); **dashboard** → **`dev-ref-dashboard-customer`** (tanpa shell). Bukan `fw-berita` / `dev-sample-*`.
- Jangan impor komponen dari `apps/mod/dev-ref-customer` atau `dev-ref-dashboard-customer` ke modul lain (isolasi) — salin pola ke folder modul sendiri.
- Jangan memaksa shell header/body/footer pada dashboard; jangan memakai layout flat dashboard untuk list/CRUD.
- Jangan memaksa `AppTable` / formgrid / `Card` wajib lama.
- Tetap: `useToast`/`useSwal`, `AppPageAlert` + `formatUserFacingError`, hindari deprecated.

## Additional Resources

- **Referensi lengkap komponen**: [COMPONENTS.md](COMPONENTS.md) — daftar semua komponen PrimeVue dengan import, props, slot, dan contoh.
- **Quick reference rule**: `.cursor/rules/fw/05-primevue-imports.mdc` — tabel ringkas untuk lookup cepat saat mengedit `.vue`.
