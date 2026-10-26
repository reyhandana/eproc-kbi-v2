# FW-Integra 2026

Panduan ini dibuat agar penulis BRD, PRD, FSD, dan Technical Spec memahami **framework** yang dipakai oleh proyek ini sebelum menulis kebutuhan bisnis di tempat lain.

Dokumen ini menjelaskan:

- framework apa yang dipakai
- pola arsitektur yang wajib diikuti
- apa yang sudah disediakan framework
- apa yang tetap harus didefinisikan oleh domain bisnis
- batasan penting supaya dokumen requirement tidak bertentangan dengan implementasi FW-Integra

---

## 1. Ringkasan Singkat

Project ini memakai **FW-Integra 2026** dengan stack:

- **Web**: Vue 3 + Vite + PrimeVue + Pinia + Tailwind
- **API**: Node.js + Fastify + TypeScript + Knex
- **Database**: PostgreSQL
- **Auth**: JWT
- **Authorization**: RBAC berbasis tabel `fw_*`

Secara implementasi, FW-Integra di repo ini adalah **modular monolith**, bukan microservice terpisah per domain.

Artinya:

- aplikasi berjalan sebagai satu shell web + satu API utama
- fitur dipisah per **modul**
- tiap modul punya UI dan handler backend sendiri
- semua request bisnis masuk lewat **satu dispatcher API**

Framework ini cocok untuk produk enterprise internal yang punya banyak modul bisnis, perlu RBAC granular, dan butuh struktur pengembangan yang konsisten.

---

## 2. Cara Berpikir tentang FW-Integra

Saat menulis BRD atau spec domain, anggap FW-Integra sebagai:

1. **shell aplikasi** yang sudah jadi
2. **mesin modul** untuk menambah fitur domain
3. **mesin RBAC** berbasis database
4. **kontrak request/response** yang seragam
5. **baseline database framework** untuk user, group, session, module, action, notifikasi, dan utilitas inti

Yang penting: framework **bukan** domain eProcurement itu sendiri.

Framework menyediakan rel:

- autentikasi
- otorisasi
- struktur modul
- pola UI
- format API
- bootstrap project

Sedangkan domain bisnis tetap harus didefinisikan oleh produk:

- tabel bisnis
- alur bisnis
- status entitas
- approval domain
- dashboard domain
- laporan domain

---

## 3. Arsitektur Inti

### 3.1 Pola runtime

Alur umum aplikasi:

```text
Browser (Vue)
  -> login / boot
  -> POST /api/m/{module_id}/{option}/{action}
  -> Fastify dispatcher
  -> cek JWT
  -> cek RBAC
  -> load handler modul
  -> query PostgreSQL
  -> response format FW
```

### 3.2 Modular monolith

Walau domain business bisa dipetakan sebagai `svc-vendor`, `svc-procurement`, `svc-contract`, dan seterusnya, implementasi default repo ini **tidak** membuat proses server terpisah.

Sebaliknya:

- semua domain hidup dalam satu repo
- backend domain ditaruh di `apps/mod/{module_id}/{module_id}.ts`
- frontend domain ditaruh di `apps/mod/{module_id}/{module_id}.vue`
- helper bersama ditaruh di `apps/mod/_shared/`

Jadi saat menulis dokumen, istilah “service” lebih aman dipahami sebagai **bounded context bisnis**, bukan kewajiban membuat proses deploy terpisah.

### 3.3 Satu pintu API

Framework mewajibkan semua request modul lewat:

```text
POST /api/m/{module_id}/{option}/{action}
```

Bukan:

- REST route bebas per modul
- `/api/vendors`, `/api/contracts`, `/api/tender` terpisah tanpa dispatcher
- endpoint custom liar di luar pola FW

Konsekuensi untuk penulis spec:

- saat mendefinisikan API modul, pikirkan dalam bentuk:
  - `module_id`
  - `option`
  - `action`
  - `action_id = {option}_{action}`

Contoh:

- `module_id = vendor`
- `option = vendor`
- `action = list`
- `action_id = vendor_list`

---

## 4. Struktur Repositori

