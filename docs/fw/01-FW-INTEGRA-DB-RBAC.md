# FW-Integra Database dan RBAC

Dokumen ini adalah lanjutan dari `docs/00-FW-INTEGRA-GUIDE.md`.

Fokus dokumen ini:

- struktur tabel framework `fw_*`
- cara kerja RBAC di runtime
- relasi user, group, module, dan action
- session dan JWT
- pola registrasi modul baru
- implikasi untuk analisis kebutuhan dan desain domain

Dokumen ini ditujukan untuk:

- analis sistem
- penulis FSD / technical spec
- developer backend
- developer yang akan menambah modul baru

---

## 1. Gambaran Umum

FW-Integra memakai pendekatan **database-driven RBAC**.

Artinya:

- modul yang tersedia dibaca dari database
- action yang boleh dijalankan juga dibaca dari database
- relasi user ke group dan group ke action menentukan hak akses
- shell aplikasi, menu, dan dispatcher backend memakai struktur yang sama

Dengan pendekatan ini, penambahan modul bukan hanya soal membuat file Vue dan TypeScript, tetapi juga:

1. mendaftarkan modul ke `fw_modules`
2. mendaftarkan action ke `fw_actions`
3. memberi hak akses ke group lewat `fw_group_has_modules`
4. memberi hak akses ke action lewat `fw_group_has_actions`

---

## 2. Snapshot Database Framework

Baseline framework ada di:

- `docs/database/fw26-postgres-structure.sql`
- `docs/database/fw26-postgres-data.sql`

Snapshot tersebut berisi:

- tabel framework `fw_*`
- seed data dasar
- modul boilerplate
- data pendukung untuk shell framework

Untuk project baru, snapshot ini adalah fondasi. Tabel domain bisnis seperti `*` harus ditambahkan terpisah, bukan dicampur sebagai modifikasi liar ke baseline.

### 2.1 Init project — skrip bawaan FW wajib setelah restore

Snapshot **tidak selalu** mencakup seluruh patch framework terbaru (kolom tambahan, action modul acuan, evolusi `fw-chat`, dll.). Karena itu, **setiap init / restore environment baru wajib** menjalankan skrip bawaan di `docs/database/script/` nomor **`001`–`027`** setelah struktur + data.

Checklist init:

1. Bootstrap role / database / schema (`script/init-pg-boilerplate.sh` atau `.ps1`, atau setara).
2. Restore **struktur** lalu **data** snapshot `fw26-postgres-*.sql`.
3. **Terapkan skrip bawaan FW `001`–`027`** (idempoten) lewat helper yang sama dengan init, atau:
   `script/run-pg-sql.sh docs/database/script/{NNN}_….sql` dengan `DB_PG_SCHEMA` dari `apps/api/.env`.
4. Pastikan user pengembang masuk grup **`developer`** (`fw_group_has_users`) agar boot/RBAC penuh di lingkungan lokal.
5. Baru jalankan skrip **domain produk `028+`** (grup bisnis, DDL domain, registrasi modul produk).

Yang termasuk “bawaan FW” (contoh):

| Rentang | Isi tipikal |
|---------|-------------|
| `001`–`003`, `010`, `017` | Modul acuan UI / demo (`dev-ref-*`, `cbt-demo-modul`) + RBAC |
| `004`, `012`, `013` | Patch kolom framework (`fw_groups.color` / `meta`, `fw_modules.slug`) |
| `005`–`007`, `011`, `014`–`016` | Action tambahan modul management / log / db-explorer |
| `008`–`009` | Geom `ex_customers` (butuh PostGIS) |
| `018`–`027` | Modul + DDL/action `fw-chat` |

**Jangan** menganggap restore snapshot saja cukup untuk login/boot production-ready framework. Tanpa `001`–`027`, gejala umum: error kolom hilang (`g.meta does not exist`), action 404/403 pada modul FW, atau fitur chat/acuan UI tidak lengkap.

Rujukan ringkas di panduan utama: `docs/fw/00-FW-INTEGRA-GUIDE.md` §10.4. Inventaris file: `docs/database/script/README.md`.

---

## 3. Tabel Inti RBAC

Tabel-tabel paling penting untuk memahami FW adalah:

- `fw_users`
- `fw_groups`
- `fw_modules`
- `fw_actions`
- `fw_group_has_users`
- `fw_group_has_modules`
- `fw_group_has_actions`
- `fw_user_has_modules`
- `fw_user_has_actions`
- `fw_sessions`
- `fw_jwt_revoked_jti`

