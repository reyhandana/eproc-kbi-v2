# Changelog: request-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — dialog item wajib jumlah

### Changed
- Dialog tambah/ubah item (`ItemRincianDialog`): tombol Simpan nonaktif bila jumlah belum diisi (> 0); `validateItemRincian` selaras.

## 2026-10-28 — hapus aktor keu/kepatuhan

### Removed

- Aktor baca `keu` dan `kepatuhan` (grup dihapus, skrip `421`).

## 2026-10-28 — kelengkapan daftar kebutuhan = harga satuan

### Fixed
- Checklist **Daftar kebutuhan** hanya lengkap bila tiap baris punya **harga satuan** (selaras validasi ajukan). Sebelumnya 100% tanpa harga → ajukan gagal.

### Changed
- Label kelengkapan: `Daftar kebutuhan (nama, satuan, jumlah, harga)`.

## 2026-10-28 — pesan isian wajib + daftar field

### Changed
- `validateForSave` memakai `formatRequiredFieldsMessage` — contoh: `Lengkapi isian yang wajib: Unit Pemohon, Pagu.`
- Mode lanjut mendaftar semua isian kosong dari `evaluateForm` (bukan satu field per toast).

## 2026-10-28 — pemisahan login vs Unit Pemohon (`pengusul_*`)

### Changed
- Kolom login: `user_jabatan_id` / `user_id` / `jabatan_*` / `organisasi_*` ← penempatan aktif.
- Picklist Unit Pemohon → `pengusul_organisasi_id` / `pengusul_organisasi_nama` (skrip `390`).
- Form edit memuat ulang Unit Pemohon dari `pengusul_*` (fallback `organisasi_*` data lama).

## 2026-10-28 — stempel request Unit Pemohon vs jabatan login

### Changed
- (Diganti entri di atas) sempat memakai `organisasi_*` untuk picklist; kini dipisah ke `pengusul_*`.

## 2026-10-28 — Unit Pemohon = organisasi hierarki

### Changed
- **Unit Pemohon** menampilkan **nama organisasi** saja di jalur `organisasi_kode` (self → akar); `option-value=organisasi_id`.
- Jabatan tidak ditampilkan di pilihan; stempel jabatan tetap dari penempatan login.

## 2026-10-28 — Unit Pemohon jalur hierarki ke Dirut

### Changed
- **Unit Pemohon** memakai jalur hierarki (`user_jabatan_list` + `flag=hierarchy`).
- Rule actor `33_addon_aktor-struktur-instansi-jabatan`: flag `hierarchy` pada picklist jabatan/organisasi.

## 2026-10-28 — Unit Pemohon = penempatan jabatan

### Changed
- **Unit Pemohon** memakai Select penempatan jabatan (`user_jabatan_list` di modul `request-edit`), membawa `user_id`, `organisasi_id`, `user_jabatan_id`, `jabatan_id`, `jabatan_nama`, `organisasi_nama`.
- Simpan stempel snapshot historis ke tabel `request` (skrip `388_alter_request_work_context_snapshot.sql`).
- `useRequestWorkContext` memanggil `user_jabatan`/`list` dengan benar; form-rules menilai `jabatan_id`.

## 2026-10-28 — konteks user_jabatan_id

### Changed
- Semua panggilan API bisnis menyertakan `user_jabatan_id` lewat `useRequestWorkContext` (selaras modul `request`).
- Picklist jabatan dimuat lewat action `user_jabatan_list`.

## 2026-10-28 — picklist RUP longgar

### Changed
- Picklist paket RUP menerima status **`draft` atau `disetujui`** (approval RUP tidak wajib).

## 2026-10-25 — item mengikuti subkategori

### Changed
- Pilihan master item menampilkan nomor dan jalur kelompok, disaring menurut kategori kebutuhan yang cocok dengan jenis pengadaan.
- Dialog tambah item baru: pilih kelompok induk; jenis mengikuti kategori atau kelompok.