Struktur utama project:

```text
apps/
  web/     -> aplikasi Vue
  api/     -> server Fastify + TypeScript
  mod/     -> modul domain/framework
docs/      -> dokumentasi, snapshot DB, skrip SQL
script/    -> skrip bootstrap, build, helper DB
data/      -> storage lokal dev
artifact/  -> output build
dist/      -> paket deploy
```

### 4.1 Folder penting

#### `apps/web/`

Berisi shell frontend:

- halaman login
- shell tab/menu
- composable global
- util format
- komponen UI global

#### `apps/api/`

Berisi runtime backend:

- autentikasi JWT
- middleware
- dispatcher route
- loader modul
- response helper
- koneksi Knex

#### `apps/mod/`

Pusat semua fitur. Setiap modul idealnya self-contained.

Contoh pola:

```text
apps/mod/vendor/
  vendor.ts
  vendor.vue
  components/
  helpers.ts
```

#### `docs/database/`

Berisi baseline DB framework:

- `fw26-postgres-structure.sql`
- `fw26-postgres-data.sql`
- `script/*.sql`

---

## 5. Konsep Modul

Modul adalah unit utama di FW-Integra.

Satu modul biasanya mewakili:

- satu fitur bisnis
- satu layar utama
- satu bounded context kecil
- satu himpunan action RBAC

### 5.1 Identitas modul

Setiap modul punya identitas penting:

- **`module_id`**: kebab-case, dipakai untuk folder, file utama, path runtime, dan RBAC
- **`module`**: nama PascalCase untuk metadata registrasi
- **`name`**: nama tampil di menu
- **`description`**: deskripsi modul

Aturan penting:

- nama folder harus sama dengan `module_id`
- file utama backend harus `{module_id}.ts`
- file utama frontend harus `{module_id}.vue`
- `fw_modules.module_id` harus sama persis dengan folder modul

Contoh:

```text
module_id: vendor
folder: apps/mod/vendor/
backend: apps/mod/vendor/vendor.ts
frontend: apps/mod/vendor/vendor.vue
```

### 5.2 Isolated-modular

Framework mendorong isolasi kuat antar modul.

Artinya:

- modul A tidak boleh impor file domain dari modul B
- Vue modul A tidak boleh memanggil `module('modul-b', ...)` untuk ambil data bisnis
- kebutuhan lintas domain harus lewat helper `_shared` atau action proxy di handler modul sendiri

Ini penting untuk penulis requirement, karena desain fitur sebaiknya mengikuti boundary modul yang jelas.

### 5.3 Bundel satu modul

Satu modul lengkap biasanya terdiri dari:

1. folder kode modul di `apps/mod/{module_id}/`
2. registrasi modul + action + RBAC di `docs/database/script/*.sql`
3. dokumentasi modul di `docs/modules/{module_id}/`

---

## 6. Konsep RBAC

RBAC FW-Integra adalah salah satu pondasi terpenting framework ini.

### 6.1 Tabel inti

Framework memakai tabel `fw_*`, terutama:

- `fw_users`
- `fw_groups`
- `fw_modules`
- `fw_actions`
- `fw_group_has_users`
- `fw_group_has_modules`
- `fw_group_has_actions`
- `fw_user_has_modules`
- `fw_user_has_actions`

### 6.2 Arti tiap tabel

#### `fw_users`

Master user aplikasi.

Poin penting:

- identitas utama aplikasi adalah **`fw_users.user_id`**
- `user_id` bertipe string
- jangan mendesain auth domain dengan tabel `users` baru yang terpisah

#### `fw_groups`

Group/peran operasional, misalnya:

- `developer`
- `admin-sistem`
- `tim-pengadaan`
- `vendor`

#### `fw_modules`

Daftar modul yang dikenali shell aplikasi.

#### `fw_actions`

Daftar aksi per modul. Format action:

```text
action_id = {option}_{action}
```

Contoh:

- `data_list`
- `vendor_list`
- `vendor_insert`
- `approval_submit`

#### Tabel relasi group/user

Hak akses diberikan lewat:

