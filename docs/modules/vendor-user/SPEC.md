# SPEC: vendor-user

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Modul admin pairing user ↔ vendor (junction `vendor_user`) |
| Requirement | Tech Spec §6.2.1 (fw_users + vendor_user); FSD-9.1 identitas penyedia |

## Tujuan Modul

Modul admin untuk **memasangkan** akun `fw_users` dengan badan usaha `vendor` lewat tabel penghubung `vendor_user`. Satu user boleh multi-vendor dan satu vendor boleh multi-user (UNIQUE `(vendor_id, user_id)`).

Modul ini melengkapi tab PIC di `vendor-edit` (yang membuat akun baru per vendor): di sini admin dapat **tautkan user existing** atau **buat akun baru**, serta mengubah peran/utama dan melepas pasangan tanpa menonaktifkan akun (user bisa masih terhubung ke vendor lain).

Own-data login penyedia (`resolveVendorId`) **tidak** diubah di modul ini — tetap satu vendor aktif (baris tertua) sampai ada fitur switcher terpisah.

## Flow

1. Admin membuka daftar pasangan (filter vendor / user / peran / kata kunci).
2. **Tambah — tautkan:** pilih vendor + user existing → pastikan grup `vendor` → insert `vendor_user` (peran `pic`|`staff`, flag utama).
3. **Tambah — buat akun:** pilih vendor + isi username/password/nama → transaksi `fw_users` + grup `vendor` + `vendor_user`.
4. **Ubah:** peran dan/atau `vendor_user_utama` (satu utama per vendor bila diset true).
5. **Lepas:** hapus baris junction saja; promosi utama bila perlu. Pasangan terakhir **boleh** dilepas (admin); UI memperingatkan bila penyedia non-`draft` akan sementara tanpa akun terhubung. Batas minimal satu PIC tetap di tab PIC `vendor-edit` (`vendorPicDelete`).

### Status / state

Tidak ada status dokumen terpisah. `vendor.vendor_status` dipakai hanya untuk teks peringatan UI saat lepas pasangan terakhir.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `admin-master-data` | CRUD pasangan + picklist |
| `tim-pengadaan` | CRUD pasangan + picklist |

## Requirement yang Dicakup

- Tech Spec §6.2.1 — penghubung `vendor_user`
- FSD-9.1 — identitas login penyedia lewat `fw_users` + pairing

## Tabel DB

### Ditulis (milik domain vendor; dikelola di sini)

| Tabel | Fungsi |
|-------|--------|
| `vendor_user` | Junction vendor ↔ user |
| `fw_users` | Hanya saat mode buat akun baru |
| `fw_group_has_users` | Pastikan membership grup `vendor` |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor` | `vendor` | Nama/kode/status; filter picklist |
| `fw_users` | framework | Tampil username/nama; picklist tautkan |
| `fw_groups` | framework | Cek grup `vendor` ada |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor` / `vendor-edit` | baca/tulis tabel bersama | Knex ke `vendor` / `vendor_user`; PIC tetap di `vendor-edit` |
| `tender` / `bidding` / dll. | dibaca | Resolve own-data lewat `vendor_user` di handler mereka |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | data | list | Daftar pasangan + summary | developer, admin-master-data, tim-pengadaan | 0 |
| `data_get` | data | get | Detail satu pasangan | sama | 0 |
| `data_insert` | data | insert | Tautkan atau buat akun + pasangan | sama | 1 |
| `data_update` | data | update | Ubah peran / utama | sama | 1 |
| `data_delete` | data | delete | Lepas pasangan | sama | 1 |
| `vendor_picklist` | vendor | picklist | Cari vendor tenant | sama | 0 |
| `user_picklist` | user | picklist | Cari user untuk tautkan | sama | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada di v0.1 |

## Dependensi Helper `_shared`

- `eprocTenant` — `resolveTenantId`
- `eprocAudit` — jejak audit
- `eprocVendorHelpers` — `requireText` / `requireUuid` / `VENDOR_MSG` (pesan password/duplikat)
- `fwModuleHelpers` — `listResponse`, keyword
- `fwUserId` — `generateUniqueFwUserId`
- `fwUserFacingErrors` — `errValidate`

## Bukan Tanggung Jawab Modul Ini

- Switcher vendor aktif saat login / ubah `resolveVendorId`
- Registrasi mandiri portal / verifikasi / blacklist (modul `vendor`)
- Form entry bertab profil penyedia (modul `vendor-edit`)
