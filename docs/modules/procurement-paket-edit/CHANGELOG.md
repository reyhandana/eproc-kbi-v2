# Changelog: procurement-paket-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — multi ruang lingkup (kartu + persist)

### Added
- Mode **Multi**: kartu ruang lingkup (nama, jenis pengadaan, jenis kontrak, skema PO/SPK, assignment item kebutuhan eksklusif).
- Persist `paket_lingkup` + `paket_item.paket_lingkup_id` (skrip `281`); get mengembalikan `lingkup[]`.
- Validasi `form-rules` + `lingkupHelpers` (orphan / duplikat item).

### Changed
- Mode multi: jenis pengadaan & jenis kontrak diheader disembunyikan; nilai header disalin dari lingkup pertama.

## 2026-10-24 — struktur pengadaan (satu / multi lingkup)

### Added
- Di Informasi Paket (bawah metode): pilihan **Satu Ruang Lingkup** / **Multi Ruang Lingkup** (`paket_struktur_lingkup`, skrip `280`).

## 2026-10-24 — vendor dialog + aturan metode

### Added
- Dialog **Pilih Vendor** menampilkan informasi detail penyedia di panel ringkasan.
- Aturan undangan: tender → filter KBLI/syarat; tender-terbatas/pengadaan-langsung → multi; penunjukan → 1 vendor.
- Picklist vendor mendukung filter `kbli`.

## 2026-10-24 — wizard 6 langkah

### Changed
- Jadwal tahapan, persyaratan, dan dokumen pengadaan dipindah ke langkah **03 · Jadwal & Persyaratan**.
- Vendor menjadi langkah **05** (setelah Tim Pengadaan); label tab **Vendor**.
- Urutan: Konsolidasi → Informasi → Jadwal & Persyaratan → Tim → Vendor → Dokumen & Simpan.

## 2026-10-23 — jenis pengadaan Barang/Jasa wajib

### Changed
- Field **Jenis pengadaan** (dari master: Barang, Jasa Lainnya, Jasa Konsultansi, Pekerjaan Konstruksi) wajib di langkah Informasi; kolom teks `kategori` diselaraskan otomatis.
- Tambah master item dari form paket membawa `jenis_pengadaan_id` paket.

## 2026-10-23 — Tim Pengadaan: Ketua & Anggota

### Changed
- Tab Tim Pengadaan: hilangkan **PIC utama**; jabatan diganti **Ketua** (maks. 1) dan **Anggota**.
- Dialog tambah anggota: pilih jabatan (SelectButton); menyimpan Ketua baru menurunkan Ketua lama menjadi Anggota.
- Pratinjau dokumen & kelengkapan form memakai label Ketua.

## 2026-10-22 — edit published hanya superadmin

### Added
- Action `proc_req_update_published` (skrip `225`); form editable untuk published+ hanya bila punya action itu.
- User biasa boleh ubah status **Disetujui** (belum diumumkan).

## 2026-10-22 — rename dari procurement-request-edit + SSOT paket

### Changed
- `module_id` / folder diganti **`procurement-paket-edit`** (skrip `222`).
- Persistensi form menulis ke tabel **`paket*`** (+ `paket_item_source`); API payload tetap memakai nama field `proc_req_*` untuk kompatibilitas UI.

### Added
- Skrip migrasi data: `221_merge_proc_req_into_paket.sql` (wipe paket lama → isi dari proc_req).