- group ke modul
- group ke action
- override user ke modul
- override user ke action

### 6.3 Perilaku otorisasi

Saat request masuk:

1. JWT diverifikasi
2. session aktif dibaca
3. group aktif user di-resolve
4. sistem cek apakah user punya `action_id` untuk `module_id`
5. bila tidak punya, request ditolak `ERR_RBAC_403`

Poin penting:

- `isadmin` di user **tidak otomatis bypass** semua otorisasi API
- otorisasi tetap harus konsisten dengan tabel group/action

### 6.4 Implikasi untuk penulis BRD/FSD

Saat mendefinisikan requirement modul, sebaiknya selalu tentukan:

- aktor siapa
- group apa
- action apa yang dibutuhkan
- mana yang read-only
- mana yang mutasi

Contoh penulisan yang baik:

- Vendor dapat melihat profilnya sendiri
- Tim Pengadaan dapat memverifikasi vendor
- Approver dapat menyetujui blacklist vendor

Lalu nanti diterjemahkan ke `fw_actions`.

---

## 7. Authentication dan Session

Framework memakai **JWT HS256**.

### 7.1 Isi penting token

Token memuat klaim penting seperti:

- `sub` = `fw_users.user_id`
- `username`
- `sid` = `fw_sessions.session_id`
- `jti`

### 7.2 Session

JWT dipadukan dengan session framework:

- token menunjuk session aktif
- session dipakai untuk konteks group aktif
- revoke token disimpan di `fw_jwt_revoked_jti`

### 7.3 Konsekuensi desain

Saat menulis requirement:

- approval, audit, dan actor sebaiknya selalu mengacu ke `fw_users.user_id`
- jika ada konsep “vendor user”, “approver”, “legal”, tetap pikirkan integrasinya dengan identitas framework

### 7.4 Mode demo (opsional)

Bila `FW_DEMO_MODE=true`, akun login **`demo`** (tanpa grup/RBAC) dapat **impersonate** user yang terdaftar di modul `fw-demo` (`fw_demo_persona`).

- JWT `sub` tetap user demo (aktor login)
- `fw_sessions.impersonate_user_id` menunjuk persona
- Boot, RBAC, dan `ctx.userId` memakai **persona** (nama UI mendapat sufiks `(Demo)`)
- Endpoint: `POST /api/auth/demo-impersonate`, `POST /api/auth/demo-stop`
- Rinci: rule `.cursor/rules/fw/30_addon_fw-demo-mode.mdc`, SPEC `docs/modules/fw-demo/`

**Jika `FW_DEMO_MODE` mati:** impersonasi tidak berlaku; pointer sesi basi dibersihkan; endpoint impersonate ditolak; boot tidak mengirim daftar persona. Di `NODE_ENV=production`, mode dipaksa mati kecuali `FW_DEMO_ALLOW_IN_PRODUCTION=true`.

---

## 8. Kontrak Request

Framework punya format request standar.

### 8.1 Request plain

```json
{
  "_t": 1720000000000,
  "_r": "uuid-v4",
  "_v": "1.0",
  "data": {}
}
```

### 8.2 Request encrypted

Jika enkripsi aktif:

```json
{
  "_e": 1,
  "_t": 1720000000000,
  "_r": "uuid-v4",
  "payload": "base64-or-ciphertext"
}
```

### 8.3 Anti-replay

Field `_t` wajib ada.

Artinya:

- framework menolak request di luar window waktu tertentu
- ini berlaku walau enkripsi dimatikan

Implikasi untuk requirement:

- integrasi klien non-standar harus mengikuti kontrak ini
- jika ada consumer eksternal, spec harus menyebut kebutuhan `_t`, `_r`, dan format payload

---

## 9. Kontrak Response

Semua modul diharapkan mengembalikan format respons FW yang seragam.

### 9.1 Sukses

```json
{
  "success": true,
  "message": "ok",
  "result": [],
  "_req_id": "uuid",
  "_ts": 1720000000000
}
```

Untuk list paginasi:

