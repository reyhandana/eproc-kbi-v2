# SPEC: contract-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-24-contract-list-view-edit.md` |
| Design | `docs/superpowers/specs/2026-10-24-contract-list-view-edit-design.md` |
| Requirement | `docs/requirement/contract_management.md` |

## Tujuan Modul

Form **setup / ubah meta** satu kontrak pelaksanaan sebagai tab penuh (rule 26). Tidak tampil di menu (`onmenu=0`, `onview=panel`). Dibuka dari daftar `contract` atau tombol Ubah di `contract-view` lewat `useContractEdit` (`payload.contract_id`, `mode=edit`).

Kontrak baru tidak dibuat di sini. Header lahir dari penutupan pengadaan. Form ini mengubah judul, jenis, unit, metode progres, metode pembayaran, PIC, mata uang, catatan pajak, dan periode. Nilai awal dan nilai berjalan ditampilkan, tidak ditulis: nilai awal adalah baseline, nilai berjalan berubah lewat addendum.

## Flow

1. Daftar atau profil memanggil `openContractEdit({ contract_id, contract_title })`.
2. `contract_get` mengisi form. `contract_unit_picklist` dan `contract_pic_picklist` mengisi pilihan.
3. **Simpan Draft** memvalidasi judul (dan urutan tanggal bila keduanya terisi), memanggil `contract_update_meta`, lalu tetap di form.
4. **Simpan & Lanjutkan** memvalidasi seluruh bagian, menyimpan, menutup tab, lalu membuka `contract-view`. Event `fw:contract-saved` (`open_detail: true`) membuat daftar memuat ulang dan membuka profil bila daftar sedang terpasang.
5. **Batal** menutup tab tanpa menyimpan.
6. Aktivasi (`draft` / `pending_approval` → `active`) tetap di daftar dan profil. Action `contract_activate` tetap terdaftar di modul ini dan memakai service yang sama.

### Status / state

Sama dengan header `contract`. Yang boleh diubah metanya: `draft`, `pending_approval`, `active`, `suspended`. Status lain menampilkan form terkunci.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Semua action |
| `tim-pengadaan` | Semua action, termasuk aktifkan |
| `contract-owner` | Baca + ubah meta + picklist unit dan PIC (hanya kontrak yang menjadi PIC-nya, lewat lingkup service) |

`vendor`, `executive`, dan `keu` tidak mendapat modul ini. Mereka membaca profil di `contract-view`.

## Requirement yang Dicakup

- Contract Management: setup meta pelaksanaan
- Form tab penuh rule 26 (bukan dialog)
- Addendum §11: `initial_value` dan `current_value` tidak diubah dari form ini

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `contract` | `contract_update_meta` mengubah judul, jenis, unit, PIC, metode, periode, mata uang, catatan pajak. `contract_activate` mengubah status menjadi `active` |
| `audit_log` | Jejak `update_meta` dan `activate` |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | header bersama | Isi form, termasuk nilai |
| `vendor` | vendor | Nama penyedia pada detail |
| `organisasi` | master organisasi | Nama unit + picklist |
| `fw_users` | framework | Nama PIC + picklist pengguna aktif |
| `fw_group_has_users` | framework | Lingkup PIC / staf di service |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | dibuka dari daftar | `useContractEdit` — bukan `module('contract')` |
| `contract-view` | dibuka dari tombol Ubah; setelah lanjutkan | `useContractEdit` / `useContractView` |
| Tabel domain | baca/tulis | Knex `_shared/eprocContractService` |

Tidak boleh: impor handler modul lain, `module('contract', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Lingkup penyedia / PIC | semua grup modul | 0 |
| `contract_get` | `contract` | `get` | Header untuk form | semua | 0 |
| `contract_update_meta` | `contract` | `update_meta` | Simpan meta header | semua | 1 |
| `contract_activate` | `contract` | `activate` | Jadikan `active` (service yang sama; tombol ada di daftar/profil) | `developer`, `tim-pengadaan` | 1 |
| `contract_unit_picklist` | `contract` | `unit_picklist` | Pilihan unit | semua | 0 |
| `contract_pic_picklist` | `contract` | `pic_picklist` | Pilihan penanggung jawab | semua | 0 |

Skrip: `docs/database/script/294_insert_contract-edit_module.sql` (belum dieksekusi).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Simpan draft atau lanjutkan | `fw:contract-saved` (`contract_id`, `contract_title`, `open_detail`) | Daftar `contract` memuat ulang; bila `open_detail`, daftar membuka profil |
| Jejak simpan | `audit_log` (`update_meta`) | Tab Riwayat di profil |

## Dependensi Helper `_shared`

- `eprocContractService.ts` — `dataList`, `contractGet`, `contractUpdateMeta`, `contractActivate`, `contractUnitPicklist`, `contractPicPicklist`
- `eprocContractHelpers.ts` — status boleh diubah

## Bukan Tanggung Jawab Modul Ini

- Daftar dan aktivasi dari menu daftar — `contract`
- Profil, dokumen, addendum, riwayat — `contract-view`
- Membuat header kontrak dan mengisi nilai awal — `contract-closure`
- Menggeser nilai berjalan — addendum di `contract-view`
- Milestone, tagihan, BAST, garansi, evaluasi — modul sibling