## 2026-10-21 — calon vendor lewat dialog

### Changed
- Daftar calon vendor: tabel tampilan; tambah/ubah lewat `CalonVendorDialog` (pilih vendor terdaftar atau isi baru).

## 2026-10-21 — preferensi pengadaan (opsional)

### Added
- Kartu **Preferensi Pengadaan**: usulan metode, flag calon vendor, daftar calon vendor (terdaftar dari master / baru), estimasi harga, quotation, alasan.
- Skrip `200_alter_request_vendor_preferensi.sql` — flag `request_punya_calon_vendor` + kolom usulan di `request_vendor`.

### Changed
- Simpan/muat `metode_id` + sync `vendors` lewat `request_insert` / `request_update`.

## 2026-10-21 — sumber anggaran teks bebas

### Changed
- **Sumber Anggaran**: Select CAPEX/OPEX diganti `InputText` bebas (placeholder seperti plan, mis. RKAP 2026).
- Autofill dari RUP memakai `plan_item_sumber_anggaran` (bukan memetakan `plan_item_kategori` capex/opex).

## 2026-10-21 — daftar kebutuhan (tabel + dialog)

### Changed
- **Daftar Kebutuhan**: tabel tampilan saja (nama, qty, satuan, estimasi, subtotal, aksi ubah/hapus); tambah/ubah lewat `ItemRincianDialog` (pilih master atau isi manual).

## 2026-10-21 — daftar kebutuhan

### Added
- Kartu **Daftar Kebutuhan** setelah Anggaran: rincian barang/jasa + estimasi biaya; backend satu `request_lingkup` implisit "Kebutuhan".

### Changed
- UI ruang lingkup diganti daftar datar; backend tetap satu `request_lingkup` implisit bernama "Kebutuhan".

## 2026-10-21 — HPS disembunyikan di UI PR

### Removed
- Tampilkan HPS di form Anggaran, ringkasan, total lingkup, daftar, dan detail; validasi HPS di `form-rules`.
- Kolom `request_hps` tetap di DB dan tetap dihitung/disimpan di server dari rincian.

## 2026-10-21 — lampiran pendukung (dropzone)

### Changed
- Kartu **Lampiran Pendukung**: zona seret/klik unggah (PDF/JPG/PNG), daftar berkas, catatan wajib sebelum pengajuan; dialog metadata dokumen diganti unggah langsung.

## 2026-10-21 — hapus kartu Jadwal & Pelaksanaan

### Removed
- Kartu Jadwal & Pelaksanaan (target mulai/selesai pengadaan) dari form edit dan detail view.
- Bagian `jadwal` dari `form-rules` (kelengkapan kembali 10 field).

## 2026-10-21 — kategori kebutuhan = opsi paket

### Changed
- **Kategori Kebutuhan** memakai daftar tetap sama paket pengadaan (`EPROC_KATEGORI_OPTIONS` di `_shared`: Barang, Jasa Lainnya, Pekerjaan Konstruksi, Jasa Konsultansi), disimpan di `request_kategori` — bukan lagi picklist `md_jenis_pengadaan`.

## 2026-10-21 — field Informasi Request

### Added
- Isian Informasi Request: Kategori Kebutuhan, Tanggal Dibutuhkan, Prioritas, Lokasi Penggunaan, Justifikasi / Alasan Permintaan.
- Kolom `request_prioritas`, `request_tanggal_dibutuhkan` (skrip `197_alter_request_prioritas_tanggal_dibutuhkan.sql`).

### Changed
- Lokasi dipindah ke Informasi (label Lokasi Penggunaan); justifikasi ikut disimpan dari form.
- `form-rules`: Simpan & Lanjutkan wajib kategori, tanggal dibutuhkan, dan justifikasi.

## 2026-10-19 — jadwal pengadaan & dokumen upload