```json
{
  "success": true,
  "message": "ok",
  "result": [],
  "total": 100,
  "page": 1,
  "limit": 10,
  "pages": 10,
  "_req_id": "uuid",
  "_ts": 1720000000000
}
```

### 9.2 Error

```json
{
  "success": false,
  "message": "Pesan error",
  "error": {
    "code": "ERR_VALIDATE_422",
    "detail": "detail"
  },
  "result": null,
  "_req_id": "uuid",
  "_ts": 1720000000000
}
```

### 9.3 Larangan penting

Jangan mendesain handler yang membungkus hasil menjadi:

```json
{
  "result": {
    "result": []
  }
}
```

Framework repo ini justru menghindari `result` berlapis.

---

## 10. Database Framework vs Database Domain

Ini bagian yang sangat penting untuk penulis dokumen.

### 10.1 Yang sudah dimiliki framework

Framework sudah punya baseline tabel untuk:

- user
- group
- modul
- action
- session
- notifikasi
- log aktivitas
- beberapa modul dan sample data bawaan

Semua itu disimpan di snapshot:

- `docs/database/fw26-postgres-structure.sql`
- `docs/database/fw26-postgres-data.sql`

### 10.2 Yang harus dibuat oleh produk

Produk/domain tetap harus menentukan:

- tabel bisnis
- relasi antar entitas bisnis
- status entitas bisnis
- approval bisnis
- laporan bisnis
- dashboard bisnis

Untuk project eProcurement ini, tabel domain disarankan memakai prefiks:

```text
```

Contoh:

- `vendor`
- `paket`
- `kontrak`

### 10.3 Aturan SQL

Framework repo ini memakai pendekatan:

- baseline dari snapshot SQL
- perubahan skema/domain dicatat sebagai file `.sql`
- skrip disimpan di `docs/database/script/`
- bukan migrasi otomatis framework generik

Implikasi:

- saat menulis technical spec, sebut juga kebutuhan skrip SQL
- registrasi modul + action + RBAC juga bagian dari artefak SQL

### 10.4 Inisialisasi project baru (wajib)

Urutan bootstrap database untuk environment / fork baru:

1. **Restore baseline** — `fw26-postgres-structure.sql` lalu `fw26-postgres-data.sql` (atau lewat `script/init-pg-boilerplate.sh` / `.ps1`).
2. **Jalankan skrip bawaan FW** — semua file nomor **`001`–`027`** di `docs/database/script/` (idempoten; patch kolom, action, modul acuan, fw-chat, dll. yang belum/tertinggal di snapshot).
3. **Baru kemudian** skrip domain produk (**`028+`**, mis. grup eProcurement, DDL bisnis, registrasi modul domain).

Tanpa langkah 2, login/boot sering gagal atau hak modul FW tidak lengkap — contoh: kolom `fw_groups.meta` / `color`, `fw_modules.slug`, action `fw-chat` / `log-user-activity`, modul acuan UI.

Cara menjalankan skrip bawaan (setelah `apps/api/.env` berisi `DB_*` / `DB_PG_SCHEMA`):

```bash
# Disarankan: init boilerplate sudah menerapkan 001–027 otomatis
./script/init-pg-boilerplate.sh …

# Atau manual per file / batch:
./script/run-pg-sql.sh docs/database/script/001_insert_dev-ref-customer_module.sql
# … ulangi untuk 002–027 (urut nomor)
```

Catatan operasional:

| Item | Keterangan |
|------|------------|
| Helper | `script/run-pg-sql.sh` — set `app.schema` dari `DB_PG_SCHEMA` |
| PostGIS (`008` / `009`) | Butuh `CREATE EXTENSION postgis` (biasanya superuser). Tanpa PostGIS, modul sebaran customer geom bisa dilewati |
| `007` / `016` | Target modul `dev-user-group-management`; lewati jika modul itu tidak ada di DB (FK ke `fw_modules`) |
| Domain `028+` | **Bukan** bagian skrip bawaan FW — jalankan sesuai rencana produk setelah langkah 2 |

Detail RBAC + checklist: `docs/fw/01-FW-INTEGRA-DB-RBAC.md` §2.1. Inventaris file: `docs/database/script/README.md`.

