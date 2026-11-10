# Changelog: procurement-paket-edit

## 2026-11-10 — kualifikasi pada jadwal paket seed

### Added
- Skrip `487_seed_paket_tahap_kualifikasi_pra.sql`: sisip tahap Kualifikasi setelah Pengumuman pada paket Tender dan Tender Terbatas yang belum punya slot kualifikasi. Paket yang masih di depan mendapat status menunggu dan jadwal sesudahnya digeser. Paket yang tahap berikutnya sudah berjalan mendapat status dilewati.

## 2026-11-09 — kualifikasi pra/pasca di jadwal

### Added
- Langkah jadwal: centang **Pakai kualifikasi** dan pilihan **Pra** / **Pasca**.
- Pra menyisipkan tahap setelah Pengumuman; pasca setelah Evaluasi.
- Centang mengikuti pemetaan metode (tahap kualifikasi ber-default). Skrip `486` memasang kualifikasi pra pada Tender dan Tender Terbatas.

## 2026-10-29 — centang item pool

### Fixed
- Checkbox item PR: handler eksplisit + hitung sisa fallback (qty − alokasi); hapus deep-watch yang mengganggu toggle.

## 2026-10-29 — konsolidasi multi PR: muat semua item

### Fixed
- MultiSelect: handler memakai nilai PR terbaru dari event (hindari pool hanya PR pertama).
- Pool menampilkan semua baris item tiap PR terpilih; sisa 0 nonaktif + toast penjelasan.
- Kolom sisa pada opsi PR diselaraskan setelah `request_items` dimuat.

## 2026-10-29 — simpan paket: instansi

### Fixed
- `validateAndLockSources`: kunci item PR memakai `instansi_id` penempatan jabatan (bukan field `tenant_id` yang salah dibaca).

## 2026-10-29 — PR, item pool, tahapan default

### Fixed
- Backend `eprocProcReqService`: picklist PR, `request_items`, katalog item, tahap/persyaratan default memakai `instansi_id` penempatan jabatan (selaras organisasi/MD), bukan `config_tenant_id`.
- Form: setelah header PR disalin, muat otomatis jadwal tahap dan persyaratan default bila metode terisi.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — drop `tenant_id` pada `paket*`

### Changed
- Simpan header paket memakai `instansi_id` + stempel jabatan (`stampPaketWorkContext`). Anak `paket_*` tanpa `tenant_id`. Nomor paket dikunci per instansi+tahun.

## 2026-10-28 — tab 1 tanpa input jumlah

### Changed
- Langkah Konsolidasi: hanya centang item PR (kolom Jumlah dihapus). Jumlah diatur di Informasi Paket / dialog ubah item (default = sisa PR).

## 2026-10-28 — tambah item dari pengadaan (tab Informasi)

### Added
- Tombol **Tambah item** di langkah Informasi Paket: item tambahan tanpa sumber PR (qty langsung), bisa pilih/buat master item.

### Changed
- Backend menerima item tanpa `paket_item_source` (qty di `paket_item`); sync pool PR tidak menghapus item tambahan.

## 2026-10-28 — qty pengadaan boleh > diminta PR

### Changed
- Jumlah item paket boleh **melebihi** sisa/diminta PR (pengadaan lebih); validasi hanya qty > 0. Status PR tetap “penuh/tertutup” bila alokasi ≥ qty diminta. Batas sisa tetap berlaku untuk sumber RUP.

## 2026-10-28 — item di tab Informasi (satu lingkup)

### Fixed
- Mode **satu ruang lingkup**: tabel **Item Kebutuhan** ditampilkan di langkah Informasi Paket (sebelumnya hanya di mode multi).

## 2026-10-28 — nama kegiatan dari PR pertama

### Fixed
- **Nama Kegiatan** (judul paket) otomatis terisi dari nama kegiatan PR pertama terpilih (`request_judul` / `paket_judul` header).

### Changed
- Label field judul di Informasi Paket: **Nama Kegiatan** (selaras PR).

## 2026-10-28 — struktur otomatis satu jenis

### Changed
- Pilihan **Struktur Pengadaan** (satu/multi ruang lingkup) hanya muncul bila item terpilih punya ≥ 2 jenis pengadaan berbeda; satu jenis (mis. hanya Barang) → otomatis satu ruang lingkup tanpa UI struktur.

## 2026-10-28 — item PR kosong saat buat paket

### Fixed
- `proc_req_request_items` / picklist / available items: scope PR lewat `organisasi.tenant_id` (kolom `request.tenant_id` sudah dihapus) agar item lingkup PR disetujui tampil di form buat paket.

## 2026-10-25 — item mengikuti subkategori

### Changed
- Pilihan master item menampilkan nomor dan jalur kelompok (tetap disaring jenis pengadaan paket).
- Dialog tambah item baru: pilih kelompok sejenis; item mengikuti jenis paket atau jenis kelompok.

## 2026-10-25 — konsolidasi: item default terpilih

### Changed
- Saat pilih PR di langkah Konsolidasi, semua item sisa **langsung dicentang** (bukan kosong). Muat paket tersimpan tetap hanya mencentang item yang sudah tersimpan.

## 2026-10-25 — keterangan + pindah item antar ruang lingkup

### Added
- Item yang sudah dipilih di lingkup lain: keterangan “Sudah di Ruang lingkup N”, tautan **Lihat** (gulir ke kartu pemilik) dan **Pindahkan ke sini** (switch assignment).

## 2026-10-25 — tabel item kebutuhan di kartu ruang lingkup

### Changed
- Assignment **item kebutuhan** per ruang lingkup diganti dari MultiSelect menjadi **tabel centang** (pola sama langkah Konsolidasi: PR/Unit, nama & spesifikasi, jumlah, harga, subtotal; Centang semua / Kosongkan; item yang sudah di lingkup lain dinonaktifkan).

## 2026-10-25 — multi ruang lingkup (kartu + persist)

### Added
- Mode **Multi**: kartu ruang lingkup (nama, jenis pengadaan, jenis kontrak, skema PO/SPK, assignment item kebutuhan eksklusif via tabel centang + pindah antar lingkup).
- Persist `paket_lingkup` + `paket_item.paket_lingkup_id` (skrip `281`); get mengembalikan `lingkup[]` (+ nama jenis).
- Validasi `form-rules` + `lingkupHelpers` (orphan / duplikat item).
- Detail/daftar Manajemen Paket (`procurement-request`) menampilkan breakdown lingkup.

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
