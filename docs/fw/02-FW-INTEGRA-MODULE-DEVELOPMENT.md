# FW-Integra Pengembangan Modul

Dokumen ini adalah dokumen ketiga dan terakhir dalam paket dokumentasi framework untuk project ini.

Urutan paket dokumentasi:

1. `docs/00-FW-INTEGRA-GUIDE.md`
2. `docs/01-FW-INTEGRA-DB-RBAC.md`
3. `docs/02-FW-INTEGRA-MODULE-DEVELOPMENT.md`

Dengan tiga dokumen ini, tim seharusnya sudah cukup memahami:

- framework apa yang dipakai
- bagaimana database dan RBAC bekerja
- bagaimana membuat modul baru dari nol

Dokumen ini fokus ke **cara kerja pengembangan modul** di FW-Integra.

---

## 1. Tujuan Dokumen

Saat seseorang ingin membuat fitur baru di FW-Integra, ia harus memahami bahwa satu fitur bukan hanya “buat halaman”.

Satu modul FW yang benar biasanya mencakup:

1. handler backend
2. halaman frontend
3. action RBAC
4. registrasi modul di database
5. tabel domain bila diperlukan
6. dokumentasi modul
7. verifikasi build dan isolasi modul

Dokumen ini menjelaskan urutan kerja itu secara praktis.

---

## 2. Definisi Modul di FW-Integra

Modul adalah unit fitur yang memiliki:

- identitas sendiri
- file backend sendiri
- file frontend sendiri
- daftar action sendiri
- entry menu sendiri
- RBAC sendiri

Contoh modul:

- `eproc-vendor`
- `eproc-usulan`
- `eproc-paket`

Aturan naming paling penting:

```text
module_id = nama folder = nama file utama backend = nama file utama frontend
```

Contoh:

```text
module_id: eproc-vendor
folder: apps/mod/eproc-vendor/
backend: apps/mod/eproc-vendor/eproc-vendor.ts
frontend: apps/mod/eproc-vendor/eproc-vendor.vue
```

Kalau `module_id` di database tidak sama dengan folder/file, modul bisa gagal dimuat oleh framework.

---

## 3. Struktur Minimal Modul

Struktur minimal modul biasanya seperti ini:

```text
apps/mod/{module_id}/
  {module_id}.ts
  {module_id}.vue
  components/
  helpers.ts
```

### 3.1 File wajib

#### `{module_id}.ts`

Handler backend utama modul.

Biasanya menangani:

- dispatch `option/action`
- authorize per action
- query database
- validasi request
- pembentukan response

#### `{module_id}.vue`

Halaman/orchestrator utama modul.

Biasanya menangani:

- composable `useApi()`
- composable `useRbac()`
- state halaman
- error halaman
- perpindahan view list/detail/form

### 3.2 File opsional yang lazim

- `components/*.vue`
- `helpers.ts`
- `{module_id}.css`
- `template/`
- `{module_id}Edit.vue`
- `{module_id}-filter.vue`

### 3.3 Yang tidak boleh ditaruh di folder modul

- file `.sql`
- dokumentasi markdown domain
- impor domain dari folder modul lain

SQL harus tetap di `docs/database/script/`. Dokumentasi modul harus di `docs/modules/{module_id}/`.

---

## 4. Alur Kerja Saat Membuat Modul Baru

Urutan kerja yang disarankan:

1. tentukan `module_id`
2. tentukan tanggung jawab modul
3. buat `SPEC.md` dan `CHANGELOG.md`
4. tentukan tabel domain yang dibutuhkan
5. buat skrip SQL registrasi modul dan action
6. buat handler `.ts`
7. buat halaman `.vue`
8. uji build, RBAC, dan perilaku modul
9. update changelog

Kalau langkah-langkah ini dibalik, biasanya hasilnya membingungkan dan tidak konsisten.

---

## 5. Rule Penting: Dokumentasi Modul Wajib

Project ini sekarang mewajibkan dokumentasi modul.

Setiap membuat module, selalu buatkan changelog dan spesifikasi. penjelasan module, akses ke db apa, akses method dari luar apa saja, dll

### 5.1 Lokasi wajib

Untuk setiap modul:

- `docs/modules/{module_id}/SPEC.md`
- `docs/modules/{module_id}/CHANGELOG.md`

### 5.2 Isi minimal `SPEC.md`

`SPEC.md` minimal harus menjelaskan:

