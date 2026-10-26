# Design: Agenda pengadaan & vendor (`paket-agenda`, `vendor-agenda`)

| Field | Nilai |
|-------|-------|
| Tanggal | 2026-10-27 |
| Status | Disetujui |
| Plan | `docs/superpowers/plans/2026-10-27-paket-agenda-vendor-agenda.md` |
| Modul | `paket-agenda`, `vendor-agenda` |
| Menu | `paket-agenda`: `011;Procurement;ti ti-building/`, `sort_order` 23 (setelah `paket-kalender`) · `vendor-agenda`: `015;Portal Vendor;ti ti-building-store/`, `sort_order` setelah `paket-pekerjaan` |

## 1. Keputusan

| Topik | Keputusan |
|-------|-----------|
| Unit event | **Campuran**: tahap otomatis dari `paket_tahap` + kegiatan manual di tabel `paket_agenda` |
| Mutasi | Hanya tim pengadaan di `paket-agenda`. `vendor-agenda` **read-only** |
| Visibilitas vendor | Semua kegiatan manual pada paket yang diikuti penyedia (`tender_undangan`); tanpa flag sembunyi |
| Cakupan paket (pengadaan) | Semua paket tenant yang punya tanggal tahap dan/atau baris agenda (bukan hanya published/berjalan) |
| UI kalender | FullCalendar: **month + timeGridWeek + timeGridDay + listWeek**, locale `id` |
| Arsitektur | Dua modul tipis terpisah; event digabung di handler masing-masing; tidak menduplikasi baris tahap |
| Relasi `paket-kalender` | Tetap Gantt tahunan terpisah; agenda = kalender event harian/mingguan |

## 2. Arsitektur & data

### Modul

| `module_id` | Folder | Peran |
|-------------|--------|-------|
| `paket-agenda` | `apps/mod/paket-agenda/` | Kalender + CRUD `paket_agenda` + baca tahap |
| `vendor-agenda` | `apps/mod/vendor-agenda/` | Kalender baca-saja; filter paket via `tender_undangan` |

Isolasi FW: Vue hanya `module(module_id_sendiri, …)`. Tidak impor handler/komponen dari folder modul tetangga. `paket-kalender` tidak diubah perilaku.

### Sumber event (gabungan di response `data_list`)

1. **Tahap** — baca `paket_tahap` + `md_tahap` + `paket`:
   - `start` / `end`: utamakan `paket_tahap_mulai` / `paket_tahap_selesai`; jika pasangan rencana kosong, fallback `paket_tahap_dibuka_pada` / `paket_tahap_ditutup_pada`.
   - Hanya satu ujung terisi → event **satu hari** pada tanggal itu.
   - Status `ongoing` tanpa tanggal tutup → `end` = **waktu server saat query** (bukan `range_end`).
   - Tanpa tanggal sama sekali (rencana dan realisasi kosong) → **bukan** event.
   - `extendedProps`: `source`, `paket_id`, `paket_tahap_id`, `tahap_kode`, `paket_judul`, `paket_kode` (bila ada).
   - `editable: false` di FullCalendar.

2. **Manual** — tabel domain baru `paket_agenda` (DDL di `docs/database/script/`, nomor berikutnya setelah skrip terakhir saat implementasi, contoh `367_create_paket_agenda.sql`):

| Kolom | Keterangan |
|-------|------------|
| `paket_agenda_id` | UUID PK |
| `tenant_id` | Tenant sesi |
| `paket_id` | Wajib, FK `paket` |
| `paket_tahap_id` | Opsional, FK `paket_tahap` (harus milik `paket_id` yang sama) |
| `paket_agenda_judul` | Wajib |
| `paket_agenda_uraian` | Nullable |
| `paket_agenda_mulai` | `timestamptz` wajib |
| `paket_agenda_selesai` | `timestamptz` wajib, ≥ mulai |
| `paket_agenda_all_day` | `boolean` default false |
| `paket_agenda_warna` | Hex opsional |
| audit | `created_by`, `updated_by`, `created_at`, `updated_at` (konvensi produk) |

`extendedProps.source = 'manual'`. Event manual `editable: true` hanya di UI `paket-agenda`.

### Bentuk event FullCalendar (kontrak response)

Setiap item di `result` (array):

```json
{
  "id": "tahap:<paket_tahap_id>" | "manual:<paket_agenda_id>",
  "title": "…",
  "start": "ISO-8601",
  "end": "ISO-8601",
  "allDay": false,
  "backgroundColor": "#…",
  "borderColor": "#…",
  "editable": false,
  "extendedProps": {
    "source": "tahap"|"manual",
    "paket_id": "…",
    "paket_judul": "…",
    "paket_tahap_id": "…|null",
    "tahap_kode": "…|null",
    "uraian": "…|null"
  }
}
```

Handler return **array** (bukan bungkus `{ result }` ekstra). Filter server: irisan dengan `[range_start, range_end]` yang dikirim FullCalendar `datesSet`.

## 3. Layar & interaksi

Halaman flat (`*-page`), bukan shell `drc-shell` / list `DataTable`. Pengecualian rule 25 (bukan list-tabel) dicatat di SPEC modul.

Urutan umum:

1. Breadcrumb + judul/subjudul dari `fw_modules`.
2. Filter: kata kunci (judul paket / judul kegiatan); tombol muat ulang. (Opsional v1: Select paket — boleh ditunda bila keyword cukup.)
3. Kartu kalender FullCalendar.

