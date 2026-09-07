---
name: domain-product-template
description: >-
  Domain bisnis di atas FW-Integra — DDL terpisah dari fw_*, prefiks tabel,
  FK audit ke fw_users.user_id, registrasi modul/RBAC, alur dari dokumen proses/schema.
  Aktif saat skema bisnis, skrip docs/database/script, modul yang query tabel domain,
  atau menu produk non-fw_*.
license: MIT
---

# Domain produk (template reusable)

Skill ini **melengkapi** framework FW-Integra (`fw-*`, dispatcher, JWT, RBAC). Isi **konfigurasi proyek** di bawah disesuaikan per repo atau salin skill ke `~/.cursor/skills/domain-product-template/` dan edit sekali untuk banyak proyek serupa.

**Boilerplate ini:** belum punya DDL bisnis terpisah — baris path/prefiks domain diisi saat fork produk atau saat dokumen proses + schema domain siap.

## Konfigurasi proyek (isi per salinan / repo)

**Bagian ini wajib disesuaikan** untuk setiap aplikasi/produk: ganti placeholder **`(isi)`** / **`(belum)`** di **tabel template** dengan nilai konkret milik repo Anda. Tanpa path DDL bisnis dan prefiks tabel, agen tidak punya acuan skema domain yang benar.

**Jangan** mengunci pola multi-organisasi/multi-tenant di tabel ini. Jika proses bisnis membutuhkan pemisahan organisasi/cabang, itu didefinisikan di **dokumen proses bisnis + DDL domain** produk — bukan sebagai kunci konfigurasi skill generik.

### Tabel template (edit kolom «Nilai — isi per repo»)

| Kunci | Nilai — isi per repo | Keterangan |
|--------|----------------------|------------|
| **Nama produk** | **E-Procurement Integra** | Platform e-procurement general, mesin metode & tahap plug-and-play di atas FW-Integra. |
| **Path DDL framework (snapshot)** | `docs/database/fw26-postgres-structure.sql` (+ data: `fw26-postgres-data.sql`) | Baseline **`fw_*`**. Jangan diedit — mutasi lewat skrip. |
| **Path DDL bisnis (baseline)** | `docs/database/script/028_*.sql` dst. | DDL domain incremental; nomor skrip eproc mulai **028**. Acuan kolom: `docs/requirement/04-Technical-Specification.md` §6. |
| **Prefiks tabel domain** | **Tanpa prefiks produk** | Nama tabel = entitas tunggal (`vendor`, `paket`, `usulan`). Kolom bisnis diprefiks entitas (`vendor_nama`). Lihat Tech Spec §6.0. |
| **Multi-tenant** | Kolom **`tenant_id`** di tabel transaksional | Isolasi baris per tenant; identitas login tetap `fw_users.user_id`. |
| **Schema PostgreSQL** | Nilai **`DB_PG_SCHEMA`** di `apps/api/.env` | Baca dari env; jangan hardcode nama schema. |
| **Dokumen proses / menu & RBAC** | `docs/requirement/` + `docs/plans/` | BRD/PRD/FSD/Tech Spec/Stage Architecture. Grup: Tech Spec §7. Registrasi modul lewat `docs/database/script/`. |
| **Konvensi `module_id`** | Tanpa prefiks `eproc-` | Contoh: `vendor`, `paket`, `master-data`. Wajib = folder = file `.ts`/`.vue`. Rule **`fw/24_addon_module-id-tanpa-eproc.mdc`**. |
| **Dokumentasi modul** | `docs/modules/{module_id}/SPEC.md` + `CHANGELOG.md` | Wajib. Skill **`eproc-module-spec`**, rule **`22_addon_eproc-module-spec.mdc`**. |

### Prefiks tabel vs `module_id`

- **Prefiks tabel** = konvensi penamaan data produk (kolom di tabel konfig di atas).
- **`module_id`** = nama fitur/folder (`apps/mod/{module_id}/`) mengikuti perintah / nama layar — **`01-core.mdc` §6**; **tidak wajib** sama dengan prefiks tabel; **tidak ada prefiks wajib** dari framework (prefiks produk opsional = konvensi proyek).
- Menyamakan prefiks nama modul dengan prefiks tabel **disarankan** agar mudah dilacak, **bukan** syarat framework.

### Contoh penyesuaian (fiksi — pola yang diharapkan)

Contoh berikut **bukan** data bawaan repo; tiru strukturnya lalu ganti nama path dan bisnis sesuai proyek Anda.

