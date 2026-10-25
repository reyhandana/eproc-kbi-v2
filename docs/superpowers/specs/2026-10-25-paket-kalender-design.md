# Design: Kalender pengadaan (`paket-kalender`)

| Field | Nilai |
|-------|-------|
| Tanggal | 2026-10-25 |
| Status | Disetujui |
| Plan | `docs/superpowers/plans/2026-10-25-paket-kalender.md` |
| Modul | `paket-kalender` |
| Menu | `011;Procurement;ti ti-building/` · `sort_order` 22 (setelah Laporan & Rekap) |

## 1. Keputusan

| Topik | Keputusan |
|-------|-----------|
| Bentuk | Satu paket = satu baris. Satu garis waktu, terbagi segmen warna per tahap, plus legenda |
| Sumbu | Satu tahun kalender. Kolom = minggu yang dimulai Senin dan beririsan dengan tahun itu |
| Isi batang | Jadwal rencana (`paket_tahap_mulai`–`paket_tahap_selesai`). Warna = identitas tahap. Belum mulai pudar, berjalan dan selesai solid, dilewati bergaris miring dengan warna tahap yang sama |
| Gambar | Komponen CSS sendiri di folder modul, menyalin pola `TahapGantt` di `procurement-paket-view` (kisi, batang absolut, garis hari ini, legenda). Tanpa library Gantt dan tanpa impor file modul lain |
| Data | Hanya baca. Paket tenant sesi berstatus `published` atau `berjalan` |
| Buka detail | Klik judul memakai `useProcReqView('paket-kalender')`. `paket_id` = `proc_req_id` |

## 2. Layar

Halaman daftar datar (bukan dialog, bukan DataTable). Pengecualian terhadap tabel lazy di rule 25 dicatat di SPEC modul: isi halaman adalah chart, bukan tabel baris.

Urutan:

1. Breadcrumb dari metadata `fw_modules` (rumah › Procurement › Kalender Pengadaan).
2. Judul dan subjudul dari `name` / `description`.
3. Filter: pemilih tahun (bawaan tahun berjalan), kolom cari (judul atau kode, Enter menerapkan), tombol muat ulang.
4. Kartu chart.

### Kisi

Scroll horizontal. Kolom kiri menempel:

| Kolom | Isi |
|-------|-----|
| No | Urutan tampilan |
| Paket | Judul (bisa diklik) dan kode di baris kedua |
| Metode | `md_metode.metode_nama` |
| Status | Label paket: Diumumkan / Berjalan, dari `STATUS_LABEL` di `apps/mod/_shared/eproc-paket/paketStatus.js` |

Sumbu kanan, dua baris header:

- Bulan, mengelompokkan kolom menurut bulan tanggal Senin minggu itu.
- Minggu. Label = tanggal Senin tanpa tahun (`6 Jan`), dari `formatDate(senin, 'DM3Y')` dengan tahun dibuang agar kolom tetap sempit.

Garis bantu vertikal satu per minggu. Garis merah “hari ini” hanya bila hari ini jatuh di dalam sumbu (tahun yang dipilih adalah tahun berjalan).

### Batang

Sumbu posisi = dari awal minggu pertama sampai akhir minggu terakhir (bukan dipaksa 1 Jan di tepi kiri, supaya garis minggu dan batang sejajar).

Bagian batang yang digambar = irisan `[mulai, selesai]` dengan `[1 Jan, 31 Des]` tahun terpilih, inklusif. Tahap di luar tahun tidak punya segmen. Hanya salah satu tanggal terisi → satu hari. `selesai` lebih awal dari `mulai` → dianggap satu hari pada `mulai`. Tanpa kedua tanggal → segmen tidak digambar (celah). Satu paket tanpa segmen sama sekali tetap tampil; jalur kanannya kosong dengan teks “Jadwal belum diisi”.

Warna tetap per `tahap_kode` di CSS modul (terbaca di tema terang dan gelap, teks batang putih):

| Kode | Warna |
|------|-------|
| `pengumuman` | biru |
| `aanwijzing` | sian |
| `kualifikasi`, `prakualifikasi`, `pascakualifikasi` | nila |
| `bidding`, `penawaran_harga` | amber |
| `beauty_contest` | magenta |
| `klarifikasi_negosiasi`, `negosiasi` | oranye |
| `evaluasi` | ungu |
| `penetapan_pemenang` | hijau |
| `masa_sanggah` | merah muda |
| `kontrak` | teal |
| `reverse_auction` | merah bata |
| kode lain | abu |

Ketebalan tampilan (bukan warna lain):

| `paket_tahap_status` | Tampilan |
|----------------------|----------|
| `pending` | pudar |
| `ongoing` | solid |
| `closed` | solid |
| `skipped` | garis miring, warna tahap tetap |

Tooltip segmen: nama tahap, rentang tanggal rencana, label status (Menunggu / Berjalan / Selesai / Dilewati).

Legenda di bawah chart: satu titik per `tahap_kode` yang muncul pada data termuat, urut `paket_tahap_urutan` minimum, label = `tahap_nama`. Ditambah “Hari ini” bila garis hari ini tampil, dan catatan “pudar = belum mulai”.