### Added
- Tanggal target mulai/selesai pengadaan (`request_detail`; skrip `191`).
- Dokumen pendukung: metadata nomor/tanggal/publik + unggah berkas (`request_file_upload`, skrip `192`–`193`); dialog `RequestDokumenDialog`.

### Changed
- Klasifikasi pengadaan disembunyikan (`jenis`/`metode` null di PR).
- Kartu Lampiran → Dokumen Pendukung (tabel + `AppFormDialog`/`AppFileDropzone`).

## 2026-10-19 — penyederhanaan form PR

### Removed
- Select paket RUP disetujui: PR mandiri menuju alur procurement request (tanpa `plan_item_id` di form).

### Added
- Action `request_nomor_preview`: preview nomor PR read-only di form create (skrip `190_request_nomor_preview_action.sql`).

### Changed
- Nomor request selalu read-only; create memakai preview API, insert tetap generate server (`nextRequestNomor`).
- Field dihapus dari UI: Pemohon/PIC, Kategori, Kode Anggaran, Jenis Kontrak, PIC Teknis, TKDN, Cara Pembayaran.
- Sumber Anggaran: Select CAPEX/OPEX; autofill RUP dari `plan_item_kategori` capex/opex.
- Kelengkapan form (`form-rules`): 11 field (bukan 14).

## 2026-10-15 — input item lewat dialog

### Changed
- Tabel rincian kebutuhan di dialog ruang lingkup hanya tampilan: "Tambah baris" dan ikon Ubah membuka dialog rincian (`ItemRincianDialog`, AppFormDialog); baris masuk ke tabel setelah Simpan. Validasi `validateItemRincian` (nama wajib; jumlah dan harga angka ≥ 0 bila diisi — jumlah kosong boleh pada draf). Ruang lingkup baru tidak lagi diawali satu baris kosong. Mode Lumpsum tidak berubah.

## 2026-10-15 — tambah master item dari form

### Added
- Action `data_item_insert`: dialog "Tambah item baru" (AppFormDialog) dari pilihan Barang/Jasa menyimpan item ke master item lalu langsung memilihnya pada baris. Kode terisi otomatis dari nama, harus unik per tenant. Hak diberikan ke grup yang sudah punya `data_item_picklist` (skrip `183_item_insert_dari_form_transaksi.sql`). Logika: `_shared/eprocMdItemService.ts` (`insertMdItem`).

## 2026-10-15 — master item + spesifikasi rincian

### Added
- Action `data_item_picklist` (picklist `md_item` aktif).
- Dialog ruang lingkup: Select master item + kolom spesifikasi; payload `item_id` dan `request_lingkup_item_spesifikasi` (skrip `187`).

### Changed
- Harga satuan rincian tetap dapat diedit setelah pilih master.
- Select master item: muat ulang picklist saat dropdown dibuka + cari lewat API (`@filter` → `item_picklist` + keyword).

## 2026-09-30 — picklist RUP disetujui + modal lingkup

### Fixed
- Action picklist `request_plan_item_picklist` (skrip `133`): rename dari `request_rencana_item_picklist` / `usulan_rencana_item_picklist` agar Select RUP tidak 403/kosong.
- Picklist menyelaraskan paket `menunggu_approval` dengan keputusan approval sebelum filter `disetujui`; label nama + kode + tahun + saldo.
- Galat muat picklist tampil di form; daftar kosong memakai hint "Belum ada paket RUP yang sudah disetujui."
- Modal tambah/ubah ruang lingkup: tabel rincian (bukan kartu per baris); qty dan harga satuan diikat ke `items[index]` + `draftCalcRev` supaya subtotal baris dan total lingkup ter-update saat angka berubah. `normalizeLingkupItemNumbers` saat clone.

### Changed
- Dialog lingkup: tabel rincian `size="form"` tanpa maximize; kontrol `size="small"`; harga satuan `InputGroup` Rp.

### Notes
- Form lumpsum inline masih memakai DataTable editor (qty rawan bug yang sama) — follow-up.