### `paket-agenda`

| Aksi | Perilaku |
|------|----------|
| Ganti view / navigasi tanggal | `data_list` dengan range aktif |
| Klik event tahap | Buka detail paket lewat composable shell yang sudah ada (`useProcReqView` / pola setara proyek) |
| Klik slot kosong / tombol Tambah | Dialog form kegiatan → `agenda_insert` |
| Klik event manual | Dialog ubah/hapus → `agenda_update` / `agenda_delete` |
| Drag / resize event manual | `agenda_update` waktu; tahap diabaikan (non-editable) |

Dialog: `AppModalDialog` / `AppFormDialog` — field: paket (Select + picklist), judul, uraian, mulai/selesai, all-day, tahap opsional, warna opsional.

### `vendor-agenda`

- Hanya `data_list`; tidak ada action mutasi di RBAC.
- Klik event → dialog ringkas baca-saja (judul, paket, waktu, uraian). Navigasi ke `paket-pekerjaan-view` boleh jika composable/pola sudah ada tanpa melanggar isolasi Vue.

### Dependensi UI

Di `apps/web`: `@fullcalendar/core`, `@fullcalendar/vue3`, plugins `daygrid`, `timegrid`, `list`, `interaction`. Target **FullCalendar 5** sesuai permintaan; jika peer dependency Vue 3 memaksa major yang lebih baru dengan API mirip, SPEC mencatat versi terpasang dan perilaku tetap sama.

Komponen lokal per modul (v1 boleh duplikat tipis):

- `components/AgendaCalendar.vue`
- `components/AgendaEventDialog.vue`

Extract ke `_shared` hanya jika presentasi benar-benar netral dan dipakai ≥2 modul setelah keduanya jalan.

## 4. API & RBAC

### `paket-agenda`

| action_id | option | action | log | Group |
|-----------|--------|--------|-----|-------|
| `data_list` | `data` | `list` | 0 | `developer`, `tim-pengadaan`, `executive`, `admin-sistem` |
| `agenda_get` | `agenda` | `get` | 0 | `developer`, `tim-pengadaan` |
| `agenda_insert` | `agenda` | `insert` | 1 | `developer`, `tim-pengadaan` |
| `agenda_update` | `agenda` | `update` | 1 | `developer`, `tim-pengadaan` |
| `agenda_delete` | `agenda` | `delete` | 1 | `developer`, `tim-pengadaan` |
| `paket_picklist` | `paket` | `picklist` | 0 | `developer`, `tim-pengadaan` |

`executive` / `admin-sistem`: hanya `data_list` (grant action selektif di SQL).

### `vendor-agenda`

| action_id | option | action | log | Group |
|-----------|--------|--------|-----|-------|
| `data_list` | `data` | `list` | 0 | `developer`, `vendor` |

Handler vendor: resolve `vendor_id` dari user sesi; join `tender_undangan` (dan/atau pola own-data yang sama dengan `paket-pekerjaan`). Tolak akses data paket lain.

Validasi mutasi (pengadaan): judul non-kosong; `selesai` ≥ `mulai`; `paket_id` tenant; `paket_tahap_id` (jika diisi) milik paket itu. Pesan via `errValidate` / `FW_MSG`; UI `formatUserFacingError` + `AppPageAlert` untuk gagal muat halaman.

## 5. Warna & tampilan event

- **Tahap**: palette per `tahap_kode` selaras spirit `paket-kalender` (biru pengumuman, sian aanwijzing, dll.) — helper lokal atau salin konstanta warna (bukan impor file `paket-kalender`).
- **Manual**: `paket_agenda_warna` jika ada; default token accent primer.
- Judul tampilan tahap: `{tahap_nama} · {paket_judul}` (dipotong bila terlalu panjang di month view).

## 6. Uji

- Helper murni: map baris tahap/agenda → event FC; irisan range; aturan all-day; id prefix `tahap:` / `manual:`.
- Validasi field kegiatan (judul, rentang tanggal) bila ada `form-rules` / helpers.

## 7. Skrip & dokumentasi modul

1. DDL `paket_agenda` di `docs/database/script/` (nomor setelah skrip terakhir, mis. `367_create_paket_agenda.sql`).
2. Registrasi RBAC: `…_insert_paket-agenda_module.sql`, `…_insert_vendor-agenda_module.sql` — selalu grant penuh ke `developer`.
3. `docs/modules/paket-agenda/SPEC.md` + `CHANGELOG.md`
4. `docs/modules/vendor-agenda/SPEC.md` + `CHANGELOG.md`

Eksekusi SQL ke DB target hanya setelah konfirmasi user (rule 23).

## 8. Bukan tanggung jawab (v1)

- Mengubah jadwal atau status `paket_tahap`
- Flag “tampil ke penyedia” / kegiatan internal-only
- Kegiatan tanpa `paket_id`
- Notifikasi reminder, export iCal, sync Google Calendar
- Mengganti atau menghapus `paket-kalender`
- CRUD kegiatan oleh grup `vendor`

## 9. Ringkasan alur implementasi (setelah plan)

1. DDL + registrasi modul/RBAC (file SQL).
2. Helper event + tes.
3. Handler + Vue `paket-agenda` + FullCalendar deps.
4. Handler + Vue `vendor-agenda` (read path).
5. SPEC/CHANGELOG per modul; verifikasi isolasi / lint modul.
