# Changelog: vendor-profile-edit

## 2026-10-30 — ganti vendor-edit

### Changed
- Form staf dan penyedia satu modul. Aksi `vendor_*` masuk alur tinjauan. Aksi `staff_*` (grup `tim-pengadaan` dan admin) menyimpan langsung; versi serta riwayat tetap ada.
- **Simpan & Lanjutkan** = wizard: validasi tab aktif, simpan identitas/alamat bila perlu, maju ke tab berikutnya; tab terakhir (**Selesai**) menyimpan, menutup form, dan membuka `vendor-profile`.
- Checklist **Kelengkapan Informasi** mengikuti urutan strip tab (Identitas → NIB → … → Pengalaman).
- Boot form: `vendor_id` dari payload atau `data_list.own_vendor_id` (penyedia buka modul tanpa payload). Staf **Tambah** memakai `vendor_insert` pada simpan pertama bila belum ada id.
- Tab NIB: form isian langsung; unggah berkas lewat **FileUpload** PrimeVue; simpan lewat **Simpan Draft** / **Simpan & Lanjutkan** (tanpa tombol Simpan NIB terpisah). Tabel KBLI di bawahnya.
- Tab **Akta**: jenis katalog **Pengesahan/Penerimaan AHU** (`AKTA_AHU`, skrip `465_…`); kelengkapan tab Akta mengecek per jenis yang **wajib onboarding** di master-kelengkapan (AHU default opsional).
- Tab **Keuangan**: jenis **Laporan Keuangan Audited** dan **Non-Audited** (skrip `466_…`). Persyaratan `REQ_LK` terpenuhi oleh salah satu; `REQ_LK_AUDIT` hanya oleh audited.
- Tab **Pajak** dan **Keuangan** dianggap lengkap bila masing-masing punya minimal 3 laporan. Kemutakhiran periode tidak dinilai di sini; itu bagian verifikasi.
- Pemanggil `vendor-edit` membuka modul ini. Registrasi `vendor-edit` dicabut skrip `464`.
- Kartu logo tanpa isian KOP surat. Logo yang sudah ada bisa dihapus lewat tombol Hapus, lalu disimpan.
- Isian alamat NPWP dihapus dari form dan tampilan profil. Simpan tab Identitas tidak lagi menolak karena alamat kantor belum diisi; alamat tetap di tab Alamat.

## 2026-10-30

### Changed

- Tambah dokumen memilih jenis dari katalog kelengkapan. Jenis yang sudah ada dan tidak berulang diubah lewat data yang ada, sehingga tersimpan sebagai versi baru.
- Penyedia aktif yang mengubah dokumen tetap aktif. Versi baru menunggu tinjauan.

## 2026-10-29 — padding shell form

### Fixed
- Header, badan, dan footer memakai padding horizontal `--fw-content-padding` lewat `eprocTransactionEditShell.css` (selaras `vendor-edit` / rule 31).
- Footer form membungkus tombol bila lebar pane tidak cukup.
- `initial_tab` dari payload dipantau dengan `watch` agar buka ulang dari profil pindah ke tab yang diminta.

## 2026-10-28 — perbaikan import CSS

### Fixed
- `vendor-profile-edit.vue` mengimpor `vendor-profile-edit.css` (bukan `vendor-edit.css` dari modul admin) agar Vite build resolve.
- `components/vendorStatus.js` lokal untuk `RefStatusTag` (salinan modul `vendor-edit`, isolasi modul).

## 2026-10-25 — Dokumen Kelengkapan

### Added
- Tab NIB, Akta, Izin lainnya, Manajerial, Pajak, Keuangan.
- Action RBAC `vendor_dokumen_*`, `vendor_pengurus_*`, `vendor_kbli_picklist` lewat skrip `315`.
- Kategori dokumen `pajak` / `keuangan` (skrip `316`).

### Changed
- Urutan tab: identitas → dokumen → laporan pajak/keuangan → PIC → alamat → pembayaran → pengalaman.

## 2026-10-25 — v0.1

### Added

- Form profil (lima bagian non-dokumen) dan tes aturan kelengkapan. Registrasi `304_insert_vendor-profile-edit_module.sql`.