| Kunci | Contoh nilai setelah penyesuaian |
|--------|----------------------------------|
| **Nama produk** | `Inventori & distribusi obat (puskesmas)` |
| **Path DDL bisnis** | `docs/inv-obat-struktur-only.sql` |
| **Prefiks tabel domain** | `inv_` (mis. `inv_batch`, `inv_stok_gudang`) |
| **Dokumen proses / menu & RBAC** | `docs/proses-bisnis-inventori.md` + `docs/menu-rbac-inventori.md` |

Contoh alternatif (beberapa bounded context):

| Kunci | Contoh nilai setelah penyesuaian |
|--------|----------------------------------|
| **Nama produk** | `ERP cabang — akuntansi & persediaan` |
| **Path DDL bisnis** | `docs/erp-domain/` (beberapa file `.sql` per bounded context) |
| **Prefiks tabel domain** | `erp_` (finance); `stk_` (persediaan) — jelaskan di DDL |
| **Dokumen proses / menu & RBAC** | `docs/proses-bisnis-erp.md`; matriks diekspor ke `docs/rbac-erp.md` |

---

## Dari dokumen proses & schema → produk

Gunakan bila sudah ada dokumen proses bisnis dan/atau schema domain (ERD/DDL). Skill ini **tidak** mendefinisikan model multi-organisasi; ikuti dokumen proses bila menyebutkannya.

1. **Aktor / peran** → calon `fw_groups.group_id` (+ matriks hak).
2. **Proses / layar** → calon `module_id` + `action_id` (minimal `data_list` per modul list).
3. **Adaptasi schema domain:** prefiks tabel sesuai konfig; kolom audit/pemilik → **`fw_users.user_id`** (string); jangan mengandalkan tabel `users`/`roles` paralel untuk auth/RBAC modul FW; aturan organisasi/cabang (jika ada) ikut dokumen proses + DDL.
4. **Simpan DDL bisnis** di path konfig (**bukan** menimpa snapshot framework `fw26-postgres-*.sql`).
5. **Skrip** di `docs/database/script/`: DDL/seed domain + registrasi `fw_modules` / `fw_actions` / `fw_group_has_*` (wajib grup **`developer`** untuk semua action modul baru).
6. **Bangun modul** per fase yang masuk akal: master/referensi → transaksi → laporan/dashboard.
7. **UI:** modul biasa → `dev-ref-customer`; dashboard → `dev-ref-dashboard-customer` (`03-ui-primevue.mdc`).

---

## Prinsip (tetap selaras framework)

1. **Pisahkan DDL:** tabel **`fw_*`** mengikuti **`docs/database/fw26-postgres-structure.sql`** + skill **`fw-fwintegra26-schema`**. DDL bisnis **tidak** dicampur ke file framework tanpa dokumentasi; simpan di path **Path DDL bisnis** pada tabel konfig.
2. **FK ke pengguna:** kolom audit / pemilik mengacu **`fw_users.user_id`** (string), bukan BIGINT `users.id` dari model paralel di dump legacy — selaras **`fw-rbac-fw-users`** dan `01-core.mdc`.
3. **Modul terisolasi:** handler `apps/mod/{module_id}/{module_id}.ts` dan Vue tidak mengimpor logika modul lain; API lewat **`POST /api/m/{module_id}/{option}/{action}`** — skill **`fw-integra-development`**. **Vue** hanya memanggil **`module(module_id_sendiri, …)`**; kebutuhan data/action dari konsep modul lain → **action baru / proxy read-only** di **`{module_id}.ts`** (Knex + `fw_actions`), bukan **`module('modul-lain', …)`** dari klien — selaras **`01-core.mdc`** §1.
4. **Skrip SQL:** mutasi skema/seed lewat **`docs/database/script/`** (manual); **PostgreSQL** repo ini — idempoten dengan **`INSERT … ON CONFLICT DO NOTHING`**, dialek Postgres, teks **UTF-8**. Header skrip: sebut **`DB_PG_SCHEMA`**; badan skrip: kualifikasi **`{DB_PG_SCHEMA}.pengenal`** untuk tabel/type (baca nilai dari `apps/api/.env` — selaras `01-core.mdc` §6a dan skill **`fw-fwintegra26-schema`**).
5. **Organisasi / jabatan / multi-cabang:** bukan bagian template framework. Jika dokumen proses bisnis mendefinisikannya, terapkan di DDL domain + handler/modul produk sesuai dokumen itu (tanpa rule generik di boilerplate).
6. **Agent:** akses DB sesuai §6b `01-core.mdc` (tanpa MCP wajib); mutasi wajib konfirmasi user; baca **`DB_PG_SCHEMA`** dari `apps/api/.env`. Skrip tetap SSOT di repo.

---

## Checklist fitur / modul domain baru

