# SPEC — penawaran-harga (Pemasukan SPH)

## Tujuan
Memeriksa surat penawaran harga (SPH) tiap penyedia mengikuti konsep eproc-pid (`propose` + wizard `EvaluasiTeknis`): informasi vendor, verifikasi dokumen, dokumen penawaran, rincian harga (HPS "sebelum" vs penawaran "sesudah"), lalu keputusan lengkap / revisi / tolak. Tersedia sebagai modul mandiri (daftar lintas paket + detail) dan panel tahap `penawaran_harga` di `paket-detail`.

## Aktor
Tim pengadaan (kelola), executive (baca), developer. Penyedia tidak punya hak di modul ini; antarmuka pengiriman penawaran penyedia di luar cakupan.

## Prinsip: penawaran tersegel
Harga, TKDN, % HPS, rincian, dan tautan dokumen **tidak** tampil sebelum ronde ditutup (di modul `bidding`) dan penawaran dibuka lewat aksi **Buka Penawaran** (unseal, semantik sama dengan `bidding_submission_buka`). Semua aksi pemeriksaan menolak bila penawaran masih tersegel.

## Flow
1. Ronde dikelola di `bidding` (konfigurasi, filter peserta, buka/tutup). Penyedia mengirim penawaran tersegel.
2. Setelah ronde `closed`, panitia **Buka Penawaran**.
3. Per penyedia (penawaran terbaru lintas ronde paket): **Verifikasi Dokumen** (terverifikasi / tolak + alasan / batal), **Isi Rincian** (salin dari HPS atau tambah baris; total dibandingkan dengan harga), **Koreksi Harga/TKDN** (tercatat di audit).
4. Keputusan: **Tandai Lengkap** (semua dokumen terverifikasi dan harga terisi), **Revisi** / **Tolak** (alasan wajib), **Batalkan Keputusan**. Penyedia diberi notifikasi. Status `lengkap` mengunci perubahan.
5. Status tahap pada daftar: belum ada penawaran → sedang diperiksa → selesai (semua penawaran masuk dinyatakan lengkap).

## Option / action
Modul `penawaran-harga`: `data.list`, `tahap.list|get`, `submission.buka`, `periksa.get|set`, `dokumen.verifikasi`, `rincian.set`, `harga.koreksi`. Panel di `paket-detail`: `penawaran.get|submission_buka|periksa_get|dokumen_verifikasi|rincian_set|harga_koreksi|periksa_set`. Logika: `_shared/eprocPenawaranService.ts` + `eprocPenawaranHelpers.ts` (tes murni).

## Tabel
Baru: `penawaran_pemeriksaan` (unik per tahap × penyedia), `penawaran_rincian` (per submission). Diubah: `bidding_submission_dokumen` (+kolom verifikasi). Dibaca/ditulis terbatas: `bidding_submission` (unseal, koreksi harga), `bidding_ronde`, `paket_item`, `paket_tahap`, `paket`, `vendor`, `vendor_detail`, `tender_undangan`, `paket_vendor`. Skrip: `156_create_penawaran_pemeriksaan.sql`.

## Hubungan modul
`bidding` tetap pemilik ronde dan pengiriman penawaran; tahap `penawaran_harga` di `paket-detail` menautkan ke modul ini. Komponen UI disalin ke `paket-detail` (isolasi modul); logika tunggal di `_shared`.

## Batas tanggung jawab
Tidak mencakup antarmuka penyedia, ekspor Excel rincian, SPH II/negosiasi (modul evaluasi), atau pembatasan penutupan tahap menurut kelengkapan.
