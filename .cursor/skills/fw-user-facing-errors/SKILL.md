---
name: fw-user-facing-errors
description: Pesan error dan teks info/petunjuk UI ramah pengguna — SSOT fwUserFacingErrors (backend), userErrors.js + formatUserFacingError (frontend), AppPageAlert untuk error halaman; Message/info di Vue tanpa nama tabel/kolom. Aktif saat throw Error di handler, catch API di Vue, toast vs alert halaman, Message severity info, atau redaksi non-teknis.
---

# FW-Integra — Pesan dan teks UI untuk pengguna

Aturan ringkas: **`.cursor/rules/fw/16-user-facing-errors.mdc`**.

## Prinsip

| Audiens | Isi pesan / teks |
|---------|------------------|
| **Pengguna akhir** (body `message` API, `Message` info, subtitle, tooltip) | Bahasa Indonesia jelas: apa fiturnya, apa masalahnya, apa yang bisa dilakukan, dampak ke pekerjaan. |
| **Developer** (log server, `error.detail` hanya dev, stack trace, komentar kode, docs teknis) | Kode `ERR_*`, nama tabel/kolom, path API, hint refactor. |

**Jangan** menampilkan ke pengguna: nama tabel/kolom DB, kode internal, atau instruksi assign di kode.

## Teks info / petunjuk di layar (Vue)

Selain **error**, aturan yang sama berlaku untuk copy informatif yang dibaca user:

- **`Message severity="info"`** di atas tabel/form
- Subtitle **`Card`**, teks bantuan di form, empty state, konfirmasi Swal (subteks)

**Tulis** dari sudut pandang pengguna: fitur apa, kapan dipakai, apakah mengubah data lama.

**Contoh (master opsi status):**

| Jangan | Pakai |
|--------|-------|
| `Nilai disalin ke kolom ex_customers.status saat simpan.` | `Status yang Anda kelola di sini muncul di daftar pelanggan. Mengubah opsi tidak mengubah data yang sudah tersimpan.` |

Acuan teks info: `apps/mod/dev-ref-customer/` (standar baru); legacy: `dev-sample-customer`, `fw-berita`.

## Arsitektur SSOT

```
apps/mod/_shared/fwUserFacingErrors.ts   ← FW_MSG, errValidate(), errRbac()
apps/web/resources/js/utils/userErrors.js      ← formatUserFacingError() + LEGACY_MAP
apps/web/resources/js/composables/useUtils.js    ← re-export formatUserFacingError
apps/web/resources/js/components/ui/AppPageAlert.vue  ← kontainer alert halaman (global, app.js)
```

Alur HTTP: handler `throw errValidate('…')` → `errorFromException` (`apps/api/src/framework/apiResponse.ts`) → body `{ message: '…' }` (tanpa prefix `ERR_*`) → Vue `formatUserFacingError(e)`.

## Backend (Node / `apps/mod/_shared`)

### Lempar error

```typescript
import { errValidate, errRbac } from '../_shared/fwUserFacingErrors.js';

if (!row) {
  throw errValidate('Data tidak ditemukan.');
}
if (!canAccess) {
  throw errRbac('Anda tidak berhak membuka data ini.');
}
```

- **`errValidate(msg)`** → `ERR_VALIDATE_422` (HTTP 422).
- **`errRbac(msg)`** → `ERR_RBAC_403` (HTTP 403).
- Pesan **hanya** teks pengguna; jangan gabung petunjuk developer setelah ` — `.

### Menambah pesan baru

1. Tambah konstanta di **`FW_MSG`** (lintas modul) atau **`{DOMAIN}_MSG`** di folder modul / file domain.
2. Pakai di service; jangan `throw new Error('ERR_VALIDATE_422: customer_id wajib')` untuk error yang bisa tampil di UI.
3. Field teknis internal (dev-only) boleh tetap singkat di handler admin/dev — tetap hindari nama tabel jika bisa tampil ke user bisnis.

### Contoh redaksi

| Jangan (developer) | Pakai (pengguna) |
|--------------------|------------------|
| `customer_id wajib — cek tabel ex_customers` | `Data pelanggan belum dipilih.` |
| `record_id wajib` | `Data belum dipilih.` |
| `gunakan getXxxContext` | *(hapus — arahkan ke menu, bukan fungsi)* |

Acuan implementasi: `apps/mod/_shared/fwUserFacingErrors.ts`.

## Frontend (Vue modul)

### Normalisasi pesan

```javascript
const { formatUserFacingError } = useUtils();

catch (e) {
  pageError.value = formatUserFacingError(e);
}
```

Selalu pakai **`formatUserFacingError`** sebelum menampilkan `e.message` dari API (termasuk toast aksi).

### Halaman vs toast

| Situasi | Komponen |
|---------|----------|
| Gagal **muat halaman** / list awal / konteks modul | **`AppPageAlert`** + state `pageError` / `error` / `loadError` |
| Gagal **aksi** (simpan, hapus, aksi form) | **`useToast().error(formatUserFacingError(e))`** |
| Validasi form sebelum submit | inline field / `Message variant="simple"` di form |

**Jangan** toast + alert ganda untuk error muat halaman yang sama.

### Template halaman

```vue
<AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
```

Opsional: `severity="warn"`, `title="…"`. Letakkan di atas konten utama modul (lihat `dev-ref-customer.vue`).

Acuan: `apps/mod/dev-ref-customer/dev-ref-customer.vue`; legacy: `dev-sample-customer`, `dashboard`.

### State

```javascript
const pageError = ref('');

async function loadList() {
  pageError.value = '';
  try { /* … */ }
  catch (e) { pageError.value = formatUserFacingError(e); }
}
```

## Checklist modul baru / refactor

1. Backend: pesan UI dari `fwUserFacingErrors` (+ domain `_MSG` bila perlu).
2. Vue: `formatUserFacingError` di setiap `catch` yang menampilkan pesan API.
3. Error muat data halaman: **`AppPageAlert`**, bukan `<Message>` mentah atau toast saja.
4. Uji Network: field `message` respons = kalimat pengguna, tanpa `ERR_*` dan tanpa nama tabel internal.
5. **Info/petunjuk:** `Message` info dan copy bantuan tanpa nama tabel/kolom — jelaskan manfaat dan dampak bisnis.

## Domain pesan

- **`FW_MSG`** — pesan umum lintas modul (tambah konstanta saat ada teks bersama).
- Modul domain: tambah **`{DOMAIN}_MSG`** di folder modul atau `_shared` hanya jika dipakai ≥2 modul — ikuti pola `errValidate` / `errRbac`.
