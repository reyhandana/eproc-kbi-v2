# SPEC: vendor-dashboard

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |
| Menu | `003;BERANDA;ti ti-home/` (`sort_order` 8, skrip `424` lalu `435`) |
| Requirement | Beranda akun grup vendor (own-data) |

## Tujuan Modul

Beranda penyedia setelah login: kartu sapaan (greeting), kelengkapan profil, undangan, dokumen, kontrak milik sendiri, dan tautan ke modul portal. Bukan statistik agregat penyedia terdaftar — itu peran `dashboard-vendor` di menu pengadaan. UI tidak menampilkan switch sumber data demo.

## Flow

1. Login grup `vendor` membuka modul ini (`first_load_module`, `onview=tab-no-close`) setelah skrip `308`.
2. Vue memanggil `stats.summary` (atau `data.list`). Handler memaksa `vendor_id` akun login.
3. Lengkapi data membuka `vendor-profile-edit`. Tautan cepat: Profil, Kualifikasi, Paket Pekerjaan, Paket Saya. Baris paket membuka `procurement-process-vendor` bila ada `paket_id`.

### Status / state

Tidak ada status transaksi. Angka dibaca dari tabel milik modul lain.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh |
| `vendor` | Own-data |

## Requirement yang Dicakup

- Beranda portal penyedia di section menu `003;BERANDA` (skrip `435`; sebelumnya `005;Dashboard` / Portal Vendor).

## Tabel DB

### Ditulis (milik modul ini)

Tidak menulis.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor`, `vendor_user`, `vendor_detail`, `vendor_dokumen`, `vendor_riwayat` | vendor | Profil dan aktivitas sendiri |
| `tender_undangan`, `paket` | pengadaan | Undangan dan paket yang diikuti |
| kontrak terkait | kontrak | Kontrak milik penyedia, bila tabel ada |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-profile` / `paket-pekerjaan` / `paket-saya` | buka tab | `openModule` dari shell, bukan `module()` lintas modul |
| `vendor-profile-edit` | buka form | composable `useVendorProfileEdit` |
| `procurement-process-vendor` | buka kertas kerja | composable `useProcurementProcessVendor` |
| `dashboard-vendor` | terpisah | tidak dipindah; bukan beranda ini |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka beranda | `developer`, `vendor` | 0 |
| `stats_summary` | `stats` | `summary` | Ringkasan own-data | `developer`, `vendor` | 0 |

## Event / Notifikasi

Tidak mengirim notifikasi.

## Dependensi Helper `_shared`

- `eprocVendorService.vendorGet`, `evaluateKelengkapanFromVendorBundle` (mesin kelengkapan + katalog jenis, selaras `vendor-profile-edit`)
- `eprocVendorHelpers.resolveVendorId`, `requireVendorActor`, `fwUserFacingErrors`
- `eprocVendorListEnrichment.PAKET_PENGADAAN_BERJALAN` (hitungan tender aktif)

## Bukan Tanggung Jawab Modul Ini

- Statistik agregat penyedia terdaftar (`dashboard-vendor`).
- Mengubah profil atau mengikuti paket.
