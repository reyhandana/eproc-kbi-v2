# SPEC: vendor-agenda

| Field | Nilai |
|-------|-------|
| Status | Implementasi (SQL 367 & 369 menunggu eksekusi/konfirmasi user) |
| Plan | `docs/superpowers/plans/2026-10-27-paket-agenda-vendor-agenda.md` |
| Design | `docs/superpowers/specs/2026-10-27-paket-agenda-vendor-agenda-design.md` |
| Requirement | Kalender agenda baca-saja untuk penyedia (portal vendor) |

## Tujuan Modul

Memberi penyedia (vendor) kalender baca-saja berisi tahap dan kegiatan agenda dari paket yang mengundang penyedia tersebut (`tender_undangan`), sehingga penyedia tahu jadwal penting tanpa membuka paket satu per satu. Pengelolaan kegiatan dilakukan tim pengadaan di `paket-agenda`.

## Flow

1. Penyedia membuka kalender; FullCalendar mengirim rentang aktif ke `data_list`.
2. Handler resolve `vendor_id` dari user sesi (`ownVendorId`). Bila akun belum terhubung ke penyedia → pesan validasi ramah.
3. Handler memuat event tahap + kegiatan manual hanya untuk `paket_id` dari `tender_undangan` milik vendor itu (own-data, tenant sesi), lalu menandai semua event `editable: false`.
4. Klik event → dialog ringkas baca-saja (judul, paket, waktu, uraian).

Semua kegiatan manual pada paket yang diikuti penyedia tampil (tanpa flag sembunyi).

### Status / state

Tidak ada; modul read-only.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) — hanya `data_list` |
| `vendor` | Lihat agenda paket undangannya |

## Requirement yang Dicakup

- Visibilitas vendor: semua kegiatan manual pada paket undangan (design §1).
- Tidak ada mutasi oleh grup `vendor`.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| — | Tidak menulis tabel (read-only) |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket_agenda` | `paket-agenda` (DDL 367) | Kegiatan manual paket undangan |
| `paket_tahap` | `paket` | Tanggal/status tahap |
| `paket` | `paket` | Judul/kode paket, filter tenant |
| `md_tahap` | master data | Kode/nama tahap |
| `tender_undangan` | tender | Filter paket yang mengundang vendor (own-data) |
| tabel penyedia/vendor akun | vendor | Resolve `vendor_id` dari `user_id` (`ownVendorId`) |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-agenda` | Baca tabel bersama | Kegiatan manual dibuat di sana; di sini hanya `SELECT` `paket_agenda` lewat Knex handler sendiri |
| `paket-pekerjaan` | Tidak terhubung | Agenda tidak memanggil handler/Vue-nya |
| `paket-kalender` | Tidak terhubung | Gantt tahunan terpisah |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue. Vue hanya memanggil `module('vendor-agenda', …)`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Event kalender (tahap + manual) paket undangan vendor dalam rentang; param `range_start`, `range_end`, `keyword`; return array FcEvent non-editable | `developer`, `vendor` | 0 |

Registrasi: `docs/database/script/369_insert_vendor-agenda_module.sql`. Menu `016;Portal Vendor;ti ti-briefcase/` (diterapkan setelah skrip 365), `sort_order` 20. Tabel `paket_agenda` berasal dari `367_create_paket_agenda.sql`.

## Pengecualian UI

Halaman kalender flat, **bukan** list `DataTable`; pola chrome list-tabel rule 25/32 tidak berlaku. FullCalendar 5.11.5 dengan wrapper manual; komponen lokal `components/AgendaCalendar.vue` dan `components/AgendaEventDialog.vue` (duplikat tipis dari `paket-agenda`, tanpa impor lintas modul).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `eprocPaketAgendaHelpers.ts`: mapping event, `parseRange`, irisan rentang, `AGENDA_MSG`.
- `eprocTahapContext.ts` (`ownVendorId`, `tenantOf`), `eprocMdHelpers.ts`, `fwModuleHelpers.ts`, `fwUserFacingErrors.ts`.

## Bukan Tanggung Jawab Modul Ini

- Membuat/mengubah/menghapus kegiatan (→ `paket-agenda`).
- Mengubah jadwal atau status tahap.
- Menampilkan paket yang tidak mengundang penyedia.
- Notifikasi reminder, export iCal.
