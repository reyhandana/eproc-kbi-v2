# Changelog: paket-pekerjaan-edit

## 2026-11-09 — tampilan wizard pendaftaran

### Changed
- Wizard Apply mengikuti layout pendaftaran: hero status + batas akhir, langkah bernomor, kartu isi, dan panel **Kelengkapan Pengajuan**.
- Langkah pengumuman memakai centang baca. Persyaratan tampil sebagai baris berkas **Pilih Berkas**. Konfirmasi menandai tiap butir Lengkap atau Belum lengkap.
- Pakta tetap unduh PDF sistem lalu unggah scan tandatangan basah.
- Langkah Persyaratan dan Pakta Integritas menampilkan pratinjau berkas di samping daftar.
- Dokumen profil dibuka lewat tombol, lalu dialog berisi tabel dokumen.

## 2026-11-03

### Changed
- Langkah **Persyaratan** Apply: layout **50:50** — form di kiri, **AppFilePreview** di kanan (dokumen unggah atau profil); kartu persyaratan terpilih disorot.
- Dropdown **Dokumen profil** per persyaratan hanya menampilkan berkas **relevan** (mapping master persyaratan ↔ kelengkapan) dan **aktif** (disetujui, belum kedaluwarsa, tanpa duplikat versi).
- Centang **pernyataan** selalu tampil di bawah unggah/profil (bukan tab SelectButton terpisah); hanya bisa dicentang setelah ada berkas, dan wajib dicentang agar persyaratan dianggap terpenuhi.
- Langkah **Pakta Integritas**: checkbox persetujuan diganti **PDF generate sistem** (`apply.pakta_pdf`), pratinjau/unduh, unggah **tandatangan basah** (`apply.pakta_basah_upload`); submit menyimpan URL draft + scan di `paket_apply` (skrip `484_paket_apply_pakta_dokumen.sql`).
- **Mode uji Apply:** langkah wizard bisa diklik langsung (`applyWizardDev.js` → `APPLY_WIZARD_FREE_TABS`); matikan sebelum produksi.

## 2026-10-25 — v0.1

### Added

- Wizard Apply sebagai tab sendiri. Registrasi `299_insert_paket-pekerjaan-edit_module.sql`.
