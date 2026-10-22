# Changelog: procurement-request-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-22 — langkah Review = model dokumen pengadaan

### Changed
- Langkah terakhir diganti **Dokumen & Simpan**: pratinjau dokumen paket (identitas, item, jadwal, persyaratan, dokumen, penyedia, tim, tanda tangan) lewat `ProcReqDokumenPreview.vue`.
- Tombol **Cetak** (print browser); layout `@media print` siap untuk PDF nanti.

## 2026-10-22 — auto-pilih PR dari request-inbox

### Fixed
- Membuka **Buat Paket** dari PR Masuk: objek PR penuh di-set ke Select secara sync lewat pending memory (+ session/payload), sebelum picklist async; nilai Select di-reassert setelah spinner.

## 2026-10-22 — dialog dokumen: preview + hak akses bertingkat

### Changed
- Dialog dokumen diperbesar; panel kanan menampilkan **pratinjau berkas** setelah unggah (gambar/PDF).
- Hak akses diganti 4 tingkat: Internal Pengadaan · Dibagikan ke Unit Pengusul · Dibagikan Vendor · Dipublish (kolom `akses`, skrip `218_…`).

## 2026-10-22 — tabel detail penyedia diundang

### Changed
- Penyedia yang dipilih tampil di tabel dengan detail (NPWP, kontak, lokasi, kategori, alamat); tombol hapus per baris.
- Picklist `proc_req_vendor_picklist` mengembalikan field detail penyedia.

## 2026-10-22 — persyaratan default per metode

### Added
- Seed contoh `md_dokumen_metode` per Tender / Tender Terbatas / Penunjukan Langsung (`217_seed_md_dokumen_metode_persyaratan.sql`).
- Memilih metode di Informasi Paket otomatis memuat persyaratan default (dan jadwal tahap bila masih kosong).

## 2026-10-22 — lihat detail PR terpilih

### Added
- Tombol **lihat detail** pada tabel PR terpilih (membuka tab `request-view`).

## 2026-10-22 — hapus Jadwal & Deskripsi di Tim Pengadaan

### Removed
- Kartu **Jadwal & Deskripsi** (target selesai + deskripsi/justifikasi) dari langkah Tim Pengadaan.

## 2026-10-22 — Jadwal/persyaratan/dokumen/penyedia di Informasi Paket

### Changed
- **Jadwal tahapan**, **persyaratan**, **dokumen**, dan **penyedia diundang** dipindah dari langkah Review ke langkah **Informasi Paket**; Review hanya ringkasan.

## 2026-10-22 — Nama Paket dari PR terpilih

### Changed
- **Nama Paket** terisi otomatis dari judul PR pertama saat dipilih, dan diganti ulang saat pilihan PR diubah (atau dikosongkan).

## 2026-10-22 — Informasi Paket jadi langkah 2

### Changed
- Urutan wizard: **Konsolidasi Item PR → Informasi Paket → Tim Pengadaan → Review & Simpan**.

## 2026-10-21 — Tim Pengadaan (tabel + dialog)

### Changed
- Langkah **Tim Pengadaan**: tabel anggota dengan badge PIC utama; dialog tambah dari user / pembuat paket.

## 2026-10-21 — tab PIC & Jadwal

### Changed
- **PIC & Jadwal** dipisah jadi langkah wizard sendiri (setelah Konsolidasi, sebelum Informasi Paket).

## 2026-10-21 — pilih mode PR lalu centang item

### Changed
- Langkah konsolidasi: kartu **Satu PR / Konsolidasi beberapa PR** dulu; daftar gabungan item dari PR terpilih dengan checkbox (tanpa katalog cari + tombol Pilih).

## 2026-10-21 — urutan wizard: konsolidasi dulu

### Changed
- Urutan langkah: **Konsolidasi Item PR → Informasi Paket → Review & Simpan**.

## 2026-10-21 — wizard Buat Paket Pengadaan

### Changed
- Form diganti wizard **3 langkah** (Konsolidasi Item PR → Informasi → Review); sidebar **Ringkasan Paket** sticky.
- Pola tidak dipilih user — otomatis `konsolidasi` bila >1 PR sumber, selain itu `pr_langsung`.
- `form-rules`: section & validasi selaras langkah wizard (`validateStepInformasi` / `validateStepKonsolidasi`).

### Added
- Action `proc_req_available_items` — katalog item PR disetujui yang masih punya sisa kuantitas.
- Field **Prioritas** (`proc_req_prioritas`: Rendah/Sedang/Tinggi) — skrip `215`.
- PIC Pengadaan (tim peran `pengadaan`), target selesai, filter katalog unit/barang.

## 2026-10-21 — sumber anggaran teks bebas

### Changed
- **Sumber Anggaran**: Select CAPEX/OPEX diganti `InputText` bebas (selaras request-edit / plan).

## 2026-10-19 — unggah dokumen pengadaan

### Added
- Dokumen pengadaan: `AppFileDropzone`, salin otomatis dari PR (`proc_req_request_items.dokumen`), tambah/ubah/hapus di form; persist lewat `proc_req_insert/update`.
- Opsional API langsung: `proc_req_file_upload` / `proc_req_dokumen_*` (skrip `195`).

### Changed
- Tombol Tambah dokumen tidak bergantung RBAC `proc_req_dokumen_insert` (sama persyaratan).

## 2026-10-19 — tab 4 langkah & PR langsung

### Changed
- Form 4 tab: Informasi & Sumber, Klasifikasi & Anggaran (+ Tim/Penyedia), Jadwal, Persyaratan & Dokumen.
- Pola PR Langsung: pilih satu PR → muat otomatis semua item (sisa qty); hilangkan pilih paket RUP.
- `form-rules`: 4 section kelengkapan (16 field); record sumber RUP legacy read-only.

## 2026-10-15 — input item lewat dialog

### Changed
- Tabel item hanya tampilan: ikon Ubah membuka dialog item (`ItemPrDialog`, AppFormDialog) untuk nama, spesifikasi, satuan, harga, dan jumlah per sumber (maks. sisa). Validasi `validateItemPr`. Item tetap berasal dari PR/RUP (tidak ditambah manual).

## 2026-10-15 — tambah master item dari form

### Added
- Action `data_item_insert`: dialog "Tambah item baru" (AppFormDialog) dari pilihan Barang/Jasa menyimpan item ke master item lalu langsung memilihnya pada baris. Kode terisi otomatis dari nama, harus unik per tenant. Hak diberikan ke grup yang sudah punya `data_item_picklist` (skrip `183_item_insert_dari_form_transaksi.sql`). Logika: `_shared/eprocMdItemService.ts` (`insertMdItem`).

## 2026-10-15 — picklist master item

### Added
- Action `data_item_picklist`; Select master di kolom Item (nilai awal nama/spesifikasi/satuan/harga; field tetap editable).
- Payload simpan `item_id` pada `proc_req_item` (skrip `187`).
- Select master: `@show` / `@filter` memanggil `item_picklist` di server (bukan hanya filter client-side).

## 2026-10-01 — modul baru

### Added
- Form Procurement Request bertab (7 tab) dengan panel Ringkasan + Kelengkapan; pola RUP langsung, konsolidasi, pemecahan; alokasi qty real-time dari PR.
- `form-rules.ts` + tes; registrasi + RBAC (`139`).
