# CHANGELOG — paket-detail

## 2026-10-06 (5)

### Added
- Tahap PO/SPK: kartu ringkas, buat/ubah kontrak, PO/SPK dengan termin pembayaran, dan dokumen SPK (versi kontrak); aksi `spk_*` termasuk grup `legal`.
- Layanan `_shared/eprocSpkService.ts` + `eprocSpkHelpers.ts` (+ tes); skrip `161_alter_kontrak_spk_detail.sql`.

## 2026-10-06 (4)

### Added
- Tahap Masa Sanggah: daftar sanggah, catat sanggah atas nama penyedia, dokumen sanggah, tinjau + keputusan (diproses/diterima/ditolak) dengan opsi batalkan penetapan; aksi `sanggah_*`.
- Layanan `_shared/eprocSanggahService.ts` + `eprocSanggahHelpers.ts` (+ tes); skrip `160_alter_sanggah_dokumen.sql`.

## 2026-10-06 (3)

### Added
- Tahap Penetapan Pemenang: ranking evaluasi, rekomendasi, dialog Tetapkan Pemenang (surat penetapan, penetap), kartu pemenang, dan pembatalan penetapan; aksi `penetapan_*`.
- Layanan `_shared/eprocPenetapanService.ts` + `eprocPenetapanHelpers.ts` (+ tes); skrip `159_alter_penetapan_detail.sql`.

## 2026-10-06 (2)

### Added
- Tahap Klarifikasi/Negosiasi: daftar peserta + dialog detail negosiasi (harga, pajak, jangka waktu, garansi, lingkup, rincian before/after, berita acara), ronde, dan pengajuan BA; aksi `nego_*`.
- Layanan `_shared/eprocNegosiasiService.ts` + `eprocNegosiasiHelpers.ts` (+ tes); skrip `158_alter_negosiasi_detail.sql`.

## 2026-10-06

### Added
- Tahap Evaluasi Teknis: matriks penilaian teknis dinamis (parameter, sub, nilai per penyedia, hasil akhir, rekomendasi), simpan draf, finalisasi + buka kembali, ekspor CSV; aksi `penilaian_*`.
- Layanan `_shared/eprocPenilaianTeknisService.ts` + `eprocPenilaianMath.ts` (+ tes); skrip `157_create_evaluasi_penilaian_teknis.sql`.

## 2026-10-05 (4)

### Added
- Tahap Pemasukan SPH interaktif (peserta, buka penawaran, wizard pemeriksaan, keputusan) dan aksi `penawaran_*`; tautan tahap diarahkan ke modul `penawaran-harga`.

## 2026-10-05 (3)

### Added
- Tahap Beauty Contest interaktif (sesi, daftar hadir + verifikasi + skor, berita acara) dan aksi `beauty_contest_*`; tautan tahap diarahkan ke modul `beauty-contest`.

## 2026-10-05 (2)

### Added
- Tahap Aanwijzing interaktif: tab Detail, Daftar Hadir (presensi + verifikasi), Forum, Finalisasi, Berkas; dialog `AppFormDialog`.
- Layanan `_shared/eprocAanwijzingService.ts` + `eprocAanwijzingHelpers.ts` (+ tes), aksi `aanwijzing_*`.
- Skrip `154_alter_aanwijzing_lengkap.sql` (kolom baru, tabel `aanwijzing_berkas`, aksi RBAC developer/tim-pengadaan/executive).

## 2026-10-05

### Added
- Modul `paket-detail`: stepper tahap, KPI proses, panel ringkasan per tahap, aksi Buka/Tutup/Lewati, tombol ke modul proses, Umumkan paket.
- Skrip `153_insert_paket_detail_module.sql`.

### Changed
- (kosong)

### Fixed
- (kosong)

### Removed
- (kosong)
