# Design: Modul `workflow` menggantikan `master-alur-sistem`

**Tanggal:** 2026-10-27  
**Status:** SUPERSEDED oleh `2026-10-27-workflow-engine-hardcut-design.md` (hard cut WME)  
**Acuan:** `docs/requirement/workflow_engine_spesifikasi_integrasi_modul.md` (konteks WME; giliran ini **bukan** WME penuh)

## 1. Tujuan

Mengganti modul admin konfigurasi alur `master-alur-sistem` dengan modul **`workflow`**, membersihkan fallback legacy **`approval_matrix` / `approval_level`**, dan mempertahankan tabel konfigurasi **`md_alur*`** serta runtime **`eprocApproval` / `eprocAlurResolver`**.

Ini adalah langkah rename + hard-cut matrix (pendekatan 1), bukan implementasi WME Fase 1 (versioning, ad-hoc, parallel, outbox).

## 2. Keputusan yang dikunci

| Topik | Keputusan |
|-------|-----------|
| `module_id` baru | `workflow` |
| Modul lama | Dihapus (`master-alur-sistem` folder + RBAC) |
| Tabel konfigurasi | Tetap `md_alur`, `md_alur_level`, `md_alur_jenis_dokumen` |
| Data `md_alur*` | **Tidak** di-wipe |
| Fallback matrix | Drop tabel `approval_level` lalu `approval_matrix`; hapus path kode di `eprocApproval` |
| Runtime instance | **Tetap**: `approval_instance`, `approval_tugas`, `approval_delegasi`, `approval_tautan_publik` |
| Engine | Tetap shared `_shared`; tanpa alur cocok → error validasi (bukan silent matrix) |
| WME penuh | Di luar lingkup giliran ini |

## 3. Arsitektur setelah cutover

```text
UI apps/mod/workflow
  → CRUD md_alur*
  → eprocAlurResolver.pickAlur / resolve…
  → eprocApproval.startApproval / decideApproval
  → approval_instance + approval_tugas

approval_matrix / approval_level  ✗ dihapus
```

Modul domain (`request`, `plan`, `vendor`, `procurement-request` + `*-approval`) tetap memanggil `startApproval` / `decideApproval`; tidak wajib ganti API, hanya memastikan ada `md_alur` untuk tipe dokumen terkait.

## 4. Perubahan SQL

Skrip historis (`028`, `117`, `118`, …) **tidak di-rewrite**. Cutover lewat skrip baru (nomor usulan; sesuaikan ke nomor bebas berikutnya saat implementasi):

### 4.1 `371_rename_master-alur-sistem_to_workflow.sql`

- Upsert `fw_modules` `workflow`:
  - `module` = `Workflow`
  - `name` = `Workflow` (atau “Alur Kerja” bila disepakati di implementasi — default **Workflow**)
  - `description` = deskripsi dari modul lama (disesuaikan)
  - `menu` = `Master Data`, `sort_order` = `133`, `icon` = `ti ti-route`, `onmenu=1`, `onview=tabpanel`
- Insert semua `fw_actions` yang sama dengan 118 (`alur_*`, `level_*`, `picklist_*`) untuk `module_id = workflow`
- Grant `developer`, `admin-master-data`, `admin-sistem` (modules + semua actions)
- Hapus RBAC/actions/module `master-alur-sistem` (urutan: group_has_actions → group_has_modules → actions → modules)

### 4.2 `372_drop_approval_matrix_level.sql`

- `DROP TABLE IF EXISTS {schema}.approval_level`
- `DROP TABLE IF EXISTS {schema}.approval_matrix`
- Tidak menyentuh `md_alur*` atau tabel `approval_instance` / `approval_tugas` / dll.

**Prasyarat operasional:** seed/konfigurasi `md_alur` untuk flag dokumen yang dipakai (`request`, `plan`, `procurement_request`, `vendor_onboarding`, …) harus sudah ada sebelum/bersamaan dengan drop matrix di lingkungan target.

## 5. Perubahan kode

| Area | Tindakan |
|------|----------|
| `apps/mod/master-alur-sistem/` | Pindah/rename ke `apps/mod/workflow/`; file utama `workflow.ts`, `workflow.vue`, `workflow.css` |
| `MODULE_ID` | `'workflow'` di handler + Vue |
| Komponen lokal | Nama file boleh tetap (`AlurSistemView`, dialog, helpers); root CSS class `.module-workflow` |
| `apps/mod/_shared/eprocApproval.ts` | Hapus query/path `approval_matrix` / `approval_level`; jika tidak ada alur → `errValidate` pesan ramah |
| `eprocApproval.test.ts` | Hapus/adaptasi fixture matrix; tambah kasus tanpa alur |
| `alur-helpers*` | Pindah path ke folder `workflow` |
| `apps/mod/presentation/content.ts` | `master-alur-sistem` → `workflow` |
| Docs modul | Buat `docs/modules/workflow/SPEC.md` + `CHANGELOG.md`; hapus folder `docs/modules/master-alur-sistem/` setelah migrasi isi |
| SPEC tetangga | Update sebutan matrix / `master-alur-sistem` di `request`, `request-approval`, `plan`, `plan-approval`, `_shared` (minimal) |

## 6. Di luar lingkup

- Definition versioning, MANUAL/HYBRID routing, parallel, ad-hoc, outbox events, unified inbox, simulator, SLA
- Rename tabel ke `workflow_*`
- Redesign UI builder WME
- Drop/migrate `approval_instance` schema
- Rewrite dokumen requirement teknis historis secara massal

## 7. Risiko & mitigasi

| Risiko | Mitigasi |
|--------|----------|
| Submit dokumen tanpa `md_alur` cocok gagal | Pastikan seed alur; pesan error jelas mengarahkan admin ke modul Workflow |
| Session masih memegang module lama | Login ulang / refresh boot setelah skrip RBAC |
| Tes/fixture masih seed matrix | Bersihkan di `eprocApproval.test.ts` |
| Rujukan docs/katalog ketinggalan | Checklist `presentation/content.ts` + SPEC domain |

## 8. Uji penerimaan

1. Menu menampilkan **Workflow** (bukan Alur Sistem / `master-alur-sistem`).
2. CRUD alur + langkah + copy berfungsi; data `md_alur*` tetap.
3. `startApproval` dengan alur seed berhasil; tanpa alur → 422 ramah.
4. Tabel `approval_matrix` / `approval_level` tidak ada di schema target.
5. `*-approval` domain masih bisa decide tugas existing.
6. `npm` tes terkait `eprocApproval` / `alur-helpers` lulus; `verify:module-isolation` untuk folder baru.

## 9. Urutan implementasi

1. Skrip SQL rename RBAC + drop matrix (file SSOT; eksekusi setelah konfirmasi user).
2. Rename/pindah kode modul + docs `workflow`.
3. Cutover `eprocApproval` + tes.
4. Update rujukan (`presentation`, SPEC tetangga).
5. Verifikasi isolasi / tes.

## 10. Keterkaitan WME (catatan)

Mapping sebelumnya: `md_alur` ≈ definition (tanpa version), `eprocApproval` ≈ runtime serial. Modul `workflow` menjadi **rumah admin** untuk definisi itu. Evolusi ke WME penuh (versioning, ad-hoc, dll.) adalah pekerjaan terpisah setelah fondasi rename ini stabil.
