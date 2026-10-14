<!-- Pesan UI dual audiens — developer (Message warn closable, hanya group_id developer) vs pengguna (narasi informatif). Melengkapi fw/16-user-facing-errors. -->


# Pesan di UI — developer vs pengguna

Untuk kasus **teks/petunjuk di layar modul** (bukan field `message` error API untuk user bisnis), rule ini **melengkapi** `16-user-facing-errors.md` dan **mengalahkan** larangan absolut “jangan tampilkan redaksi teknis di UI” **hanya** untuk jalur pesan developer di bawah.

Error API yang dibaca semua pengguna tetap mengikuti **`16-user-facing-errors.md`** + skill **`fw-user-facing-errors`** (`errValidate` / `formatUserFacingError` / `AppPageAlert`).

## Dua jalur (wajib pilih satu)

| Audiens | Kapan | Komponen & gaya | Isi |
|---------|--------|-----------------|-----|
| **Pengguna** | Semua grup / layar bisnis | `Message severity="info"` (atau copy bantuan lain); error halaman → `AppPageAlert` | Narasi **informatif**, mudah dipahami, Bahasa Indonesia — apa artinya bagi pekerjaan user, apa yang bisa dilakukan. Tanpa nama tabel/kolom/path API. |
| **Developer** | Hanya jika grup sesi = **`developer`** | PrimeVue **`Message`** · **`severity="warn"`** · **`closable`** | Boleh teknis (skema, path, hint debug). **Jangan** tampil ke grup bisnis. |

## Pesan untuk developer (WAJIB)

1. **Gate visibility:** tampil **hanya** jika `auth.active_group_id === 'developer'`.
   - Sumber: `useAuthStore()` → `active_group_id` (grup sesi efektif).
   - **Jangan** mengandalkan `isadmin` / `isAdmin` saja — harus `group_id` **`developer`**.
   - Jika user punya grup developer tetapi sesi aktif grup lain (atau mode semua grup), **sembunyikan** pesan teknis.
2. **Komponen:** `<Message severity="warn" closable …>` (PrimeVue `primevue/message`).
3. **Closable:** wajib bisa ditutup; simpan state dismiss (mis. `ref(false)` + `@close`) agar tidak muncul lagi di sesi layar yang sama setelah user menutup.
4. **Jangan** memakai `AppPageAlert` / toast error pengguna untuk petunjuk teknis developer.
5. **Jangan** menyisipkan teks teknis developer ke body `message` respons API yang dikonsumsi user bisnis — tetap user-facing di API; petunjuk dev hanya di UI yang di-gate.

### Pola Vue (acuan)

```javascript
import { computed, ref } from 'vue';
import { useAuthStore } from '@/stores/auth';
import Message from 'primevue/message';

const auth = useAuthStore();
/** True hanya saat grup sesi aktif = developer. */
const isDeveloperGroup = computed(() => auth.active_group_id === 'developer');
/** User sudah menutup kotak pesan developer di layar ini. */
const devHintDismissed = ref(false);
```

```vue
<Message
  v-if="isDeveloperGroup && !devHintDismissed"
  severity="warn"
  closable
  class="mb-3 w-full"
  @close="devHintDismissed = true"
>
  <!-- teks teknis untuk developer -->
</Message>
```

## Pesan untuk pengguna (WAJIB)

- Narasi jelas: konteks fitur, dampak ke data/pekerjaan, langkah yang bisa diambil.
- **Dilarang** di copy pengguna: nama tabel/kolom DB, `POST /api/m/…`, istilah internal framework, hint refactor.
- Error muat halaman / aksi: tetap **`formatUserFacingError`** + `AppPageAlert` / toast — lihat **`16-user-facing-errors.md`**.

### Contoh redaksi pengguna

| Jangan | Pakai |
|--------|-------|
| `Kolom ex_customers.status di-update saat simpan.` | `Status yang Anda pilih muncul di daftar pelanggan. Mengubah opsi di sini tidak mengubah data yang sudah tersimpan.` |

## Checklist singkat

1. Teks teknis? → `Message` **warn** + **closable** + `v-if` **`active_group_id === 'developer'`**.
2. Teks untuk semua user? → narasi informatif; tanpa jargon DB/API.
3. Error API bisnis? → **`16-user-facing-errors`** (bukan kotak warn developer).
