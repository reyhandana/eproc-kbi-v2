# Design: Form paket RUP (list + detail, tanpa approval)

| Field | Nilai |
|-------|-------|
| Status | Approved — implemented |
| Tanggal | 2026-09-08 |
| Modul | `rencana` (UI/handler); `usulan` / `usulan-edit` (picklist saja) |
| Requirement | FSD-2.1 (alur RUP: paket, estimasi, jadwal); PRD §5.2 |
| SPEC yang diubah | `docs/modules/rencana/SPEC.md` + CHANGELOG; picklist di SPEC `usulan` / `usulan-edit` |

## 1. Tujuan

Satu baris RUP = **satu paket pengadaan**, bukan header tahun lalu daftar item pagu. Pengguna melihat **daftar paket** (filter tahun), lalu form lima bagian. Submit di sistem adalah **rencana yang dikirim** (bukan draf). **Tidak ada approval RUP.** Status **Final** dikunci dan ditandai nanti dari pengadaan — di luar cakupan implementasi ini.

## 2. Keputusan yang disepakati

| Topik | Keputusan |
|-------|-----------|
| Layar awal | A — daftar paket + filter tahun; Tambah / klik baris membuka dialog form |
| Model data | 1 — field baru di `rencana_item`; header `rencana` otomatis per tenant+tahun+tipe (tersembunyi) |
| Cara pengadaan | Sama dengan metode — satu field `metode_id` di bagian D |
| Status | `rencana_item_status`: `draft` \| `dikirim` \| `final` (label Draft / Dikirim / Final) |
| Submit user | Draft → Dikirim; tanpa `startApproval` |
| Final | Kolom ada; writer dari modul pengadaan **belum** dibuat |
| Edit | Draft dan Dikirim boleh diubah; Final tidak |
| Hapus | Hanya Draft |
| Picklist usulan | Hanya item `dikirim` |
| Tipe lain | RKAT/RKAP memakai form yang sama bila `plan_type != none` |

## 3. Model data

### 3.1 Header `rencana` (tersembunyi)

Tetap ada agar FK `rencana_item.rencana_id` dan filter tahun tidak pecah.

Saat insert paket: cari baris `(tenant_id, rencana_tahun, rencana_tipe = plan_type)`. Jika belum ada, buat dengan `rencana_status = 'aktif'`, `unit_id` NULL.

Header **bukan** lagi dokumen yang di-submit/approve. `rencana_status` lama (`menunggu_approval`, `ditolak`) tidak dipakai UI baru. Constraint CHECK header **tidak diubah** di skrip ini (nilai lama tetap sah).

### 3.2 Kolom baru / dipakai di `rencana_item`

Skrip: `docs/database/script/085_alter_rencana_item_rup_fields.sql` (idempoten, `DB_PG_SCHEMA`, pola ALTER seperti `083_alter_usulan_identitas_fields.sql`).

Kolom yang sudah ada tetap: `rencana_item_nama` (nama paket), `rencana_item_pagu`, `rencana_item_saldo` (init = pagu saat insert), `rencana_item_kategori` (tetap di DB, **tidak** di form).

| Kolom | Tipe | Bagian form | Catatan |
|-------|------|-------------|---------|
| `rencana_item_status` | VARCHAR(16) NOT NULL DEFAULT `'draft'` | — | CHECK `draft\|dikirim\|final` |
| `rencana_item_unit` | VARCHAR(255) NULL | A | Unit pengusul (teks; master unit belum ada) |
| `jenis_pengadaan_id` | UUID NULL | A | FK `md_jenis_pengadaan` `ON DELETE SET NULL` |
| `rencana_item_lokasi` | VARCHAR(255) NULL | A | |
| `rencana_item_uraian` | TEXT NULL | B | Uraian singkat |
| `rencana_item_latar_belakang` | TEXT NULL | B | |
| `rencana_item_tujuan` | TEXT NULL | B | |
| `rencana_item_ruang_lingkup` | TEXT NULL | B | |
| `rencana_item_volume` | NUMERIC(18,4) NULL | B | |
| `rencana_item_satuan` | VARCHAR(64) NULL | B | teks bebas |
| `rencana_item_sumber_anggaran` | VARCHAR(255) NULL | C | contoh: CAPEX RKAT 2027 |
| `rencana_item_kode_anggaran` | VARCHAR(64) NULL | C | |
| `metode_id` | UUID NULL | D | FK `md_metode` `ON DELETE SET NULL`; = cara pengadaan |
| `rencana_item_jenis_kontrak` | VARCHAR(64) NULL | D | teks, contoh Lumsum |
| `rencana_item_tgl_mulai_pengadaan` | DATE NULL | D | rencana mulai pengadaan |
| `rencana_item_tgl_target_kontrak` | DATE NULL | D | |
| `rencana_item_tgl_mulai_pelaksanaan` | DATE NULL | D | |
| `rencana_item_tgl_selesai` | DATE NULL | D | target selesai |
| `rencana_item_pic` | VARCHAR(255) NULL | E | teks (bukan wajib FK user) |
| `rencana_item_unit_kerja` | VARCHAR(255) NULL | E | |
| `rencana_item_catatan` | TEXT NULL | E | |

Tahun anggaran **tidak** diduplikasi di item: selalu `rencana.rencana_tahun` via header.