## 2026-09-30 — standar UI baru (rule 25)

### Changed
- Form satu tab penuh bertampilan standar: kartu bagian (Informasi Request, Klasifikasi Pengadaan, Anggaran, Jadwal & Pelaksanaan, Justifikasi Penunjukan bila metode penunjukan, Lingkup & Rincian, Lampiran) + panel kanan Ringkasan dan Kelengkapan (maks. 90%).
- Stepper wizard dihapus. Footer: Batal, Simpan Draft (tetap di form), Simpan & Lanjutkan (validasi, tutup form, buka detail). Ajukan dipindah ke detail (Proses Lanjutan).
- Nomor request boleh dikosongkan (otomatis).

### Added
- `form-rules.ts` (`evaluateForm`, `validateForSave`) + tes.

## 2026-09-30 — prefill dari detail RUP

### Added
- Form baru menerima `payload.plan_item_id` (dari detail RUP): paket RUP langsung terpilih dan field yang cocok terisi otomatis.

## 2026-09-10 — Rename usulan-edit → request-edit

### Changed

- `module_id` / folder: `usulan-edit` → `request-edit` (skrip `116`); composable `useRequestEdit`.

## 2026-09-08 — picklist RUP + autofill

### Changed

- Label picklist **Plan Umum Pengadaan**; memilih paket mengisi nama kegiatan, uraian, jenis, metode, lokasi, sumber/kode/pagu, PIC, jenis kontrak, dan target pelaksanaan bila data plan terisi.

## 2026-09-08 — picklist unit kerja

### Added

- Select unit kerja dari `organisasi` (`request_organisasi_picklist`); simpan `organisasi_id` + snapshot `unit_id`.

## 2026-09-08 — picklist RUP dikirim

### Changed
- Picklist item plan hanya status `dikirim`.

## 2026-09-08 — tanpa tim & penyedia

### Removed

- Langkah wizard Tim & penyedia. Alur: Identitas → Lingkup → Lampiran → Tinjau.

## 2026-09-08 — metode opsional

### Changed

- Metode pengadaan tidak wajib di wizard; label request. Dikunci di modul `paket`.

## 2026-09-08 — lumpsum 1 lingkup 1 baris

### Changed

- Jenis kontrak Lumpsum: langkah Lingkup jadi form langsung (1 lingkup, 1 baris). Ganti ke Lumpsum menghapus rincian lama setelah konfirmasi.

## 2026-09-08 — identitas & anggaran satu langkah

### Added

- Field identitas pengajuan (nomor, tanggal, unit, PIC, nama kegiatan, jenis/kategori, metode, sumber/kode/pagu, HPS, lokasi, target, jangka waktu, jenis kontrak, cara pembayaran, TKDN, PIC teknis).
- Picklist jenis pengadaan lokal.

### Changed

- Langkah Identitas dan Metode & anggaran digabung jadi satu tab.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-08 — multi ruang lingkup

### Added

- Kartu ruang lingkup + tabel rincian kebutuhan (qty, satuan, harga satuan, subtotal).
- Total HPS/OE dihitung dari rincian (bukan input manual).

### Changed

- Langkah Lingkup: daftar ruang lingkup (nama, cuplikan uraian, jumlah rincian, subtotal); tambah/ubah lewat `AppModalDialog` (nama, uraian, tabel rincian).

## 2026-09-08 — v0.1

### Added

- Modul wizard buat/ubah request (`onmenu=0`, `onview=modal`).
- Handler + UI langkah: identitas, metode & anggaran, lingkup, lampiran, tim & penyedia, tinjau.
- Registrasi RBAC `docs/database/script/080_insert_request-edit_request-view_modules.sql`.
- Composable `useRequestEdit` (dibuka dari `request` / `request-view`).

### Changed

- `onview` diganti `panel` (tab), bukan modal. Composable `useRequestEdit` membuka tab multi-instance.

### Fixed

- (kosong)

### Removed

- (kosong)