### 3.1 Peta relasi

```mermaid
flowchart LR
  fwUsers[fw_users] --> fwGroupHasUsers[fw_group_has_users]
  fwGroupHasUsers --> fwGroups[fw_groups]
  fwGroups --> fwGroupHasModules[fw_group_has_modules]
  fwGroups --> fwGroupHasActions[fw_group_has_actions]
  fwGroupHasModules --> fwModules[fw_modules]
  fwGroupHasActions --> fwActions[fw_actions]
  fwUsers --> fwUserHasModules[fw_user_has_modules]
  fwUsers --> fwUserHasActions[fw_user_has_actions]
  fwUserHasModules --> fwModules
  fwUserHasActions --> fwActions
  fwUsers --> fwSessions[fw_sessions]
  fwSessions --> fwJwtRevoked[fw_jwt_revoked_jti]
```

---

## 4. Tabel `fw_users`

Ini adalah pusat identitas user aplikasi.

### 4.1 Peran tabel

`fw_users` menyimpan:

- identitas user
- username login
- hash password
- profil dasar
- status aktif
- metadata admin tertentu

### 4.2 Hal penting untuk semua dokumen domain

1. **Identitas login aplikasi adalah `fw_users.user_id`.**
2. `user_id` dipakai sebagai referensi utama pada data bisnis.
3. Untuk kolom audit seperti `created_by`, `updated_by`, `approved_by`, gunakan referensi ke `fw_users.user_id`.
4. Jangan mendesain tabel auth paralel seperti `users`, `roles`, `accounts` untuk kebutuhan aplikasi inti, kecuali memang add-on sangat khusus dan tetap terintegrasi dengan framework.

### 4.3 Kolom penting secara konsep

Walau dokumen lengkap kolom tetap lihat snapshot DDL, secara analitis yang penting adalah:

- `user_id`
- `username`
- `password`
- `nama`
- `email`
- `active`
- `isadmin`
- `meta`
- kolom `paramXX` bila project memanfaatkannya

### 4.4 Catatan `isadmin`

Di repo ini, `isadmin` **bukan** bypass total untuk API.

Secara runtime:

- flag ini bisa memengaruhi metadata UI atau perilaku tertentu
- tetapi hak akses action tetap dicek lewat RBAC

Ini penting agar analis tidak berasumsi “admin bebas semua” tanpa definisi group/action yang jelas.

---

## 5. Tabel `fw_groups`

`fw_groups` adalah definisi group/peran operasional.

Contoh group:

- `developer`
- `admin-sistem`
- `admin-master-data`
- `tim-pengadaan`
- `vendor`

### 5.1 Fungsi group

Group dipakai untuk:

- mengelompokkan user
- memberi hak ke modul
- memberi hak ke action
- menjadi konteks aktif sesi

### 5.2 Group aktif sesi

Satu user bisa punya lebih dari satu group. Framework mengenal konsep **group aktif** pada session.

Artinya:

- menu dan hak akses bisa tergantung group aktif
- ada mode gabungan semua group
- session menyimpan konteks group yang dipakai user saat itu

Ini berguna untuk aplikasi enterprise yang punya user multi-peran.

---

## 6. Tabel `fw_modules`

`fw_modules` adalah registri modul yang dikenal aplikasi.

### 6.1 Fungsi tabel

Tabel ini menyimpan metadata modul:

- `module_id`
- `module`
- `name`
- `description`
- `menu`
- `icon`
- `active`
- `onmenu`
- `onview`
- `sort_order`

### 6.2 Makna kolom penting

#### `module_id`

Identifier utama modul.

Aturan:

- kebab-case
- harus sama dengan nama folder modul
- harus sama dengan nama file utama modul
- dipakai pada path dispatcher

Contoh:

```text
module_id = vendor
folder    = apps/mod/vendor/
file      = apps/mod/vendor/vendor.ts
```

#### `module`

Nama PascalCase untuk metadata, bukan path runtime.

Contoh:

```text
module_id = vendor
module    = Vendor
```

#### `menu`

Menentukan posisi modul di pohon menu.

Formatnya mengikuti pola string hierarchy milik FW, misalnya:

```text
878;Developer;pi pi-th-large|#df0c41/030;Contoh;pi pi-folder-open/
```

Jadi analis tidak perlu mendefinisikan format teknisnya di BRD, tetapi perlu tahu bahwa menu aplikasi berasal dari metadata database.

