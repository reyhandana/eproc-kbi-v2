# SPEC: procurement-process-vendor

| Field | Nilai |
|-------|-------|
| Status | Implemented (MVP) |
| Plan | Cursor plan `procurement-process-vendor` |
| Requirement | Cerminan kertas kerja panitia untuk penyedia (own-data); FSD-5.1 interaksi tahap |

## Tujuan Modul

**Kertas kerja pengadaan sisi penyedia** untuk satu paket yang diikuti. Menampilkan timeline tahapan dan panel per tahap (own-data). Bidding (`penawaran_harga`) dan Masa Sanggah tertanam di modul ini dan memanggil `tahap` modul ini. Aanwijzing dan Beauty Contest tetap membuka modul proses tahap yang sudah ada. Penyedia **tidak** dapat membuka, menutup, melewati, atau menyisipkan tahap — hanya panitia di `procurement-process`.

Dibuka sebagai tab multi-instance (`onmenu=0`, `onview=panel`) lewat `useProcurementProcessVendor()` dari **Ikuti Tahapan** di `paket-saya` atau akses cepat `vendor-dashboard`.

## Flow

1. Penyedia di `paket-saya` → **Ikuti Tahapan** → `openProcurementProcessVendor({ paket_id, … })`.
2. Vue memanggil `proses_get` → header paket (tanpa HPS) + `tahap[]` yang tampil untuk vendor + `tahap_aktif_id`.
3. Timeline horizontal: status tahap; memilih tahap membuka panel ringkas.
4. Tahap `pending` / `skipped` terkunci (pesan; tanpa tombol kerja). Tahap `ongoing` / `closed` menampilkan ringkasan + pintasan ke modul kerja bila ada.
5. Tombol Kembali menutup tab dan kembali ke `from_module_id` (default `paket-pekerjaan`).

### Status / state

Status tahap dari `paket_tahap.paket_tahap_status`: `pending` | `ongoing` | `closed` | `skipped`. Modul ini **hanya baca** status; tidak mengubah lifecycle.

`can_act` = status ∈ (`ongoing`, `closed`) **dan** ada `module_kerja` di peta pintasan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib); uji boleh `vendor_id` eksplisit |
| `vendor` | Own-data: `vendor_id` dari `vendor_user`; `vendor_id` klien diabaikan |

Bukan `tim-pengadaan`.

## Requirement yang Dicakup

- Interaksi dinamis penyedia dengan tahapan paket (cerminan kertas kerja panitia)
- Own-data + peserta `tender_undangan`
- Tahap belum dibuka tidak bisa diaktifkan oleh penyedia

## Tabel DB

### Ditulis (milik modul ini)

Tidak ada — MVP hanya baca.

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket` | pengadaan | Header paket (tanpa HPS) |
| `paket_tahap` | pengadaan | Timeline status/jadwal |
| `md_tahap` | master | Nama/kode tahap |
| `md_metode` | master | Nama metode |
| `md_metode_tahap` | master | Flag `metode_tahap_tampil_vendor` |
| `tender_undangan` | tender | Assert peserta |
| `vendor_user` | vendor | Resolve `vendor_id` login |
| `beauty_contest_sesi` | beauty contest | Opsional: `sesi_id` milik penyedia untuk pintasan |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-pekerjaan` | pembuka | Tombol Ikuti Tahapan → composable shell |
| `dashboard-vendor` | pembuka | Akses cepat / composable |
| `procurement-process` | tetangga | Lifecycle tahap (buka/tutup) — hanya panitia |
| `stage-aanwijzing-process` | pintasan | Navigasi tab (bukan API lintas modul) |
| `stage-beauty-contest-process` | pintasan | Navigasi tab bila `sesi_id` ada |
| `paket-pekerjaan` | pintasan | Navigasi tab untuk tahap Bidding / Masa Sanggah (panel inline) |

Tidak boleh: impor handler `procurement-process`, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Pintu masuk modul | `developer`, `vendor` | 0 |
| `proses_get` | `proses` | `get` | Paket + tahapan own-data untuk kertas kerja | `developer`, `vendor` | 0 |

## Event / Notifikasi

Tidak ada (MVP baca-saja).

## Dependensi Helper `_shared`

- `eprocTenant` — tenant sesi
- `eprocVendorHelpers` — `resolveVendorId`, `isVendorOwnDataActor`
- `eprocMdHelpers` — `MD_TABLE`
- `fwUserFacingErrors` — `errValidate`

## Bukan Tanggung Jawab Modul Ini

- Buka/tutup/skip/sisip/kembali tahap (`procurement-process`)
- Form penawaran, chat BC, presensi penuh (modul tahap vendor)
- Daftar tender / Apply (`paket-pekerjaan` / `tender`)
- Panel tahap inline lama di `paket-pekerjaan` (tetap ada sampai gelombang migrasi berikutnya)