- [ ] **Konfig proyek:** path DDL bisnis + prefiks tabel domain sudah terisi (bukan masih `(belum)` / `(isi)`).
- [ ] Tabel/kolom di DDL bisnis + indeks/FK yang diperlukan (audit → `fw_users.user_id` bila ada).
- [ ] Registrasi **`fw_modules`** / **`fw_actions`** (minimal **`data_list`** untuk list).
- [ ] **`fw_group_has_modules`** + **`fw_group_has_actions`** untuk grup **`developer`** (semua action modul itu) + grup bisnis produk.
- [ ] Handler Node: **`ctx.authorize(moduleId, \`${option}_${action}\`)`** di setiap cabang action.
- [ ] Vue: `useApi().module(...)` hanya ke `module_id` folder ini; pola UI **`03-ui-primevue.mdc`**.
- [ ] Setelah ubah `apps/mod/**/*.ts`: **`npm run server:build`**.

---

## Reuse di proyek lain

1. Salin folder **`.cursor/skills/domain-product-template/`** ke proyek baru atau ke **`~/.cursor/skills/`**.
2. Isi ulang baris **Konfigurasi proyek** (tabel di atas) — path DDL bisnis terpisah dari snapshot framework.
3. Sesuaikan rule tipis di repo target (**`08-domain-product-template.mdc`**) bila perlu (glob / catatan prefiks produk).

## Proses fork: framework + produk baru (urutan disarankan)

Langkah di bawah **tidak mengotomatisasi rename**; tujuannya mengurangi lupa langkah. Sesuaikan jika monorepo Anda memotong subset folder saja.

1. **Salin repo boilerplate** — `git clone <url-repo-boilerplate> <folder>` lalu **inisialisasi Git bersih** agar proyek disimpan di remote baru (bukan histori template):
   ```bash
   cd <folder>
   rm -rf .git && git init && git branch -M development
   git remote add origin <url-repo-git-baru>
   git add . && git commit -m "Initial commit: FW-Integra boilerplate"
   git push -u origin development
   ```
   Detail lengkap: **`README.md`** § *Langkah 1*.
2. **Lingkungan:** salin `apps/api/.env.example` → `apps/api/.env` dan root `.env` dari contoh proyek; set **`DB_PG_SCHEMA`**, **`FW_JWT_SECRET`**, URL DB, proxy Vite — jangan commit secret.
3. **Domain di skill + rule:** isi **Konfigurasi proyek** di skill ini (nama produk, path DDL bisnis, prefiks, dokumen proses/RBAC); sesuaikan **`.cursor/rules/fw/08-domain-product-template.mdc`** bila perlu.
4. **DDL framework:** jangan mengubah snapshot baseline **`docs/database/fw26-postgres-structure.sql`** / **`fw26-postgres-data.sql`** kecuali upgrade framework disengaja — mutasi harian lewat skrip di **`docs/database/script/`**.
5. **DDL bisnis:** buat/tambah file di **Path DDL bisnis** (terpisah dari snapshot framework). Bila sudah ada dokumen proses + schema, ikuti bagian **«Dari dokumen proses & schema → produk»**.
6. **Skrip SQL:** `docs/database/script/` — tulis skrip baru dengan pola **`DB_PG_SCHEMA`** + **`ON CONFLICT`**; nomor urut file tetap terbaca (`01_…`, `02_…`).
7. **Modul:** folder `apps/mod/{module_id}/` — `module_id` mengikuti nama fitur/perintah; perbarui registrasi **`fw_modules`** / **`fw_actions`** / grup di skrip SQL.
8. **Kode:** grep prefiks tabel/modul atau path DDL lama di `apps/mod/`, `apps/api/`, dan dokumen yang Anda pertahankan; ganti konsisten dengan konfigurasi baru.
9. **Build:** `npm run server:build` setelah menyentuh handler TypeScript modul.
10. **`AGENTS.md`:** sesuaikan kalimat yang masih menyebut produk atau path DDL lama bila membingungkan kontributor.

---

## Rujukan terkait (jangan duplikasi isi panjang)

| Kebutuhan | Baca |
|-----------|------|
| Dispatcher, RBAC, `module_id`, skrip SQL | `.cursor/rules/fw/01-core.mdc` · skill **`fw-integra-development`** |
| Tabel `fw_*` | skill **`fw-fwintegra26-schema`** |
| User, grup, skrip RBAC | skill **`fw-rbac-fw-users`** |
| UI list/CRUD vs dashboard | rule **`03-ui-primevue.mdc`** · skill **`primevue-development`** / **`fw-dashboard-data-source`** |
| Rule tipis domain | `.cursor/rules/fw/08-domain-product-template.mdc` |