- tujuan modul
- aktor
- requirement yang dicakup
- tabel DB yang dibaca
- tabel DB yang ditulis
- method luar yang tersedia
- `option/action`
- `action_id`
- event/notifikasi yang dipakai
- dependensi helper shared
- apa yang bukan tanggung jawab modul

### 5.3 Isi minimal `CHANGELOG.md`

Minimal berisi:

- tanggal
- Added
- Changed
- Fixed
- Removed

### 5.4 Kapan wajib di-update

Dokumentasi modul harus di-update bila:

- modul baru dibuat
- action baru ditambah
- tabel yang disentuh berubah
- perilaku bisnis modul berubah
- ada integrasi baru ke modul lain atau helper `_shared`

---

## 6. Menentukan `module_id`

Pemilihan `module_id` sangat penting karena akan dipakai di banyak tempat.

### 6.1 Aturan

- kebab-case
- deskriptif
- stabil
- sesuai nama fitur

Contoh baik:

- `eproc-vendor`
- `eproc-usulan`
- `eproc-kontrak`

Contoh buruk:

- `vendor1`
- `modulbaru`
- `test-final`

### 6.2 Efek `module_id`

`module_id` dipakai untuk:

- nama folder
- nama file utama
- route dispatcher
- `fw_modules.module_id`
- `fw_actions.module_id`
- permission dan menu

---

## 7. SQL Registrasi Modul

Framework ini mengharuskan registrasi modul lewat SQL manual.

### 7.1 Lokasi file

Skrip harus ditaruh di:

`docs/database/script/`

Contoh pola nama:

- `028_insert_eproc-vendor_module.sql`
- `029_insert_eproc-vendor_actions.sql`
- `030_create_vendor_tables.sql`

Atau boleh digabung selama tetap jelas dan konsisten.

### 7.2 Isi SQL registrasi

Minimal harus ada:

1. insert/update `fw_modules`
2. insert/update `fw_actions`
3. insert `fw_group_has_modules`
4. insert `fw_group_has_actions`

### 7.3 Group wajib

Setiap modul baru wajib diberikan ke group:

- `developer`

Lalu ditambah ke group bisnis yang relevan.

### 7.4 Action minimum

Minimal sediakan action:

```text
data_list
```

Biasanya ini menjadi action dasar saat modul dibuka.

### 7.5 Praktik SQL

Skrip SQL sebaiknya:

- PostgreSQL
- idempoten
- menyebut `DB_PG_SCHEMA`
- pakai `ON CONFLICT DO NOTHING` atau `DO UPDATE`

---

## 8. Handler Backend Modul

File backend utama modul adalah:

`apps/mod/{module_id}/{module_id}.ts`

### 8.1 Tanggung jawab handler

Handler bertugas untuk:

- menerima `option`
- menerima `action`
- memetakan ke function internal
- memanggil `ctx.authorize(...)`
- menjalankan query Knex
- me-return payload sesuai kontrak framework

### 8.2 Bentuk umum handler

Secara konsep:

```ts
const moduleDef = {
  async handle(knex, ctx, option, action, params) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);

    switch (`${option}.${action}`) {
      case 'data.list':
        return [];
      default:
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
  },
};

export default moduleDef;
```

### 8.3 Kewajiban authorize

Setiap action harus melewati:

```ts
await ctx.authorize(ctx.moduleId, actionId);
```

Jangan mengandalkan UI saja untuk menyembunyikan tombol.

### 8.4 Query database

Akses data dilakukan dengan:

- Knex
- SQL terikat

Bukan dengan:

- impor query dari modul tetangga
- memanggil handler modul lain langsung

### 8.5 Return payload

Return harus mengikuti kontrak FW:

- array langsung untuk list sederhana
- `listResponse(...)` untuk paginasi
- object tunggal untuk detail
- object dengan `message` bila perlu respons mutasi

Jangan membuat `result` berlapis.

---

## 9. Frontend Vue Modul

File frontend utama:

`apps/mod/{module_id}/{module_id}.vue`

### 9.1 Tanggung jawab file utama

Biasanya file ini adalah orchestrator:

- memanggil API modul
- memegang state utama
- mengatur view list/detail/form
- menampilkan error halaman

### 9.2 Pola composable

Modul biasanya memakai:

- `useApi()`
- `useRbac(moduleId)`
- `useToast()`
- `useUtils()`

