# SPEC — paket-detail (Detail Paket Pengadaan)

## Tujuan
Halaman satu paket pengadaan dengan stepper tahap (pengumuman, undangan, aanwijzing, penawaran harga, evaluasi teknis, klarifikasi/negosiasi, penetapan pemenang, masa sanggah, PO/SPK, kontrak). Tiap tahap menampilkan ringkasan data nyata, aksi tahap (Buka / Tutup / Lewati), dan tombol ke modul proses yang menangani tahap itu. UI proses lengkap tidak diduplikasi.

## Aktor
Tim pengadaan (kelola tahap), executive & pemeriksa BAST (baca), developer.

## Flow
1. Dibuka dari modul `paket` (aksi "Detail Proses") lewat `usePaketDetail().openPaketDetail(row)` — tab per paket, payload `paket_id`, opsional `initial_tahap`.
2. `proses.get` memuat header, tahapan, dan KPI; `tahap.get` memuat ringkasan tahap terpilih.
3. Aksi tahap dilayani stage engine bersama (`_shared/paketStages`, `eprocPaketStageService.handleStage`); tahap berikutnya tidak dibuka otomatis.
4. "Buka modul proses" membuka `tender` / `bidding` / `evaluasi` / `penetapan` / `kontrak` dengan payload `paket_id` (evaluasi & penetapan langsung memilih paket).
5. Umumkan paket (`paket.publish`) memakai `eprocPaketProsesService.publishPaket`.

## Tahap Aanwijzing (interaktif)
Panel `components/aanwijzing/AanwijzingPanel.vue` menggantikan ringkasan baca-saja. Tab: **Detail** (BA: nomor AANW-{tahun}-{urut}, waktu, metode, tempat, PIC, catatan, status), **Daftar Hadir** (penyedia diundang ∪ kandidat ∪ presensi; kirim kehadiran + bukti oleh penyedia, verifikasi hadir/tidak hadir/ditolak + alasan oleh panitia), **Forum** (tanya penyedia, jawab panitia, cari, ekspor CSV), **Finalisasi** (butir tanya-jawab final), **Berkas** (berita acara/materi/notulen). Dialog memakai `AppFormDialog` + `AppFileDropzone`. Logika di `_shared/eprocAanwijzingService.ts` + `eprocAanwijzingHelpers.ts` (tes murni). Aanwijzing berstatus `selesai` tidak menerima presensi/pertanyaan baru. Aktor penyedia (grup `vendor` tanpa grup internal) hanya mengelola data penyedianya sendiri; hak modul ini belum diberikan ke penyedia karena `tahap_get` memuat data penyedia lain.
Tabel ditulis: `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `aanwijzing_berkas` (skrip `154_alter_aanwijzing_lengkap.sql`). Modul `tender` tetap memakai aksi lamanya (kolom lama tetap sinkron: `aanwijzing_jadwal` = waktu mulai).

## Tahap Beauty Contest (interaktif)
Panel `components/beautycontest/BcSesiBody.vue` (tab Detail, Daftar Hadir, Berita Acara) memakai layanan `_shared/eprocBeautyContestService.ts`; spesifikasi lengkap di `docs/modules/beauty-contest/SPEC.md`. Komponen tab/dialog disalin dari modul `beauty-contest` (isolasi modul).

## Tahap Pemasukan SPH (interaktif)
Panel `components/penawaran/SphBody.vue` + wizard pemeriksaan memakai `_shared/eprocPenawaranService.ts`; spesifikasi lengkap di `docs/modules/penawaran-harga/SPEC.md` (penawaran tetap tersegel sampai dibuka).

## Tahap Evaluasi Teknis — penilaian teknis dinamis (acuan eproc-pid `EvaluasiTeknisTender`)
Panel `components/penilaian/PenilaianBody.vue` menampilkan **matriks penilaian**: parameter berbobot % → sub-penilaian (nilai referensi) → nilai 0–100 per penyedia, dengan baris **Hasil Akhir** dan **Rekomendasi** (I, II, …). Toolbar: Tambah Parameter, Template Harga Penawaran (bobot 40: >11% di bawah HPS=30, 1–10% di bawah=25, =HPS=20, 1–10% di atas=15, >11% di atas=10), Refresh, Ekspor CSV, Simpan (draf), Finalisasi, Buka Kembali.
- **Rumus** (`_shared/eprocPenilaianMath.ts`, dipakai server dan browser): nilai parameter = rata-rata nilai sub terisi; skor parameter = nilai parameter × bobot ÷ 100; hasil akhir = jumlah skor parameter; peringkat 1 = tertinggi (nilai sama berperingkat sama). Berbeda dari acuan bila satu parameter punya banyak sub (acuan menjumlahkan semua sub × bobot parameter).
- **Peserta**: penyedia yang mengirim penawaran dan tidak dinyatakan "tidak lengkap" pada pemeriksaan SPH (hanya nama; harga tersegel tidak dibaca).
- **Finalisasi** (draf → final) mensyaratkan total bobot 100%, tiap parameter punya sub, dan semua nilai terisi; data terkunci dan peringkat + hasil akhir disalin ke `evaluasi_hasil` (detail `sumber = penilaian_teknis`). **Buka Kembali** menghapus snapshot tersebut dan ditolak bila pemenang sudah ditetapkan. Catatan: aksi Hitung di modul `evaluasi` menimpa snapshot `evaluasi_hasil`.
- Tabel: `evaluasi_penilaian`, `evaluasi_penilaian_head`, `evaluasi_penilaian_sub`, `evaluasi_penilaian_nilai` (skrip `157_create_evaluasi_penilaian_teknis.sql`); aksi `penilaian.get|simpan|final|buka` (RBAC `penilaian_*`). Penilaian per pemeriksa dan approval BA di luar cakupan.

## Option / action
`aanwijzing.get|upsert|presensi_set|presensi_verifikasi|tanya_insert|jawab|finalisasi_set|berkas_upload|berkas_delete` (RBAC `aanwijzing_*`), `data.list`, `proses.get`, `tahap.get`, `paket.publish`, `stage.open|close|submit|summary` (RBAC granular `stage_{kode}_{aksi}`).

## Tabel
Dibaca: `paket`, `paket_detail`, `paket_tahap`, `md_tahap`, `md_metode_tahap`, `paket_persyaratan`, `paket_dokumen`, `paket_vendor`, `tender_undangan`, `aanwijzing*`, `bidding_ronde`, `bidding_submission` (harga hanya bila tidak disegel), `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `penetapan`, `sanggah`, `kontrak`, `po_spk`. Ditulis: `paket`, `paket_detail`, `paket_status_history`, `paket_tahap` (lewat stage engine), `audit_log`.

## Hubungan modul
Layanan di `apps/mod/_shared/eprocPaketProsesService.ts` dan `eprocPaketStageService.ts`; modul tidak mengimpor modul lain. Skrip registrasi: `docs/database/script/153_insert_paket_detail_module.sql`.

## Batas tanggung jawab
Entri skor, konfigurasi ronde, keputusan sanggah, pembuatan SPK/kontrak tetap di modul masing-masing.
