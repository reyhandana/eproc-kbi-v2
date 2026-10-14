<!-- Header modul baru (ikon, judul, subjudul) wajib dari metadata fw_modules via boot — bukan hardcode di Vue. -->


# Header modul dari metadata `fw_modules`

Untuk kasus **header halaman modul** (chrome list/dashboard), rule ini **melengkapi** `03-ui-primevue.md` (shell `drc-shell-header` / page header `ddc-page-header`). **Jangan** hardcode ikon, judul, atau subjudul di Vue modul baru.

Berlaku saat **mengembangkan modul baru** (atau menambah header pada modul yang belum punya). Jangan mass-refactor header lama kecuali diminta.

## Sumber data (wajib)

Metadata dari **`fw_modules`** yang sudah ada di boot: `useAuthStore().modules` (array flat atau pohon `children`). Cari baris dengan `module_id` **identik** `MODULE_ID` folder modul (rekursif jika ada `children`).

| UI header | Kolom / field | Catatan |
|-----------|----------------|---------|
| **Ikon** | `icon` | Format `fw_modules.icon` — parse `parseIconField` (`iconField.js`); render **`AppMenuIcon`** (impor `@/components/ui/AppMenuIcon.vue`) agar warna/`sv:` ikut. Fallback kelas: `pi pi-fw pi-folder` jika kosong. |
| **Judul (title)** | `name` | Nama tampilan modul (bukan kolom `module` PascalCase). Fallback: `module_id`. |
| **Subjudul** | `description` | Jika kosong setelah trim → **jangan** tampilkan elemen subjudul (bukan teks dummy). |

**Dilarang** memakai `fw_modules.module` (nama kelas metadata) sebagai judul header.

Pastikan skrip registrasi SQL (`docs/database/script/`) mengisi **`name`**, **`description`**, **`icon`** — header membaca itu, bukan string di `.vue`.

## Pola (list / dashboard)

```javascript
import { computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { parseIconField, iconSeverityToPrimeflexClass } from '@/utils/iconField';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';

const MODULE_ID = 'nama-modul'; // sama dengan folder
const auth = useAuthStore();

/** Cari node boot (flat atau pohon) by module_id. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk layar ini (boot). */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
/** Subjudul = description; kosong = sembunyikan. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Props AppMenuIcon dari string icon. */
const pageIconProps = computed(() => {
  const { classNames, color, severity } = parseIconField(String(fwModule.value?.icon ?? ''));
  return {
    icon: classNames || 'pi pi-fw pi-folder',
    iconStyle: color ? { color } : null,
    iconColorClass: severity ? iconSeverityToPrimeflexClass(severity) : '',
  };
});
```

```vue
<h1 class="drc-page-title">
  <AppMenuIcon v-bind="pageIconProps" aria-hidden="true" />
  <span>{{ pageTitle }}</span>
</h1>
<p v-if="pageSubtitle" class="drc-page-subtitle">{{ pageSubtitle }}</p>
```

Dashboard: kelas `ddc-page-title` / `ddc-page-subtitle` — sumber field **sama**.

## Pengecualian (bukan header modul)

Judul **konteks layar** boleh hardcode/dinamis: form tambah/ubah (“Tambah …”), judul record di detail, judul dialog. Jangan mengganti chrome **header modul** (list/dashboard) dengan string itu.

Tombol aksi di kanan header (Add, filter) tetap milik layar — bukan dari `fw_modules`.

## Jangan

- Hardcode `<i class="ti ti-…">` + judul tetap di header list/dashboard modul baru
- Mengambil judul dari tab store saja tanpa `name` boot (tab sudah dari `name`; header harus selaras metadata yang sama)
- Memanggil `module('modul-lain', …)` hanya untuk picklist metadata sendiri — pakai `auth.modules`