### 9.3 Aturan paling penting

Vue modul hanya boleh memanggil:

```js
module(MODULE_ID, option, action, data)
```

Untuk modulnya sendiri.

Jangan lakukan:

```js
module('modul-lain', ...)
```

Jika modul butuh data dari bounded context lain, buat action proxy di handler backend modul itu sendiri.

### 9.4 Pola state

Halaman modul biasanya memiliki state seperti:

- current view
- selected id
- loading
- page error
- filter
- list data
- detail data

### 9.5 Error handling

Error halaman sebaiknya memakai:

- `AppPageAlert`
- `formatUserFacingError`

Untuk aksi kecil:

- `useToast`

---

## 10. Pola UI yang Harus Diikuti

Framework ini punya dua SSOT UI utama.

### 10.1 Modul biasa

Acuan:

`apps/mod/dev-ref-customer/`

Gunakan untuk:

- CRUD
- list/detail/form
- referensi master
- transaksi biasa

Karakteristik:

- shell header/body/footer
- DataTable native
- search/filter
- paginator
- dialog dengan `AppModalDialog`

### 10.2 Dashboard

Acuan:

`apps/mod/dev-ref-dashboard-customer/`

Gunakan untuk:

- KPI
- chart
- ringkasan
- widget

Karakteristik:

- tanpa shell header/body/footer model CRUD
- full scroll content
- page header di area konten

### 10.3 Yang harus dihindari

Untuk modul baru, jangan menjadikan ini sebagai SSOT:

- `fw-berita`
- `dev-sample-customer`
- `dev-sample-cutord`
- `AppTable` sebagai default

---

## 11. Komunikasi Antar Modul

FW-Integra melarang coupling liar antar modul.

### 11.1 Yang boleh

- modul memakai helper dari `apps/mod/_shared/`
- modul memakai composable global dari `apps/web`
- handler modul melakukan query ke tabel lain selama tetap dari modulnya sendiri

### 11.2 Yang tidak boleh

- impor file domain dari `apps/mod/modul-lain`
- Vue modul A memanggil API modul B
- `_shared` mengimpor modul fitur

### 11.3 Pola yang benar

Jika `eproc-paket` butuh picklist vendor:

1. buat action read-only di `eproc-paket.ts`
2. action itu query atau memanggil helper yang diperlukan
3. Vue `eproc-paket` tetap memanggil `module('eproc-paket', ...)`

Ini menjaga boundary tetap konsisten.

---

## 12. Kapan Membuat Helper di `_shared`

Tidak semua logic perlu masuk `_shared`.

Masukkan ke `_shared` jika:

- dipakai dua modul atau lebih
- bersifat framework-ish
- bukan milik satu domain saja

Contoh cocok:

- helper notifikasi
- helper feature flag
- helper audit
- helper workflow generic

Jangan taruh di `_shared` jika logic itu sebenarnya hanya milik satu modul.

---

## 13. Database Domain untuk Modul

Kalau modul butuh data bisnis, buat tabel domain sendiri.

Untuk eProcurement, tabel domain disarankan memakai prefiks:

```text
```

Contoh:

- `vendor`
- `vendor_dokumen`
- `usulan`
- `paket`

### 13.1 Relasi ke framework

Data domain biasanya berelasi ke framework pada titik seperti:

- `created_by` -> `fw_users.user_id`
- `updated_by` -> `fw_users.user_id`
- `approved_by` -> `fw_users.user_id`

### 13.2 Yang harus disebut di spec modul

Untuk setiap modul, `SPEC.md` harus jelas menyebut:

- tabel read
- tabel write
- foreign key penting
- kolom audit

---

## 14. Event, Notifikasi, dan Audit

Saat membuat modul, pertimbangkan tiga hal ini sejak awal.

### 14.1 Event domain

Tentukan apakah perubahan status di modul perlu menjadi event, misalnya:

- vendor diverifikasi
- usulan disetujui
- paket dipublish
- kontrak aktif

### 14.2 Notifikasi

Jika modul butuh notifikasi:

- tentukan trigger
- tentukan penerima
- tentukan apakah cukup in-app dulu

Framework sudah punya `fw-notifikasi`, jadi modul domain sebaiknya reuse itu lebih dulu.

### 14.3 Audit trail

Untuk modul transaksional, biasakan pikirkan:

- siapa melakukan aksi
- kapan
- nilai apa yang berubah
- status lama dan baru