Kosong (tidak ada paket): keadaan kosong di dalam kartu. Galat muat halaman: `AppPageAlert`.

## 3. Data dan API

Tidak ada tabel baru, tidak ada tulis, tidak ada notifikasi.

| Action | option | action | Isi |
|--------|--------|--------|-----|
| `data_list` | `data` | `list` | Daftar kalender. `log = 0` |

Parameter `data`:

| Field | Aturan |
|-------|--------|
| `tahun` | Bilangan bulat 2000–2100. Kosong → tahun berjalan di server. Di luar rentang → `ERR_VALIDATE_422`, pesan untuk pengguna, tanpa nama tabel |
| `keyword` | Opsional. `ILIKE` pada `paket_judul` dan `paket_kode` |

Filter baris: `tenant_id` sesi, `paket_status IN ('published', 'berjalan')`. Tahun tidak menyembunyikan paket; tahun hanya memotong batang.

Isi tiap elemen larik:

```text
paket_id, paket_kode, paket_judul, paket_status, metode_nama,
tahapan[]: tahap_kode, tahap_nama, mulai, selesai, paket_tahap_status, urutan
```

Urutan paket: `mulai` paling awal di antara tahap yang punya tanggal, paket tanpa tanggal di bawah, lalu `paket_judul`. Tahapan di dalam paket menurut `urutan`.

Maksimum 200 paket menurut urutan itu. Handler mengembalikan `listResponse(rows, total, 1, 200)` dari `fwModuleHelpers`: `result` di body HTTP adalah larik (paling banyak 200), `total` adalah jumlah paket yang lolos filter. Vue memakai `unwrapList(res.result)` dan `res.total`. Bila `total` lebih besar dari panjang larik, halaman menampilkan “Menampilkan 200 dari {total} paket.”

Tabel dibaca:

| Tabel | Alasan |
|-------|--------|
| `paket` | Judul, kode, status, metode |
| `paket_tahap` | Jadwal rencana dan status tahap |
| `md_tahap` | Kode dan nama tahap |
| `md_metode` | Nama metode |

## 4. Menu dan hak akses

Registrasi `docs/database/script/310_insert_paket-kalender_module.sql` (idempoten, schema `DB_PG_SCHEMA`).

| Kolom | Nilai |
|-------|-------|
| `module_id` | `paket-kalender` |
| `module` | `PaketKalender` |
| `name` | Kalender Pengadaan |
| `description` | Jadwal paket yang sudah diumumkan dan sedang berjalan, per minggu. |
| `menu` | `011;Procurement;ti ti-building/` |
| `icon` | `ti ti-calendar-time` |
| `onmenu` | 1 |
| `onview` | `tabpanel` |
| `sort_order` | 22 |

Grup dengan modul + action `data_list`: `developer`, `tim-pengadaan`, `executive`, `admin-sistem`. Grant memakai `WHERE EXISTS` pada `fw_groups`.

## 5. Berkas

| Path | Peran |
|------|-------|
| `apps/mod/paket-kalender/paket-kalender.ts` | Handler tipis: authorize, validasi tahun, query |
| `apps/mod/paket-kalender/paket-kalender.vue` | Halaman: filter, muat `data_list`, buka detail, alert |
| `apps/mod/paket-kalender/paket-kalender.css` | Token `--drc-*`, kisi, palet tahap, legenda |
| `apps/mod/paket-kalender/components/PaketKalenderGantt.vue` | Chart murni dari props `tahun` + `items` |
| `apps/mod/paket-kalender/helpers.ts` | Minggu, irisan tanggal, kelas tampilan status |
| `apps/mod/paket-kalender/helpers.test.ts` | Tes murni |
| `docs/modules/paket-kalender/SPEC.md` | Spesifikasi modul |
| `docs/modules/paket-kalender/CHANGELOG.md` | Entri Added |

Komponen chart tidak memanggil API. Halaman tidak memanggil `module()` selain `paket-kalender`.

## 6. Tes

`helpers.test.ts`:

- Minggu 2026 mencakup 1 Jan dan 31 Des, tiap minggu mulai Senin, berurutan tanpa lubang.
- Irisan tahap memotong di 1 Jan dan 31 Des.
- Satu tanggal → satu hari. Akhir sebelum awal → satu hari pada awal.
- Kelas tampilan: pudar / solid / garis miring sesuai status.
- Kode tahap tak dikenal tetap dapat kelas warna cadangan.

## 7. Bukan cakupan

- Mengubah jadwal atau status.
- Status selain `published` dan `berjalan` (`evaluasi`, `selesai`, `draft`, dan lain-lain).
- Ekspor, filter metode, filter unit, paginasi bernomor.
- Mengubah `TahapGantt` di `procurement-paket-view`.

## 8. Self-review

- [x] Layar, sumbu tahun-minggu, dan perlakuan warna/status sesuai jawaban brainstorming
- [x] Sumber tanggal, filter status, menu, grup, dan batas 200 eksplisit
- [x] Tidak ada impor lintas modul; detail lewat composable shell
- [x] Daftar memakai `listResponse`: `result` larik, `total` di root body