#### `onmenu`

Menentukan modul tampil di menu atau tidak.

#### `onview`

Menentukan cara modul dibuka di shell, misalnya `tabpanel`.

### 6.3 Implikasi analisis

Kalau sebuah fitur benar-benar ingin tampil sebagai layar/fitur mandiri, maka ia kemungkinan perlu menjadi satu baris di `fw_modules`.

---

## 7. Tabel `fw_actions`

`fw_actions` menyimpan daftar action per modul.

### 7.1 Bentuk action

Framework memakai pola:

```text
action_id = {option}_{action}
```

Contoh:

- `data_list`
- `vendor_list`
- `vendor_insert`
- `vendor_update`
- `approval_submit`

### 7.2 Kaitan dengan dispatcher

Dispatcher API menerima:

```text
POST /api/m/{module_id}/{option}/{action}
```

Maka:

- `module_id` menunjuk modul
- `option` dan `action` membentuk `action_id`

Contoh:

```text
POST /api/m/vendor/vendor/list
=> action_id = vendor_list
```

### 7.3 Kolom `log`

Action tertentu bisa ditandai agar aktivitasnya dicatat ke `fw_log_activity`.

Ini berguna untuk:

- mutasi data
- aksi approval
- operasi sensitif

### 7.4 Implikasi untuk FSD

Saat menyusun use case dan hak akses, sebaiknya analis sudah membayangkan daftar action ini.

Misalnya:

- lihat daftar vendor
- lihat detail vendor
- verifikasi vendor
- blacklist vendor

Masing-masing sebaiknya nanti punya `action_id` tersendiri.

---

## 8. Tabel Relasi Hak Akses

### 8.1 `fw_group_has_users`

Menghubungkan user ke group.

Makna bisnis:

- user dapat memiliki satu atau lebih peran
- peran inilah yang menjadi dasar menu dan izin

### 8.2 `fw_group_has_modules`

Menentukan modul apa yang boleh diakses oleh suatu group.

Fungsi utamanya lebih dekat ke:

- visibilitas modul
- ketersediaan menu
- daftar modul yang boleh dipakai

### 8.3 `fw_group_has_actions`

Menentukan action spesifik apa yang boleh dijalankan group pada modul tertentu.

Ini adalah inti izin operasional.

### 8.4 `fw_user_has_modules` dan `fw_user_has_actions`

Dipakai untuk override langsung ke user.

Contoh penggunaan:

- pengecualian hak untuk satu user tertentu
- akses temporer
- kebutuhan debug/admin khusus

### 8.5 Prioritas izin

Secara runtime repo ini:

1. cek override user action lebih dulu
2. jika tidak ada, cek group action
3. kalau session punya group aktif, maka pengecekan bisa dibatasi ke group aktif itu

Jadi model hak aksesnya cukup eksplisit dan terkontrol.

---

## 9. Alur RBAC saat Request Masuk

Saat request datang ke dispatcher, alurnya kira-kira:

```mermaid
flowchart TD
  requestIn[RequestMasuk] --> readJwt[BacaBearerJWT]
  readJwt --> verifyJwt[VerifikasiJWT]
  verifyJwt --> resolveSession[ResolveSessionId]
  resolveSession --> resolveModule[ResolveModuleIdDariPath]
  resolveModule --> resolveGroup[ResolveGroupAktif]
  resolveGroup --> checkRbac[CekmoduleIdActionId]
  checkRbac -->|boleh| loadHandler[LoadHandlerModul]
  checkRbac -->|tolak| deny403[ERR_RBAC_403]
  loadHandler --> runHandler[EksekusiHandler]
  runHandler --> sendResp[KirimResponseFW]
```

### 9.1 Tahapan utama

1. Ambil Bearer token
2. Verifikasi JWT
3. Resolve `session_id`
4. Resolve `module_id` dari path
5. Tentukan group aktif
6. Cek apakah user punya `action_id`
7. Jika lolos, jalankan handler modul
8. Format hasil dengan kontrak response FW

### 9.2 Makna bisnis

Implikasinya:

- hak akses tidak hanya kosmetik di UI
- backend benar-benar menolak action yang tidak diizinkan
- definisi actor dan permission di dokumen sangat penting

---

## 10. `fw_sessions` dan Group Aktif

`fw_sessions` menyimpan konteks sesi login.

### 10.1 Fungsi utama

- identitas sesi user
- jejak login/logout
- group aktif user
- sinkronisasi konteks request

### 10.2 Kenapa ini penting