Ini sangat penting untuk domain enterprise seperti eProcurement.

---

## 15. Testing dan Verifikasi

Modul baru belum dianggap selesai jika belum diverifikasi.

### 15.1 Verifikasi minimum

Setelah membuat atau mengubah modul, lakukan:

```bash
npm run server:build
npm run verify:module-isolation
```

Bila relevan, juga:

```bash
npm run test
npm run typecheck
```

### 15.2 Hal yang harus dicek

- modul berhasil diload
- action bisa dipanggil
- 403 muncul saat user tidak punya izin
- menu muncul untuk group yang benar
- response format sesuai kontrak
- UI tidak memanggil modul lain

---

## 16. Checklist Implementasi Modul Baru

Berikut checklist praktis yang bisa dipakai tim:

### 16.1 Sebelum coding

- `module_id` sudah final
- batas tanggung jawab modul jelas
- `SPEC.md` dibuat
- `CHANGELOG.md` dibuat
- tabel domain dirancang
- action dirancang

### 16.2 Saat backend dibuat

- file `.ts` dibuat
- `ctx.authorize(...)` ada
- query Knex jelas
- return payload tidak berlapis
- error memakai kode FW yang sesuai

### 16.3 Saat frontend dibuat

- file `.vue` dibuat
- `MODULE_ID` konsisten
- hanya memanggil modul sendiri
- UI mengikuti SSOT yang benar
- error/loading/empty state ada

### 16.4 Saat SQL dibuat

- `fw_modules` terdaftar
- `fw_actions` terdaftar
- group `developer` diberi akses
- group bisnis diberi akses
- skrip idempoten

### 16.5 Sebelum dianggap selesai

- build lolos
- isolation check lolos
- changelog di-update
- spec di-update
- flow utama diuji

---

## 17. Contoh Penurunan Fitur ke Modul

Misalnya ada requirement:

> Vendor dapat mendaftar, melengkapi profil, dan diverifikasi oleh Tim Pengadaan.

Maka modul yang mungkin dibuat:

### `eproc-vendor`

#### Tabel domain

- `vendor`
- `vendor_profil`
- `vendor_dokumen`
- `vendor_status_history`

#### Action

- `data_list`
- `vendor_list`
- `vendor_get`
- `vendor_insert`
- `vendor_update`
- `vendor_submit`
- `vendor_verify`

#### Group

- `vendor`
- `tim-pengadaan`
- `developer`

#### Dokumen wajib

- `docs/modules/eproc-vendor/SPEC.md`
- `docs/modules/eproc-vendor/CHANGELOG.md`

Dengan pola ini, requirement bisnis langsung punya bentuk implementasi yang konkret.

---

## 18. Kapan Satu Fitur Harus Menjadi Modul Terpisah

Pisahkan menjadi modul terpisah jika:

- punya menu sendiri
- punya action sendiri
- punya tabel domain utama sendiri
- punya aktor berbeda
- punya alur atau lifecycle sendiri

Tidak perlu jadi modul terpisah jika hanya:

- dialog kecil
- helper kecil
- subfitur sederhana yang masih satu bounded context kuat

---

## 19. Tiga Kesalahan Paling Umum

### 19.1 Salah `module_id`

Akibat:

- modul tidak muncul
- loader gagal
- route tidak nyambung

### 19.2 Lupa registrasi SQL

Akibat:

- file modul ada tapi menu tidak muncul
- request selalu 403
- action tidak dikenali

### 19.3 Modul saling panggil secara liar

Akibat:

- boundary domain rusak
- maintenance sulit
- refactor makin mahal

---

## 20. Kesimpulan

Membuat modul di FW-Integra berarti membangun satu paket lengkap:

- SQL
- backend
- frontend
- RBAC
- dokumentasi
- verifikasi

Kalau tiga dokumen framework ini dipahami bersama, tim sudah punya fondasi yang cukup untuk:

- menulis requirement yang realistis
- memecah domain menjadi modul
- membangun fitur baru dengan pola FW-Integra yang benar

Untuk project ini, tiga dokumen berikut sudah cukup sebagai paket dasar framework:

1. `docs/00-FW-INTEGRA-GUIDE.md`
2. `docs/01-FW-INTEGRA-DB-RBAC.md`
3. `docs/02-FW-INTEGRA-MODULE-DEVELOPMENT.md`
