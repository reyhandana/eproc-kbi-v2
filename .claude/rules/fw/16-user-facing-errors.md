<!-- Pesan dan teks UI ramah pengguna — error (fwUserFacingErrors, AppPageAlert) serta info/petunjuk di layar (bukan redaksi teknis developer). -->


# Pesan dan teks UI untuk pengguna (bukan developer)

Skill detail: **`.claude/skills/fw-user-facing-errors/SKILL.md`**.

## SSOT

| Lapisan | File |
|---------|------|
| Backend error | `apps/mod/_shared/fwUserFacingErrors.ts` — `FW_MSG`, `errValidate()`, `errRbac()`; pesan domain boleh `{DOMAIN}_MSG` di modul/file terkait |
| Frontend util | `apps/web/resources/js/utils/userErrors.js` — `formatUserFacingError()` |
| Frontend UI error | `apps/web/resources/js/components/ui/AppPageAlert.vue` (global di `app.js`) |
| Frontend info/petunjuk | Teks langsung di template Vue — **Bahasa Indonesia**, konteks fitur bisnis |

## Teks info / petunjuk di layar (WAJIB)

Berlaku untuk **`Message severity="info"`**, subtitle `#subtitle` `Card`, tooltip, label bantuan form, teks kosong tabel, dan copy serupa yang **dibaca pengguna akhir**.

| Audiens | Isi |
|---------|-----|
| **Pengguna** | Apa fiturnya, dampak ke pekerjaan sehari-hari, apa yang bisa dilakukan. |
| **Developer** | Nama tabel/kolom, path API, arsitektur snapshot, hint refactor — **hanya** komentar kode atau docs teknis. |

**Dilarang** di UI pengguna: nama tabel/kolom DB, `POST /api/m/…`, istilah internal framework.

**Pakai** istilah bisnis sesuai fitur layar (mis. *data pelanggan*, *berita*, *pengaturan tampilan*).

### Contoh redaksi info

| Jangan (teknis) | Pakai (pengguna) |
|-----------------|------------------|
| `Nilai disalin ke kolom ex_customers.status saat simpan.` | `Status yang Anda pilih muncul di daftar pelanggan. Mengubah opsi tidak mengubah data yang sudah tersimpan.` |
| `FK ke ref_lov; snapshot denormalisasi` | *(jangan tampilkan — cukup jelaskan dampak ke data pengguna)* |

Acuan: `apps/mod/dev-ref-customer/`, `apps/mod/fw-berita/fw-berita.vue`.

## Backend — WAJIB untuk error yang tampil di UI

- Lempar lewat **`errValidate(pesan)`** / **`errRbac(pesan)`** — jangan `throw new Error('ERR_VALIDATE_422: …')` dengan teks teknis.
- **`pesan`** = redaksi untuk **pengguna akhir** (Bahasa Indonesia, solusi/arah menu jika perlu).
- **Dilarang** di teks `message` API: nama tabel/fungsi internal, nama kolom DB, hint refactor untuk developer.
- Tambah konstanta baru di `FW_MSG` (umum) atau `{DOMAIN}_MSG` di modul/domain — jangan duplikasi string di banyak service.

## Frontend — WAJIB

- Sebelum tampilkan error API: **`formatUserFacingError(e)`** dari **`useUtils()`** (jangan `e.message` mentah).
- **Error muat halaman** (list awal, detail awal, konteks modul): **`AppPageAlert`** + state `pageError` / `error` / `loadError` — **bukan** toast saja; **jangan** toast ganda untuk error yang sama.
- **Error aksi** (simpan, hapus, aksi form): **`toast.error(formatUserFacingError(e))`**.
- **Jangan** `<Message v-if="error">` langsung untuk error halaman modul baru — pakai **`AppPageAlert`**.

## Contoh pola Vue

```javascript
const pageError = ref('');
const { formatUserFacingError } = useUtils();

async function loadList() {
  pageError.value = '';
  try { /* module(…) */ }
  catch (e) { pageError.value = formatUserFacingError(e); }
}
```

```vue
<AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
```

Acuan: `apps/mod/dev-ref-customer/dev-ref-customer.vue`, `apps/mod/dashboard/dashboard.vue`.

## Checklist

1. Pesan backend sudah di `fwUserFacingErrors` (atau domain `_MSG`).
2. Vue: `formatUserFacingError` di `catch` yang menampilkan pesan.
3. Muat halaman gagal → `AppPageAlert`, bukan toast duplikat.
4. Respons Network: `message` tanpa prefix `ERR_*` dan tanpa istilah internal DB/kode.
5. **Info/petunjuk UI:** tanpa nama tabel/kolom; jelaskan manfaat dan dampak ke pengguna (rule **Teks info** di atas).