Dalam banyak aplikasi enterprise, satu user bisa:

- menjadi approver
- menjadi admin unit
- menjadi pelaksana

FW-Integra mendukung konteks semacam itu lewat konsep session + group aktif.

### 10.3 Implikasi ke requirement

Bila domain punya actor yang sama tapi dengan peran berbeda, sebaiknya model FSD tetap membedakan **aksi per peran**, bukan hanya nama user.

---

## 11. `fw_jwt_revoked_jti`

Tabel ini dipakai untuk denylist token JWT yang sudah dicabut.

### 11.1 Fungsinya

- menyimpan `jti` token yang tidak boleh dipakai lagi
- dipakai saat logout atau invalidasi token
- dibersihkan berkala untuk token yang sudah expired

### 11.2 Kenapa penting

JWT pada FW-Integra bukan model “sekali terbit bebas sampai expired”.

Ada mekanisme revoke agar logout dan invalidasi sesi bisa ditegakkan.

---

## 12. Tabel Pendukung Lain

### 12.1 `fw_log_activity`

Dipakai untuk mencatat aktivitas action tertentu.

Cocok untuk:

- create/update/delete
- approval
- operasi sensitif

### 12.2 `fw_notifikasi`

Dipakai untuk notifikasi sistem.

Domain bisnis bisa memanfaatkannya untuk:

- notifikasi approval
- notifikasi perubahan status
- notifikasi reminder

### 12.3 Tabel FW lain

Selain tabel di atas, snapshot baseline mungkin juga memuat tabel framework lain untuk kebutuhan shell atau modul bawaan. Namun untuk memahami RBAC inti, tabel pada bagian sebelumnya sudah cukup sebagai fondasi.

---

## 13. Registrasi Modul Baru di Database

Setiap modul baru bukan hanya file kode, tetapi juga registrasi di database.

### 13.1 Artefak minimal

1. baris di `fw_modules`
2. beberapa baris di `fw_actions`
3. baris di `fw_group_has_modules`
4. baris di `fw_group_has_actions`

### 13.2 Action minimum

Praktik FW-Integra mengharuskan minimal ada:

```text
data_list
```

Ini biasanya menjadi action dasar untuk membuka modul.

### 13.3 Group minimum

Untuk setiap modul baru, group `developer` wajib diberi hak penuh.

Ini penting agar modul selalu bisa diakses saat development.

---

## 14. Contoh Pola Registrasi Modul

Berikut pola yang terlihat pada skrip contoh registrasi modul:

- insert/update metadata modul ke `fw_modules`
- insert/update action ke `fw_actions`
- assign modul ke group `developer`
- assign semua action modul ke group `developer`

### 14.1 Pola metadata modul

Contoh konsep:

```sql
INSERT INTO {schema}.fw_modules (
  module_id, module, name, description, menu, icon,
  active, onmenu, onview, sort_order
)
VALUES (
  'vendor',
  'Vendor',
  'Vendor Management',
  'Kelola registrasi dan verifikasi vendor.',
  '010;Eprocurement/',
  'ti ti-users',
  1,
  1,
  'tabpanel',
  10
);
```

### 14.2 Pola action

```sql
INSERT INTO {schema}.fw_actions (
  module_id, action_id, "option", action, description, log
)
VALUES
  ('vendor', 'data_list', 'data', 'list', 'Akses modul vendor', 0),
  ('vendor', 'vendor_list', 'vendor', 'list', 'Daftar vendor', 0),
  ('vendor', 'vendor_get', 'vendor', 'get', 'Detail vendor', 0),
  ('vendor', 'vendor_verify', 'vendor', 'verify', 'Verifikasi vendor', 1);
```

### 14.3 Pola assign ke `developer`

```sql
INSERT INTO {schema}.fw_group_has_modules (group_id, module_id)
VALUES ('developer', 'vendor');

INSERT INTO {schema}.fw_group_has_actions (group_id, module_id, action_id)
VALUES
  ('developer', 'vendor', 'data_list'),
  ('developer', 'vendor', 'vendor_list'),
  ('developer', 'vendor', 'vendor_get'),
  ('developer', 'vendor', 'vendor_verify');
```

### 14.4 Prinsip SQL yang dipakai repo ini

Skrip SQL di repo ini mengikuti prinsip:

- diletakkan di `docs/database/script/`
- PostgreSQL
- idempoten
- pakai `ON CONFLICT DO NOTHING` atau `DO UPDATE`
- membaca `DB_PG_SCHEMA`