---

## 11. UI Framework

Frontend memakai Vue 3 dan PrimeVue.

### 11.1 Pola UI modul

Framework sudah punya acuan:

- `apps/mod/dev-ref-customer/` untuk modul CRUD/list biasa
- `apps/mod/dev-ref-dashboard-customer/` untuk modul dashboard

Saat mendesain layar di FSD:

- modul CRUD sebaiknya mengikuti pola list/detail/form
- dashboard sebaiknya mengikuti pola KPI/chart/widget

### 11.2 Yang sudah disediakan shell

Framework sudah menyediakan:

- login page
- app shell
- tab/modul navigation
- komponen UI global
- formatter
- error display user-friendly
- toast / swal helper

Jadi BRD/FSD tidak perlu menulis ulang kebutuhan shell generik kecuali memang ada kebutuhan khusus domain.

---

## 12. Logging, Audit, dan Notifikasi

### 12.1 Logging

Framework punya:

- `fw_log_activity` untuk aktivitas modul tertentu
- logging server berbasis Pino
- `GET /health` untuk health check

### 12.2 Audit trail

Framework membantu pola audit, tetapi audit domain tetap harus dirancang oleh modul bisnis.

Contoh yang tetap harus didefinisikan produk:

- siapa mengubah status vendor
- siapa menyetujui kontrak
- kapan usulan direvisi
- snapshot apa yang disimpan saat approval

### 12.3 Notifikasi

Framework sudah punya modul notifikasi (`fw-notifikasi`), sehingga domain bisnis bisa:

- memanfaatkan notifikasi in-app
- menambahkan event domain yang memicu notifikasi

Namun aturan event bisnis tetap harus ditulis oleh domain.

---

## 13. Apa yang Sebaiknya Ditulis di BRD/FSD, dan Apa yang Tidak

### 13.1 Sebaiknya ditulis

BRD/FSD sebaiknya fokus pada:

- aktor bisnis
- alur bisnis
- status entitas
- aturan approval
- dokumen yang dibutuhkan
- rule validasi bisnis
- laporan/dashboard yang dibutuhkan
- event/notifikasi bisnis
- boundary antar modul domain

### 13.2 Tidak perlu terlalu detail di BRD

BRD tidak perlu masuk terlalu dalam ke:

- detail implementasi Vue
- nama file
- struktur folder
- syntax SQL
- detail payload enkripsi

Hal-hal itu lebih cocok di Technical Spec.

### 13.3 Hal yang harus konsisten dengan framework

Dokumen requirement jangan bertentangan dengan fakta berikut:

1. identitas user aplikasi = `fw_users.user_id`
2. authorization = group/action RBAC framework
3. modul adalah unit implementasi utama
4. API bisnis lewat dispatcher `POST /api/m/...`
5. tabel domain bisnis terpisah dari tabel `fw_*`
6. modul baru perlu registrasi SQL dan RBAC

---

## 14. Checklist untuk Penulis Dokumen Domain

Sebelum finalisasi BRD/FSD/Technical Spec, pastikan dokumen menjawab hal-hal berikut:

### 14.1 Konteks modul

- fitur ini akan menjadi modul apa
- siapa aktornya
- action apa saja yang dibutuhkan
- apakah butuh dashboard atau CRUD biasa

### 14.2 Konteks data

- tabel domain apa yang dibutuhkan
- apakah butuh referensi ke `fw_users.user_id`
- apakah ada approval/history/audit trail
- apakah ada dokumen/file attachment

### 14.3 Konteks proses

- status entity
- trigger perpindahan status
- siapa yang boleh menjalankan action tertentu
- notifikasi apa yang dikirim

### 14.4 Konteks implementasi FW

- `module_id` apa
- daftar `option/action`
- daftar `action_id`
- group RBAC mana yang diberi akses
- apakah perlu skrip SQL registrasi modul

---

## 15. Checklist untuk Modul Baru

Jika nanti satu domain diturunkan menjadi modul baru, artefak minimumnya adalah:

1. `apps/mod/{module_id}/{module_id}.ts`
2. `apps/mod/{module_id}/{module_id}.vue`
3. `docs/database/script/{NNN}_insert_{module_id}_module.sql`
4. `docs/modules/{module_id}/SPEC.md`
5. `docs/modules/{module_id}/CHANGELOG.md`

Dan biasanya juga:

6. tabel domain `*`
7. action RBAC di `fw_actions`
8. assignment ke group `developer` dan group bisnis terkait

---

## 16. Kelebihan FW-Integra untuk Produk Enterprise

Kelebihan utama framework ini:

- struktur modul konsisten
- RBAC sangat eksplisit
- cocok untuk aplikasi backoffice multi-modul
- mudah menambah fitur tanpa mengubah shell utama
- request/response seragam
- cocok untuk produk yang butuh audit dan kontrol akses

Framework ini sangat pas untuk domain seperti:

- eProcurement
- ERP internal
- workflow approval
- administrasi perusahaan
- sistem referensi dan pelaporan

---

## 17. Batasan dan Trade-off

Hal yang perlu dipahami sejak awal:

### 17.1 Bukan framework REST generik bebas

FW-Integra mengutamakan dispatcher modul, jadi kurang cocok bila tim ingin:

- route REST sangat bebas
- banyak service deploy terpisah sejak awal
- frontend dan backend benar-benar lepas tanpa kontrak FW

### 17.2 Disiplin boundary penting

Kalau boundary modul tidak dijaga:

- modul jadi saling tergantung
- RBAC membingungkan
- domain sulit dirawat

### 17.3 Dokumen domain harus rapi

Karena framework menyediakan kerangka, kualitas implementasi domain sangat tergantung pada kualitas:

- penamaan modul
- desain tabel domain
- definisi action
- rule approval
- dokumen modul

---

## 18. Rekomendasi Penulisan Spec untuk Project eProcurement

Untuk eProcurement di atas FW-Integra, rekomendasi penulisan dokumen adalah:

1. tulis domain sebagai **modul bisnis**, bukan asumsi service runtime terpisah
2. definisikan aktor bisnis lalu turunkan ke group RBAC
3. definisikan action per modul sejak FSD
4. tentukan tabel domain `*` yang terpisah dari `fw_*`
5. tentukan entitas mana yang butuh audit trail append-only
6. tentukan modul mana yang hanya UI baca, mana yang mutasi
7. tentukan event/notifikasi domain, sambil menganggap notifikasi in-app bisa reuse framework

Saran pemetaan awal eProcurement:

- `vendor`
- `usulan`
- `paket`
- `tender`
- `kontrak`
- `dashboard`
- `laporan`

---

## 19. Referensi Penting di Repo Ini

Jika penulis dokumen atau developer ingin memahami FW lebih lanjut, baca file berikut:

- `README.md`
- `AGENTS.md`
- `apps/api/src/routes/fwModule.ts`
- `apps/api/src/framework/apiResponse.ts`
- `apps/api/src/services/moduleLoader.ts`
- `apps/api/src/services/rbac.ts`
- `apps/web/resources/js/composables/useApi.js`
- `docs/database/fw26-postgres-structure.sql`
- `docs/database/fw26-postgres-data.sql`
- `docs/database/script/README.md` (init: restore + **wajib** skrip bawaan FW `001`–`027`)
- `docs/fw/01-FW-INTEGRA-DB-RBAC.md` §2.1
- `script/init-pg-boilerplate.sh` / `script/init-pg-boilerplate.ps1`

---

## 20. Kesimpulan

FW-Integra adalah framework aplikasi enterprise berbasis **modul**, **RBAC database-driven**, dan **dispatcher API tunggal**.

Untuk penulisan BRD/FSD:

- fokuslah pada **domain bisnis**
- tetap pahami constraint teknis FW
- anggap framework ini sebagai fondasi tetap
- bangun kebutuhan produk di atas pola modul, action, RBAC, dan tabel domain terpisah

Dengan pemahaman ini, dokumen bisnis akan lebih mudah diturunkan menjadi modul FW-Integra tanpa banyak revisi arsitektur di tengah jalan.
