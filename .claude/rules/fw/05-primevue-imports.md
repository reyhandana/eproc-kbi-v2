<!-- Tabel import & contoh minimal komponen PrimeVue — lookup saat mengedit .vue. -->


# PrimeVue — referensi import komponen

Proyek memakai PrimeVue. `@/components/ui` hanya jika kebutuhan spesifik. Aturan & kriteria UX: `.claude/rules/fw/03-ui-primevue.md` · detail: `.claude/skills/primevue-development/SKILL.md` dan `COMPONENTS.md`.

**Deprecated:** Jangan memperkenalkan komponen/API yang sudah deprecated menurut dokumentasi PrimeVue versi proyek — lihat § *Versi & hindari deprecated* di `fw/03-ui-primevue.md`, [Migration](https://primevue.org/guides/migration/), dan **tabel ringkas** di `.claude/skills/primevue-development/COMPONENTS.md` (*Daftar komponen deprecated*). Tabel import di bawah adalah lookup; jika dokumen resmi mengganti nama, ikuti dokumen.

**Theme dark/light** · variabel `--fw-*`. **SSOT UI dual:** modul biasa → `apps/mod/dev-ref-customer/` (shell header/body/footer); dashboard → `apps/mod/dev-ref-dashboard-customer/` (tanpa shell) — `fw/03-ui-primevue.md`. Dialog modul baru: **`AppModalDialog`**. `AppPageAlert` untuk error halaman. Helper `AppTable` / `AppStatusBadge` / `AppFilterPanel` = **legacy** (jangan untuk modul baru).

---

## Komponen global (tidak perlu import di modul)

Terdaftar di `apps/web/resources/js/app.js`.

| Komponen | File | Catatan |
|----------|------|---------|
| AppPaginatorBar | `@/components/ui/AppPaginatorBar.vue` | Dipakai di list acuan; atau `Paginator` native |
| AppTableSearchBar | `@/components/ui/AppTableSearchBar.vue` | Dipakai di list acuan (opsional di modul lain) |
| AppHighlightText | `@/components/ui/AppHighlightText.vue` | Alternatif global untuk highlight; acuan pakai `RefHighlightText` lokal |
| AppPageAlert | `@/components/ui/AppPageAlert.vue` | Error **muat halaman** — **`fw/16-user-facing-errors.md`** |
| AppModalDialog | `@/components/ui/AppModalDialog.vue` | Dialog standar modul — `size` sm/md/form, `maximizable`; CSS `fw-modal-dialog.css` — **`fw/03-ui-primevue` §4** |
| AppStatusBadge | `@/components/ui/AppStatusBadge.vue` | **Legacy** — acuan pakai `RefStatusTag` |
| AppFilterActions | `@/components/ui/AppFilterActions.vue` | **Legacy** filter panel |

---

## Form (input & pilihan)

| Komponen | Import | Contoh minimal |
|----------|--------|----------------|
| InputText | `primevue/inputtext` | `<InputText v-model="x" />` — size, fluid, variant, invalid |
| InputNumber | `primevue/inputnumber` | `<InputNumber v-model="n" />` |
| Textarea | `primevue/textarea` | `<Textarea v-model="x" />` |
| InputMask | `primevue/inputmask` | `<InputMask v-model="x" mask="99-999" />` |
| InputOtp | `primevue/inputotp` | `<InputOtp v-model="otp" :length="6" />` |
| Password | `primevue/password` | `<Password v-model="pwd" toggleMask />` |
| AutoComplete | `primevue/autocomplete` | `<AutoComplete v-model="x" :suggestions="items" />` |
| Select | `primevue/select` | `<Select v-model="x" :options="opts" option-label="label" />` — pilihan daftar; **`Dropdown` deprecated** → pakai `Select` |
| MultiSelect | `primevue/multiselect` | `<MultiSelect v-model="x" :options="opts" optionLabel="label" />` |
| CascadeSelect | `primevue/cascadeselect` | `<CascadeSelect v-model="x" :options="tree" optionLabel="label" />` |
| TreeSelect | `primevue/treeselect` | `<TreeSelect v-model="x" :options="nodes" />` |
| Listbox | `primevue/listbox` | `<Listbox v-model="x" :options="opts" />` |
| Checkbox | `primevue/checkbox` | `<Checkbox v-model="checked" :binary="true" />` |
| RadioButton | `primevue/radiobutton` | `<RadioButton v-model="x" value="a" />` |
| ToggleSwitch | `primevue/toggleswitch` | `<ToggleSwitch v-model="on" />` |
| ToggleButton | `primevue/togglebutton` | `<ToggleButton v-model="x" onLabel="On" offLabel="Off" />` |
| SelectButton | `primevue/selectbutton` | `<SelectButton v-model="x" :options="opts" />` |
| Rating | `primevue/rating` | `<Rating v-model="stars" />` |
| Slider | `primevue/slider` | `<Slider v-model="val" />` |
| Knob | `primevue/knob` | `<Knob v-model="val" />` |
| ColorPicker | `primevue/colorpicker` | `<ColorPicker v-model="color" />` — hex, rgb, hsb |
| DatePicker | `primevue/datepicker` | `<DatePicker v-model="date" />` — **fitur baru:** utamakan ini jika [Migration](https://primevue.org/guides/migration/) versi proyek menganjurkan |
| Calendar | `primevue/calendar` | `<Calendar v-model="date" />` — legacy; untuk kode baru pertimbangkan `DatePicker` di atas |
| Editor | `primevue/editor` | `<Editor v-model="html" />` |
| FloatLabel | `primevue/floatlabel` | Opsional; **default label:** `<label for="x">` + `InputText id="x"` — `FloatLabel` hanya jika eksplisit diminta. Contoh: `<FloatLabel><InputText id="x" v-model="v" /><label for="x">Label</label></FloatLabel>` |
| IconField | `primevue/iconfield` | `<IconField iconPosition="left"><InputIcon><i class="pi pi-search" /></InputIcon><InputText /></IconField>` |
| InputGroup | `primevue/inputgroup` | `<InputGroup><InputGroupAddon><i class="pi pi-user" /></InputGroupAddon><InputText /></InputGroup>` |
| KeyFilter | `primevue/keyfilter` | `<InputText v-model="x" :keyfilter="keyfilter" />` |

---

## Button & data

| Komponen | Import | Contoh minimal |
|----------|--------|----------------|
| Button | `primevue/button` | `<Button label="Simpan" icon="pi pi-check" />` |
| SpeedDial | `primevue/speeddial` | `<SpeedDial :model="items" />` |
| SplitButton | `primevue/splitbutton` | `<SplitButton label="Save" :model="menuItems" @click="save" />` |
| DataTable | `primevue/datatable` | **Standar baru:** pola `CustomerListView` di `dev-ref-customer`. `AppTable` = legacy |
| DataView | `primevue/dataview` | `<DataView :value="items">` + `#list` / `#grid` |
| Tree | `primevue/tree` | `<Tree :value="nodes" v-model:expandedKeys="expanded" />` |
| TreeTable | `primevue/treetable` | `<TreeTable :value="nodes">` + `Column` expander |
| Paginator | `primevue/paginator` | Native OK. `AppPaginatorBar` opsional helper |
| OrderList | `primevue/orderlist` | `<OrderList v-model="items" />` |
| PickList | `primevue/picklist` | `<PickList v-model="pickData" />` |
| VirtualScroller | `primevue/virtualscroller` | `<VirtualScroller :items="items" />` |
| Timeline | `primevue/timeline` | `<Timeline :value="events">` + `#content` |
| OrgChart | `primevue/orgchart` | `<OrgChart :value="data" />` |

---

## Panel, overlay, menu

| Komponen | Import | Contoh minimal |
|----------|--------|----------------|
| Panel | `primevue/panel` | `<Panel header="Judul">` |
| Card | `primevue/card` | Legacy wrapper; standar baru: shell CSS seperti `dev-ref-customer` |
| Accordion | `primevue/accordion` | `<Accordion :value="openIndex">...</Accordion>` |
| Tabs | `primevue/tabs` | `Tabs` + `Tab` / `TabList` / … (struktur sesuai docs versi proyek). **Label tab: utamakan ikon PrimeIcons + teks** — lihat `fw/03-ui-primevue.md` §8 (contoh: `inline-flex align-items-center gap-2` + `<i class="pi pi-user" aria-hidden="true" />` + teks) |
| TabView | `primevue/tabview` | `<TabView><TabPanel>...</TabPanel></TabView>` |
| Toolbar | `primevue/toolbar` | `#start`, `#center`, `#end` |
| Fieldset | `primevue/fieldset` | `<Fieldset legend="Judul">` |
| Divider | `primevue/divider` | `<Divider />` |
| Splitter | `primevue/splitter` | `<Splitter><SplitterPanel>...</SplitterPanel></Splitter>` |
| ScrollPanel | `primevue/scrollpanel` | `<ScrollPanel>...</ScrollPanel>` |
| Stepper | `primevue/stepper` | `<Stepper :model="steps" />` |
| Dialog | `primevue/dialog` | Raw PrimeVue — modul baru utamakan **`AppModalDialog`** (`03-ui-primevue` §4) |
| ConfirmDialog | `primevue/confirmdialog` | `<ConfirmDialog />` + `useConfirm()` |
| ConfirmPopup | `primevue/confirmpopup` | `<ConfirmPopup />` + `confirm.require()` |
| Drawer | `primevue/drawer` | `<Drawer v-model:visible="v" position="right">` |
| OverlayPanel | `primevue/overlaypanel` | `<OverlayPanel ref="op">` |
| Popover | `primevue/popover` | `<Popover ref="pop">` |
| Tooltip | `primevue/tooltip` | `<Tooltip>...</Tooltip>` |
| DynamicDialog | `primevue/dynamicdialog` | `dialog.open(Component, props)` |
| Menubar | `primevue/menubar` | `<Menubar :model="items" />` |
| Menu | `primevue/menu` | `<Menu ref="menu" :model="items" />` |
| TieredMenu | `primevue/tieredmenu` | `<TieredMenu :model="items" />` |
| ContextMenu | `primevue/contextmenu` | `<ContextMenu ref="ctx" :model="items" />` |
| Breadcrumb | `primevue/breadcrumb` | `<Breadcrumb :model="items" />` |
| MegaMenu | `primevue/megamenu` | `<MegaMenu :model="items" />` |
| PanelMenu | `primevue/panelmenu` | `<PanelMenu :model="items" />` |
| Dock | `primevue/dock` | `<Dock :model="items" />` |

---

## Messages, file, chart, media, misc

| Komponen | Import | Contoh minimal |
|----------|--------|----------------|
| Message | `primevue/message` | `variant="simple"` `size="small"` untuk validasi |
| Toast (notifikasi) | `@/composables/useToast` | `toast.success('…')` / `error` / `info` / `warning` — **bukan** `primevue/usetoast` atau `.add(...)` |
| Upload | `primevue/upload` | `<FileUpload mode="basic" @select="onUpload" />` |
| Chart | `primevue/chart` | butuh chart.js |
| Carousel | `primevue/carousel` | slot `#item` |
| Galleria | `primevue/galleria` | `#item`, `#thumbnail` |
| Image | `primevue/image` | `preview` |
| ImageCompare | `primevue/imagecompare` | `:before` `:after` |
| Tag | `primevue/tag` | severity |
| Chip | `primevue/chip` | `removable` |
| Badge | `primevue/badge` | |
| Avatar | `primevue/avatar` | |
| ProgressBar | `primevue/progressbar` | |
| ProgressSpinner | `primevue/progressspinner` | |
| Skeleton | `primevue/skeleton` | |
| ScrollTop | `primevue/scrolltop` | |
| BlockUI | `primevue/blockui` | |
| Deferred | `primevue/deferred` | |
| Inplace | `primevue/inplace` | |
| MeterGroup | `primevue/metergroup` | |
| AnimateOnScroll | `primevue/animateonscroll` | |
| FocusTrap | `primevue/focustrap` | |
| Fluid | `primevue/fluid` | |
| Ripple | `primevue/ripple` | |
| StyleClass | `primevue/styleclass` | |
| Terminal | `primevue/terminal` | |

---

## Ikon & layout

PrimeIcons · PrimeFlex — singkat di `.claude/rules/fw/03-ui-primevue.md` §3.

Docs: https://primevue.org/