---

## 15. Hubungan Database RBAC dengan Kode

Database RBAC dan kode runtime saling terkait erat.

### 15.1 Backend

Backend menggunakan data RBAC untuk:

- menentukan apakah request boleh dijalankan
- menentukan daftar modul user
- menentukan permission hash untuk boot UI

### 15.2 Frontend

Frontend memakai hasil boot framework untuk:

- menampilkan menu
- menentukan tab modul
- menyembunyikan atau menampilkan tombol aksi

### 15.3 Kesimpulan penting

Kalau data `fw_*` tidak sinkron dengan kode modul:

- modul bisa tidak muncul di menu
- request bisa selalu 403
- tab modul bisa gagal dibuka
- action di UI bisa hilang

Karena itu registrasi SQL adalah bagian wajib dari pengerjaan modul.

---

## 16. Apa yang Perlu Ditulis oleh Analis

Agar developer mudah menurunkan requirement menjadi implementasi FW, analis sebaiknya menyebut:

### 16.1 Per modul

- nama modul
- aktor
- tujuan modul
- data yang dikelola
- status penting

### 16.2 Per action

- siapa boleh lihat daftar
- siapa boleh lihat detail
- siapa boleh tambah/ubah/hapus
- siapa boleh approve/reject
- siapa boleh export/print

### 16.3 Per data

- siapa owner data
- referensi ke user internal atau vendor
- apakah butuh audit log
- apakah perubahan harus dibatasi oleh status

Dokumen yang jelas di level ini akan sangat membantu pembuatan `fw_actions` dan matriks group.

---

## 17. Apa yang Bukan Tanggung Jawab Tabel `fw_*`

Tabel `fw_*` bukan tempat menyimpan model bisnis utama seperti:

- vendor procurement
- paket tender
- usulan pengadaan
- kontrak
- evaluasi

Itu harus tetap dibuat sebagai tabel domain, misalnya:

- `vendor`
- `usulan`
- `paket`
- `kontrak`

Jadi analis harus membedakan:

- **framework table** untuk infrastruktur aplikasi
- **domain table** untuk data bisnis produk

---

## 18. Checklist Registrasi Modul Baru

Saat modul baru dibuat, cek hal berikut:

1. `module_id` sudah final dan konsisten
2. folder modul sudah sesuai `module_id`
3. `fw_modules` sudah diinsert
4. `fw_actions` sudah diinsert
5. group `developer` sudah diberi semua action
6. group bisnis terkait sudah diberi action yang tepat
7. menu, icon, description sudah terisi
8. action mutasi yang sensitif menyalakan `log=1` bila perlu
9. SPEC dan CHANGELOG modul sudah dibuat
10. login ulang / boot ulang diuji bila permission baru ditambahkan

---

## 19. Rekomendasi untuk eProcurement

Untuk project eProcurement, struktur RBAC sebaiknya dipikirkan sejak awal berdasarkan aktor bisnis:

- `vendor`
- `unit-pemohon`
- `approver`
- `tim-pengadaan`
- `legal`
- `admin-master-data`
- `admin-sistem`
- `executive`

Lalu setiap modul domain diturunkan menjadi:

- modul yang terlihat oleh aktor tertentu
- daftar action yang benar-benar dibutuhkan
- pembatasan data per peran

Contoh:

### `vendor`

- vendor: lihat & ubah profil sendiri
- tim-pengadaan: verifikasi, suspend, blacklist
- executive: baca ringkasan tertentu saja

### `usulan`

- unit-pemohon: create, edit, submit, lihat status
- approver: approve, reject, minta revisi
- tim-pengadaan: review dan proses lanjutan

### `paket`

- tim-pengadaan: kelola penuh proses tender
- vendor: apply dan submit penawaran via action domain yang diizinkan
- executive: hanya baca dashboard/laporan

---

## 20. Kesimpulan

FW-Integra menempatkan database sebagai sumber kebenaran untuk:

- identitas user
- relasi group
- daftar modul
- daftar action
- hak akses
- konteks session

Kalau ingin memahami framework ini secara benar, jangan hanya melihat file Vue atau TypeScript. Yang sama pentingnya adalah memahami bagaimana `fw_*` menjadi fondasi dari:

- menu
- permission
- dispatcher
- auth
- audit operasional

Dengan memahami dokumen ini, penulis requirement bisa mendesain fitur yang lebih realistis dan langsung cocok dengan pola FW-Integra.
