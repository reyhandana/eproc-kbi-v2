# Changelog: procurement-paket-view

## 2026-11-10 — tab Dokumen dihapus

### Removed
- Tab Dokumen (daftar resmi dan persyaratan) tidak lagi ditampilkan. Berkas paket dibuka dari tab Repositori.

## 2026-11-10 — ringkasan per tahap

### Added
- Tiap baris di Tahapan Pengadaan punya tombol Summary yang membuka dialog: jadwal, hasil, catatan, dan rincian penyedia pada tahap itu.

## 2026-11-10 — jejak hasil pengadaan

### Added
- Tab Tahapan menampilkan hasil tiap tahap dan catatan (dilewati, pengumuman ditarik).
- Tab Vendor menambah kolom Nilai dan Hasil kualifikasi beserta alasan gugur.
- Summary Pengadaan ikut tampil sebelum paket selesai bila penetapan, kontrak, atau evaluasi sudah ada, dengan judul Hasil Sementara.
- Daftar dokumen menampilkan versi berkas.

## 2026-11-10 — tab Repositori

### Added
- Tab Repositori menampilkan berkas pengadaan sebagai penjelajah folder: Unit kerja (permintaan asal, dokumen paket, berkas panitia per tahap) dan satu folder per penyedia (pendaftaran, penawaran, kualifikasi, aanwijzing, sanggah). Klik berkas membuka pratinjau. Tab Dokumen tetap daftar resmi paket. Action `repo_list` (skrip `491`).

## 2026-11-10 — progres tahap di tab Vendor

### Added
- Tabel penyedia menampilkan kolom Tahap: nama tahap terjauh penyedia dan batang progres sepanjang tahap paket. Gugur di kualifikasi berhenti di tahap itu. Legend warna: sampai tahap ini, dilewati, belum sampai, gugur.

## 2026-10-28 — tab Review (dari Review Paket)

### Changed
- Tab **Persetujuan** diganti **Review**; dari inbox Review Paket dibuka dengan `approval_tugas_id` + form catatan + **Publish** / **Koreksi kembali**.
- Action `approval_get` / `approval_decide` (skrip `411`).

## 2026-10-27

### Changed
- Judul halaman memakai `h1.pl-title` + metadata `fw_modules` (chrome strip/uppercase).
- Kartu identitas: judul + nomor di kiri, badge status/tahap/prioritas di kanan, grid meta di bawah.

## 2026-10-22 — tombol Proses Pengadaan

### Changed
- Tombol **Buat Paket Baru** diganti **Proses Pengadaan**: membuka modul `procurement-process` (kertas kerja) untuk paket ini. Tampil bila status `published`/`berjalan`/`evaluasi`/`selesai` dan user punya akses modul tujuan.

## 2026-10-22 — tab Summary Pengadaan (paket selesai)

### Added
- Tab **Summary Pengadaan** (di depan, dibuka otomatis saat muncul) — hanya tampil bila `paket_status = selesai`: kartu pemenang, Nilai Akhir / HPS / Penghematan (% dari HPS) / Durasi, kartu Kontrak & PO/SPK, Partisipasi Penyedia (diundang, mendaftar, mengirim penawaran, sanggah, tahap selesai), dan tabel Peringkat Evaluasi.
- `proc_req_get` mengembalikan `summary_pengadaan` (null bila belum selesai); data dari `penetapan`, `kontrak`, `po_spk`, `negosiasi`, `evaluasi_hasil`, `bidding_submission`, `sanggah`, `paket_status_history`. Query opsional dibungkus aman agar detail paket tidak gagal.
- Arah modul: `procurement-paket-view` menjadi pusat informasi paket dari dibuat sampai selesai.

## 2026-10-22 — kartu ringkasan: Total Item (n PR) + Tahap Saat Ini

### Changed
- Kartu "PR Terkonsolidasi" dihapus; jumlah PR dipindah ke kartu Total Item / Kuantitas, mis. "3 / 120 (1 PR)".

### Added
- Kartu **Tahap Saat Ini** setelah Progress Pengadaan: tahap berjalan (atau berikutnya / "Belum dimulai" / "Semua tahap selesai") + posisi "Tahap n dari m".

## 2026-10-22 — tab Vendor: No, Diundang, Mendaftar

### Added
- Tabel Vendor: kolom **No**, **Diundang** (tanggal undangan / Tidak) dan **Mendaftar** (tanggal kirim submission proposal awal / Belum).
- `proc_req_get` mengembalikan `peserta` = `paket_vendor` ∪ `tender_undangan` ∪ vendor yang sudah punya `bidding_submission` terkirim pada ronde paket (apply terbuka). `vendors` lama tidak berubah (dipakai form edit).

## 2026-10-22 — tab Tahapan Pengadaan model Gantt

### Added
- Komponen `TahapGantt.vue`: kolom No/Tahap/Mulai/Selesai/Durasi + batang waktu pada sumbu tanggal (header bulan + hari, akhir pekan diarsir, garis "hari ini", warna per status menunggu/berjalan/selesai/dilewati, legenda, scroll horizontal).

### Changed
- Tabel jadwal tahap di tab Tahapan Pengadaan diganti Gantt.
- Kartu Persyaratan dipindah dari tab Tahapan Pengadaan ke tab Dokumen (di bawah daftar + pratinjau).

## 2026-10-22 — pratinjau PDF langsung di tab Dokumen

### Changed
- Panel pratinjau dimuat hanya saat tab Dokumen aktif (bukan di tab tersembunyi) dan di-remount per dokumen; PDF memakai `<object>` + parameter `#view=FitH` dengan fallback tombol Buka.

## 2026-10-22 — keadaan kosong + kembali ke daftar

### Changed
- Tab dibuka tanpa paket kini menampilkan keadaan kosong sederhana: ikon + satu kalimat dengan tautan ke **daftar Paket Pengadaan** (tanpa tombol).
- Tombol **Paket Pengadaan** (ex-PR Masuk) menutup tab detail lalu mengaktifkan modul daftar `procurement-request`.

## 2026-10-22 — tab Vendor + kartu Tim Pengadaan

### Changed
- Label tab **Vendor & Penawaran** → **Vendor**.
- **Tim Pengadaan**: kartu dengan `UserAvatar`, jabatan utama, unit kerja, badge PIC.

## 2026-10-22 — tombol Ubah menurut status + publish

### Changed
- Tombol **Ubah**: user untuk draft/revisi/disetujui; published+ hanya bila punya `proc_req_update_published`.

## 2026-10-22 — aksi publish langsung / terjadwal

### Added
- Proses Lanjutan: **Umumkan paket** (dialog langsung / terjadwal) → `proc_req_publish`.
- RBAC skrip `224_insert_proc_req_publish_action.sql`.

## 2026-10-22 — tab Persetujuan

### Changed
- Alur persetujuan dipindah dari sidebar Item ke tab **Persetujuan** (slot form keputusan menyusul).

## 2026-10-22 — modul baru

### Added
- Modul detail paket (`onmenu=0`, panel) dibuka lewat `useProcReqView`.
- UI mockup: header, KPI, identitas, tab Item & Konsolidasi PR / Tahapan / Vendor / Dokumen / Riwayat.
- `proc_req_get` mengembalikan `riwayat` perjalanan sejak PR sumber (`loadProcReqJourneyAktivitas`).
- Registrasi RBAC: skrip `219_insert_procurement-paket-view_module.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.