Indeks: `(tenant_id, rencana_item_status)`; FK jenis/metode hanya jika tabel `md_*` ada (skrip cek `to_regclass`).

### 3.3 Migrasi baris lama

- `rencana_item_status`: jika header `rencana_status = 'aktif'` → `'dikirim'`; selain itu → `'draft'`.
- Field teks/tanggal baru NULL.

## 4. Status dan aksi

```text
draft  --Kirim-->  dikirim  --(nanti, pengadaan)-->  final
         \                \
          \--Simpan--/     \--Simpan--/     final: read-only
          hapus hanya draft
```

| Aksi | Draft | Dikirim | Final |
|------|-------|---------|-------|
| Simpan (`rencana_update`) | ya | ya | 422 |
| Kirim (`rencana_submit`) | ya → dikirim | 422 | 422 |
| Hapus (`rencana_delete`) | ya | 422 | 422 |

Wajib **simpan**: tahun, nama paket, pagu ≥ 0.

Wajib **kirim**: plus unit pengusul, `jenis_pengadaan_id`, `metode_id`.

Pesan pengguna (bukan nama tabel): rencana dinonaktifkan; paket final tidak dapat diubah; hanya draf yang dapat dikirim/dihapus; lengkapi isian wajib.

## 5. API modul `rencana`

Vue hanya `module('rencana', …)`. Picklist jenis/metode = action di handler ini (Knex ke `md_jenis_pengadaan` / `md_metode`), bukan `module('master-data-…')`.

| action_id | Perilaku baru |
|-----------|----------------|
| `data_list` | Meta `plan_type` / `plan_binding` (tetap) |
| `rencana_list` | **Daftar paket** (join header), filter `rencana_tahun`, keyword nama |
| `rencana_get` | Detail **satu paket** — param `rencana_item_id` |
| `rencana_insert` | Pastikan header tahun; insert item `draft`; saldo = pagu |
| `rencana_update` | Patch field paket; PK `rencana_item_id`; pagu diubah → saldo diset ulang ke pagu **hanya jika belum ada reserve usulan** (jika `rencana_item_saldo != rencana_item_pagu` sebelum update, 422: pagu tidak dapat diubah karena sudah terikat usulan) |
| `rencana_submit` | Item draft → dikirim; **tidak** memanggil approval |
| `rencana_delete` | **Action baru** — hapus item draft; RBAC sama insert (`developer`, `unit-pemohon`) |
| `rencana_jenis_picklist` | Action baru — daftar jenis tenant |
| `rencana_metode_picklist` | Action baru — daftar metode tenant |
| `rencana_item_*` | Tetap di RBAC; UI baru tidak memanggil |
| `rencana_import` | Stub Fase 2 (tetap) |

`rencana_list` / `get` mengembalikan field item + `rencana_tahun` + `rencana_id` + label jenis/metode (join).

Ubah pagu: jika saldo sudah dikurangi usulan, tolak ubah pagu. Field non-pagu tetap boleh di Dikirim.

## 6. UI

Acuan modul biasa: list tabular + form halaman penuh (pola list `usulan` / shell `dev-ref-customer` — bukan wizard, bukan modal sempit untuk form utama).

**List:** Select tahun (default tahun berjalan); kolom nama paket, unit pengusul, jenis, metode, pagu, status; cari nama; Tambah; paginasi. Empty state jika belum ada paket tahun itu.

**Form:** lima fieldset A–E. A: tahun (dari filter, read-only di edit), unit pengusul, nama paket, jenis (Select), lokasi. **Tanpa** field cara terpisah. D: metode (Select), jenis kontrak, empat DatePicker. Final: semua kontrol disabled; tanpa Simpan/Kirim.

`plan_type=none`: Message nonaktif; tanpa mutasi.

## 7. Dampak usulan

Di `usulanRencanaItemPicklist` (`eprocUsulanService.ts`):

- **Sekarang:** `r.rencana_status = 'aktif'`
- **Baru:** `ri.rencana_item_status = 'dikirim'` (tetap filter `rencana_tipe = plan_type`)

Reserve/release saldo tidak berubah. Ikatan tetap `usulan.rencana_item_id`.

Transisi **Final** dari paket/pengadaan: tidak di spek ini. Saat ditambah nanti, writer di handler `paket` (Knex ke `rencana_item`), bukan `module('rencana')` dari Vue.

## 8. Tes

- Helper: kirim hanya draft; kunci final; hapus hanya draft; pagu terkunci bila saldo ≠ pagu.
- Picklist usulan: hanya `dikirim`.
- Gate `plan_type=none` tetap.

## 9. Bukan cakupan

- Menandai Final dari pengadaan / paket
- Approval matrix tipe `rencana`
- Impor E-RKAP
- Master unit / FK PIC ke `fw_users`
- Mengubah konsumsi saldo usulan selain filter picklist
- Drop `rencana_item_*` dari `fw_actions`

## 10. File yang disentuh (rencana implementasi)

- `docs/database/script/085_alter_rencana_item_rup_fields.sql` + RBAC action baru (boleh file `086_…` terpisah)
- `apps/mod/rencana/*` (handler, helpers, Vue, CSS, tes)
- `apps/mod/_shared/eprocUsulanService.ts` + tes picklist
- `docs/modules/rencana/SPEC.md` + CHANGELOG; catatan picklist di SPEC usulan
- Tech Spec §6.1 baris `rencana_item` (kolom baru)
