# SPEC: paket-agenda

| Field | Nilai |
|-------|-------|
| Status | Implementasi (SQL 367–368 menunggu eksekusi/konfirmasi user) |
| Plan | `docs/superpowers/plans/2026-10-27-paket-agenda-vendor-agenda.md` |
| Design | `docs/superpowers/specs/2026-10-27-paket-agenda-vendor-agenda-design.md` |
| Requirement | Kalender agenda pengadaan harian/mingguan (tahap otomatis + kegiatan manual) |

## Tujuan Modul

Memberi tim pengadaan satu kalender (FullCalendar: bulan, minggu, hari, daftar) yang menggabungkan jadwal tahap paket (`paket_tahap`, otomatis, hanya baca) dengan kegiatan manual per paket (`paket_agenda`, CRUD). Berbeda dari `paket-kalender` (Gantt tahunan), modul ini fokus pada event harian/mingguan.

Cakupan: semua paket tenant yang punya tanggal tahap dan/atau baris agenda (bukan hanya paket published/berjalan).

## Flow

1. Pengguna membuka kalender; FullCalendar mengirim rentang aktif (`datesSet`) ke `data_list`.
2. Handler menggabungkan event tahap (`tahap:<paket_tahap_id>`) + event manual (`manual:<paket_agenda_id>`), disaring irisan rentang dan kata kunci.
3. Klik event tahap → buka detail paket lewat composable shell `useProcReqView`.
4. Tombol Tambah / klik slot kosong → dialog → `agenda_insert`. Klik event manual → dialog ubah/hapus → `agenda_update` / `agenda_delete`. Drag/resize event manual → `agenda_update` (waktu). Event tahap non-editable.

Aturan tanggal tahap: pakai `paket_tahap_mulai`/`selesai`; fallback `dibuka_pada`/`ditutup_pada`; satu ujung saja → event satu hari; `ongoing` tanpa tutup → akhir = waktu server; tanpa tanggal → bukan event.

### Status / state

Tidak ada status; kegiatan manual hanya dibuat → diubah → dihapus.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Akses penuh: lihat kalender + CRUD kegiatan + picklist paket |
| `executive` | Hanya `data_list` (lihat kalender) |
| `admin-sistem` | Hanya `data_list` (lihat kalender) |

## Requirement yang Dicakup

- Agenda campuran tahap otomatis + kegiatan manual (design §1–2).
- CRUD kegiatan hanya oleh tim pengadaan; tidak mengubah `paket_tahap`.

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `paket_agenda` | Kegiatan manual per paket: judul, uraian, mulai/selesai (`timestamptz`, selesai ≥ mulai), `all_day`, `warna`, `paket_tahap_id` opsional, audit. DDL: `docs/database/script/367_create_paket_agenda.sql` |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `paket` | `paket` | Judul/kode paket, validasi `paket_id` milik tenant |
| `paket_tahap` | `paket` | Tanggal & status tahap untuk event otomatis; validasi tahap milik paket |
| `md_tahap` | master data | `tahap_kode` / `tahap_nama` untuk judul dan warna |
| `fw_users` | framework | FK audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-kalender` | Tidak terhubung | Gantt tahunan tetap terpisah; perilaku tidak diubah; tidak ada impor |
| `vendor-agenda` | Tabel bersama | Membaca `paket_agenda` yang sama lewat handler sendiri (read-only) |
| `paket-pekerjaan` | Tidak terhubung | Portal vendor; agenda vendor lewat `vendor-agenda` |

Tidak boleh: impor `{module_id}.ts` lain, `module('modul-lain', …)` dari Vue. Vue hanya memanggil `module('paket-agenda', …)`.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Event kalender (tahap + manual) dalam rentang; param `range_start`, `range_end`, `keyword`; return array FcEvent | `developer`, `tim-pengadaan`, `executive`, `admin-sistem` | 0 |
| `agenda_get` | `agenda` | `get` | Detail satu kegiatan manual (`paket_agenda_id`) | `developer`, `tim-pengadaan` | 0 |
| `agenda_insert` | `agenda` | `insert` | Tambah kegiatan manual | `developer`, `tim-pengadaan` | 1 |
| `agenda_update` | `agenda` | `update` | Ubah kegiatan manual | `developer`, `tim-pengadaan` | 1 |
| `agenda_delete` | `agenda` | `delete` | Hapus kegiatan manual | `developer`, `tim-pengadaan` | 1 |
| `paket_picklist` | `paket` | `picklist` | Pilihan paket tenant (maks. 50, filter kata kunci) untuk form | `developer`, `tim-pengadaan` | 0 |

Registrasi: `docs/database/script/368_insert_paket-agenda_module.sql`. Menu `011;Procurement;ti ti-building/`, `sort_order` 23 (setelah `paket-kalender`).

Kontrak event: `id` berprefiks `tahap:` / `manual:`; `extendedProps.source`, `paket_id`, `paket_judul`, `paket_tahap_id`, `tahap_kode`, `uraian`. Validasi mutasi: judul wajib, `selesai` ≥ `mulai`, `paket_id` milik tenant, `paket_tahap_id` milik paket itu.

## Pengecualian UI

Halaman kalender flat (`*-page`), **bukan** list `DataTable` dan bukan shell `drc-shell`; karena itu pola chrome list-tabel rule 25/32 tidak berlaku. Dependensi web: FullCalendar 5.11.5 (`core`, `daygrid`, `timegrid`, `list`, `interaction`) dengan wrapper manual (bukan `@fullcalendar/vue3`). Komponen lokal: `components/AgendaCalendar.vue`, `components/AgendaEventDialog.vue`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada (reminder bukan lingkup v1) |

## Dependensi Helper `_shared`

- `eprocPaketAgendaHelpers.ts` (+ tes): mapping tahap/manual → event, irisan rentang, `parseRange`, `validateAgendaFields`, `AGENDA_MSG`.
- `eprocTahapContext.ts` (`tenantOf`), `eprocMdHelpers.ts` (`MD_TABLE`), `fwModuleHelpers.ts` (`applyKeywordIlike`), `fwUserFacingErrors.ts`.

## Bukan Tanggung Jawab Modul Ini

- Mengubah jadwal/status `paket_tahap`.
- Flag "tampil ke penyedia" / kegiatan internal-only.
- Kegiatan tanpa `paket_id`.
- Reminder, export iCal, sync Google Calendar.
- Mengganti/menghapus `paket-kalender`.
- Tampilan untuk penyedia (→ `vendor-agenda`).
