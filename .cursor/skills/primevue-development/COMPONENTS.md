# PrimeVue — Referensi Lengkap Komponen

Dokumentasi ini melengkapi [SKILL.md](SKILL.md). Untuk quick reference, lihat `.cursor/rules/fw/05-primevue-imports.mdc`.

**Deprecation:** Sebelum menambah komponen baru, cek [PrimeVue Migration](https://primevue.org/guides/migration/) untuk versi `primevue` di `package.json`. Jangan mengandalkan daftar di file ini jika bertentangan dengan dokumentasi resmi.

### Daftar komponen deprecated — hindari untuk kode baru (PrimeVue 4.x)

**Cakupan:** selaras proyek (`primevue` ^4.x di `package.json`). **Sumber utama:** [Migration](https://primevue.org/guides/migration/) — jika PrimeVue memperbarui daftar, ikuti docs; tabel ini hanya **bantuan cepat** dan perlu dicek ulang saat **upgrade major/minor** PrimeVue.

**Memverifikasi di versi terpasang:** komponen berikut memunculkan `console.warn('Deprecated since v4. …')` di runtime — daftar dapat dicek ulang dengan mencari string itu di `node_modules/primevue` (mis. `grep -r "Deprecated since v4" node_modules/primevue --include='*.vue'`).

| Hindari (`primevue/…`) | Utamakan | Keterangan singkat |
|------------------------|----------|---------------------|
| `dropdown` | `select` | Wrapper tipis di atas `Select`. |
| `calendar` | `datepicker` | Wrapper tipis di atas `DatePicker`. |
| `tabview` | `tabs` (+ `tablist`, `tab`, `tabpanels`, `tabpanel` sesuai docs) | `TabView` deprecated; **`tabpanel` tetap dipakai** dalam struktur `Tabs` baru — jangan disamakan dengan “hindari”. **Label tab:** utamakan **ikon PrimeIcons + teks** — `.cursor/rules/fw/03-ui-primevue.mdc` §8. |
| `inputswitch` | `toggleswitch` | Wrapper tipis di atas `ToggleSwitch`. |
| `chips` | `inputchips` (langsung) atau `autocomplete` + *typeahead* | `Chips` deprecated → `InputChips`; **`InputChips` juga memperingatkan** → utamakan `AutoComplete` + typeahead bila cocok dengan UX. |
| `overlaypanel` | `popover` | Wrapper tipis di atas `Popover`. |
| `sidebar` | `drawer` | Wrapper tipis di atas `Drawer`. |
| `accordiontab` | struktur **`accordion`** + **`accordionpanel`** (+ header/content) baru | `AccordionTab` deprecated — ikuti contoh Accordion v4 di docs. |

**Kode lama** yang masih memakai komponen di kolom “Hindari” boleh tetap sampai file direfaktor; **jangan menambah** import baru untuk itu.

---

## Form Components

### InputText
```javascript
import InputText from 'primevue/inputtext';
```
- Props: `v-model`, `size` (small|large), `fluid`, `variant` (outlined|filled), `invalid`, `disabled`, `placeholder`
- Search: `p-input-icon-left` + `<i class="pi pi-search" />`

### InputNumber
```javascript
import InputNumber from 'primevue/inputnumber';
```
- Props: `v-model`, `min`, `max`, `step`, `minFractionDigits`, `maxFractionDigits`, `currency`, `locale`

### Textarea
```javascript
import Textarea from 'primevue/textarea';
```
- Props: `v-model`, `rows`, `autoResize`, `disabled`

### Password
```javascript
import Password from 'primevue/password';
```
- Props: `v-model`, `toggleMask`, `feedback`

### AutoComplete
```javascript
import AutoComplete from 'primevue/autocomplete';
```
- Props: `v-model`, `:suggestions`, `@complete` (event untuk fetch suggestions), `optionLabel`, `dropdown`

### Select
```javascript
import Select from 'primevue/select';
```
- Props: `v-model`, `:options`, `optionLabel`, `optionValue`, `placeholder`, `filter`, `showClear`
- **`Dropdown` (`primevue/dropdown`) deprecated** di PrimeVue 4 — untuk pilihan daftar gunakan **`Select`**; lihat [Migration](https://primevue.org/guides/migration/).

### MultiSelect
```javascript
import MultiSelect from 'primevue/multiselect';
```
- Props: `v-model`, `:options`, `optionLabel`, `optionValue`, `filter`, `display="chip"`

### CascadeSelect
```javascript
import CascadeSelect from 'primevue/cascadeselect';
```
- Props: `v-model`, `:options` (hierarki), `optionLabel`, `optionGroupLabel`

### TreeSelect
```javascript
import TreeSelect from 'primevue/treeselect';
```
- Props: `v-model`, `:options` (TreeNode[]), `optionLabel`, `placeholder`

### Checkbox
```javascript
import Checkbox from 'primevue/checkbox';
```
- Props: `v-model`, `:binary="true"` (boolean), `:value` (untuk array), `disabled`

### RadioButton
```javascript
import RadioButton from 'primevue/radiobutton';
```
- Props: `v-model`, `:value`, `name`, `inputId`

### ToggleSwitch
```javascript
import ToggleSwitch from 'primevue/toggleswitch';
```
- Props: `v-model`, `disabled`

### SelectButton
```javascript
import SelectButton from 'primevue/selectbutton';
```
- Props: `v-model`, `:options`, `optionLabel`, `optionValue`, `multiple`

### Slider
```javascript
import Slider from 'primevue/slider';
```
- Props: `v-model`, `min`, `max`, `step`, `range` (untuk range slider)

### ColorPicker
```javascript
import ColorPicker from 'primevue/colorpicker';
```
- Props: `v-model`, `format` (hex|rgb|hsb), `inline`, `disabled`
- Docs: https://primevue.org/colorpicker/

### DatePicker / Calendar
```javascript
import DatePicker from 'primevue/datepicker';
// Hindari untuk kode baru:
// import Calendar from 'primevue/calendar';
```
- Props: `v-model`, `dateFormat`, `showTime`, `selectionMode` (single|multiple|range), `showIcon`
- **`Calendar` deprecated** di PrimeVue 4 — kode baru pakai **`DatePicker`** (lihat tabel deprecated di atas).

### FloatLabel
```javascript
import FloatLabel from 'primevue/floatlabel';
```
- Props: `variant` (over|in|on)
- Slot: Input + label
- **Default proyek:** field dengan label → utamakan **`<label for>` + `id`** pada input (lihat `.cursor/rules/fw/03-ui-primevue.mdc` §4). **`FloatLabel`** hanya jika desain/permintaan secara eksplisit meminta floating label — bukan default agen/kode baru.

### Tabs
```javascript
import Tabs from 'primevue/tabs';
import TabList from 'primevue/tablist';
import Tab from 'primevue/tab';
import TabPanels from 'primevue/tabpanels';
import TabPanel from 'primevue/tabpanel';
```
- Struktur & nama slot ikuti [dokumentasi Tabs](https://primevue.org/tabs/) untuk versi `primevue` di `package.json` (impor bisa disesuaikan API minor).
- **Default proyek:** pada setiap tab, **utamakan label berisi ikon PrimeIcons + teks** (bukan teks polos saja), selaras `.cursor/rules/fw/03-ui-primevue.mdc` §8 — pola umum: wrapper `inline-flex align-items-center gap-2`, `<i class="pi pi-…" aria-hidden="true" />` + teks.
- **`TabView`** / `TabPanel` lama: hindari untuk kode baru — gunakan **`Tabs`** (lihat tabel deprecated di atas).

### Editor
```javascript
import Editor from 'primevue/editor';
```
- Props: `v-model` (HTML string)
- Perlu Quill

---

## Button & Data

### Button
```javascript
import Button from 'primevue/button';
```
- Props: `label`, `icon`, `iconPos` (left|right), `severity` (primary|secondary|success|info|warn|help|danger|contrast), `variant` (filled|outlined|text|link), `size` (small|large), `:loading`, `:disabled`
- Icon-only: **wajib** `aria-label`

### DataTable
```javascript
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
```
- Props: `:value`, `dataKey`, `:loading`, `scrollable`, `scrollHeight="flex"`, `stripedRows`, `showGridlines`, `paginator`, `:rows`, `:totalRecords`, `:lazy`, `@page`
- Slot: `#header`, `#empty`, `#footer`, `#loading`
- Column: `field`, `header`, `sortable`, `body` (slot)
- **Kolom nomor baris (default):** kolom pertama = urutan tampilan (`header="No."` atau `#`, `#body="{ index }"`, rumus `first + index + 1` atau `(page - 1) * rows + index + 1` — lihat `.cursor/rules/fw/03-ui-primevue.mdc` §6).
- **Paginator (modul baru, list server-side/lazy):** letakkan **`AppPaginatorBar`** di slot **`#footer`** — komponen global (`apps/web/resources/js/components/ui/AppPaginatorBar.vue`, terdaftar di `app.js`). Jangan menyalin `Paginator` PrimeVue + `#container` manual. Aturan: `.cursor/rules/fw/03-ui-primevue.mdc` §6.
- **Tag di kolom:** jika **`Tag`** dipakai di dalam **`Column`** (slot `#body`), tambahkan **`class="text-xs"`** pada **`Tag`**.

### Tree
```javascript
import Tree from 'primevue/tree';
```
- Props: `:value` (TreeNode[]), `v-model:expandedKeys`, `v-model:selectionKeys`, `selectionMode` (single|multiple|checkbox), `:filter`, `filterMode` (lenient|strict)
- Slot: `#default`, `#url`

### TreeTable
```javascript
import TreeTable from 'primevue/treetable';
import Column from 'primevue/column';
```
- Props: `:value`, `v-model:expandedKeys`, `dataKey`
- Column dengan `expander` untuk toggle

### Timeline
```javascript
import Timeline from 'primevue/timeline';
```
- Props: `:value`, `align` (left|right|alternate)
- Slot: `#content`, `#marker`, `#opposite`

---

## Panel & Overlay

### Panel
```javascript
import Panel from 'primevue/panel';
```
- Props: `header`, `toggleable`, `collapsed`
- Slot: default (content)

### Card
```javascript
import Card from 'primevue/card';
```
- Slot: `#title`, `#subtitle`, `#content`, `#footer`

### Dialog
```javascript
import Dialog from 'primevue/dialog';
```
- Props: `v-model:visible`, `header`, `modal`, `maximizable`, `:style`, `:breakpoints`, `:closable`, `position` (center|top|bottom|left|right)
- **Modul baru:** utamakan **`AppModalDialog`** global (`size` sm/md/form + `maximizable`) — `fw/03-ui-primevue.mdc` §4
- Slot: default (body), `#header`, `#footer`

### AppModalDialog (global)
```vue
<!-- Terdaftar di app.js — tanpa import -->
<AppModalDialog v-model:visible="v" title="…" size="form" maximizable>
  …
  <template #footer>…</template>
</AppModalDialog>
```
- Props: `visible`, `variant`, `icon`, `title`, `subtitle`, `size` (sm|md|form), `width`, `maximizable`, `dismissableMask`, `dialogClass`
- CSS: `apps/web/resources/css/fw-modal-dialog.css`

### ConfirmDialog
```javascript
import ConfirmDialog from 'primevue/confirmdialog';
import { useConfirm } from 'primevue/useconfirm';
```
- `const confirm = useConfirm();`
- `confirm.require({ message, icon, accept, reject })`

### OverlayPanel
```javascript
import OverlayPanel from 'primevue/overlaypanel';
```
- Ref: `op.value.toggle($event)` atau `op.value.show($event)`

### Tooltip
```javascript
import Tooltip from 'primevue/tooltip';
```
- Directive: `v-tooltip="'text'"` atau `<Tooltip><template #content>...</template></Tooltip>`

---

## Messages & Misc

### Message
```javascript
import Message from 'primevue/message';
```
- Props: `severity` (success|info|warn|error|secondary|contrast), `variant` (simple), `size` (small)
- Validasi: `variant="simple"` `size="small"`

### Toast (notifikasi modul — proyek ini)

**Jangan** memakai `primevue/usetoast` + `toast.add({ severity, summary, detail })`. Gunakan composable aplikasi (**vue3-toastify**):

```javascript
import { useToast } from '@/composables/useToast';
```
- `const toast = useToast();`
- `toast.success('Pesan sukses')` · `toast.error('Pesan error')` · `toast.info('…')` · `toast.warning('…')` · `toast.default('…')`
- `toast.dismiss()` · `toast.promise(promise, { pending, success, error })`

Opsi default (posisi, `autoClose`) sudah di composable; gabungkan judul + detail dalam satu string bila perlu.

### Tag
```javascript
import Tag from 'primevue/tag';
```
- Props: `value`, `severity`, `icon`, `rounded` (pill)
- Di **`DataTable`** / **`Column`**: **`class="text-xs"`** pada **`Tag`** (badge selaras `p-datatable-sm`) — lihat `.cursor/rules/fw/03-ui-primevue.mdc` §6.

### ProgressBar
```javascript
import ProgressBar from 'primevue/progressbar';
```
- Props: `:value`, `showValue`, `mode` (determinate|indeterminate)

### Avatar
```javascript
import Avatar from 'primevue/avatar';
```
- Props: `label`, `icon`, `image`, `shape` (circle|square), `size`

---

## Komponen aplikasi (bukan PrimeVue)

| Komponen | Lokasi | Kapan dipakai |
|----------|--------|----------------|
| **AppPaginatorBar** | `apps/web/resources/js/components/ui/AppPaginatorBar.vue` | Bilah halaman untuk `DataTable` lazy/server-side — **wajib untuk modul baru** menggantikan pola `Paginator` custom |

---

## Link Dokumentasi

- [PrimeVue Components](https://primevue.org/)
- [PrimeFlex](https://primeflex.org/)
- [PrimeIcons](https://primereact.org/icons/)
- [Diamond UIKit](https://diamond.primevue.org/)
