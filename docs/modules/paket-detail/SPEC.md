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

## Tahap Klarifikasi/Negosiasi — detail negosiasi per penyedia (acuan eproc-pid `EventPresensiView`)
Panel `components/nego/NegoBody.vue` menampilkan peserta negosiasi (peringkat, ronde terakhir, penawaran, harga setelah nego, hemat %, status penyedia, status berita acara). Dialog `NegoDialog.vue` (`AppFormDialog`) memuat: **Info Dokumen & Harga** (tanggal BA, status Menunggu/Tidak hadir/Ditunda/Ke tahap selanjutnya, penawaran awal, tawar balik, **harga setelah nego** wajib kecuali tidak hadir, pajak PPN/PPh 4 pilihan, kontrak harga satuan), **Jangka Waktu** (ikatan kerja sama dan/atau pekerjaan/pengiriman), **Garansi & Pemeliharaan**, **Lingkup & Korespondensi**, **Rincian Harga** (Before = penawaran penyedia bila sudah dibuka, selain itu rincian HPS; After diedit — Salin dari Before, Tambah, Hapus Semua; selisih total vs harga hanya peringatan) dan **Berita Acara** (unggah berkas). Panel Ringkasan menampilkan penghematan (Rp dan %).
- **Ronde**: satu baris `negosiasi` per (paket, penyedia, ronde); dialog dapat pindah ronde dan menambah ronde baru.
- **Peserta**: penyedia yang punya hasil evaluasi (urut peringkat) ∪ yang sudah ber-negosiasi; bila kosong, penyedia lengkap pada pemeriksaan SPH.
- **Berita acara**: unggah → tersimpan di `negosiasi_ba_url` saat Simpan; **Ajukan BA** memakai logika `negosiasi_submit_ba` modul `evaluasi` (status `pending_ba`/`approved` menurut flag `require_ba_approval` + `startApproval`); setelah itu data terkunci.
- Status penyedia hanya penanda (tidak membuat tahap/penetapan otomatis). Tabel: kolom detail pada `negosiasi` + `negosiasi_rincian` (skrip `158_alter_negosiasi_detail.sql`); aksi `nego.get|detail|simpan|ba_upload|ba_ajukan` (RBAC `nego_*`). Impor Excel rincian, modul approval/rekap, dan cetak BA di luar cakupan.

## Tahap Penetapan Pemenang — ranking, penetapan, detail pemenang (acuan eproc-pid `final-evaluation`)
Panel `components/penetapan/PenetapanBody.vue` menampilkan **ranking hasil evaluasi** (`evaluasi_hasil`; harga tidak dibaca/ditampilkan, mengikuti acuan) dengan tombol **Rekomendasikan**; bila sudah direkomendasikan muncul kartu calon pemenang + **Tetapkan Pemenang**; bila `ditetapkan` tampil **kartu pemenang** (piala, lencana Pemenang Terpilih) dengan rincian pekerjaan, lingkup, penyedia, alamat, NPWP, PIC, email, telepon, **Unduh SPP** (+ nomor/tanggal surat), tanggal penetapan, dan penetap (nama + jabatan).
- Dialog `PenetapanDialog.vue` (`AppFormDialog` + `AppFileDropzone`): nomor surat, tanggal surat, **berkas SPP (wajib)**, nama + jabatan penetap, catatan; tanggal penetapan dicatat otomatis.
- Aturan: rekomendasi hanya untuk penyedia yang ada di hasil evaluasi (boleh dari draft/direkomendasikan/pending_approval/dibatalkan); penetapan wajib setelah rekomendasi dan hasil evaluasi ada; **Batalkan Penetapan** (alasan wajib; ditolak bila paket sudah punya kontrak) mengubah status ke `dibatalkan` sehingga pemenang dapat dipilih ulang dan penilaian teknis dapat dibuka kembali.
- Logika: `_shared/eprocPenetapanService.ts` + `eprocPenetapanHelpers.ts` (tes murni). Tabel: kolom surat/penetap/pembatalan pada `penetapan` (skrip `159_alter_penetapan_detail.sql`); aksi `penetapan.get|rekomendasi|tetapkan|spp_upload|batal` (RBAC `penetapan_*`). Assign PIC dan stub approval tetap di modul `penetapan`; Nota Dinas/Laporan Penetapan di luar cakupan.

## Tahap Masa Sanggah — pencatatan, dokumen, keputusan (acuan eproc-pid `BiddingSanggahAdd` + `EvaluasiSanggah`)
Panel `components/sanggah/SanggahBody.vue` menampilkan penanda masa sanggah (berjalan/tidak), hitungan sanggah per status, dan tabel sanggah (penyedia, NIB, alasan, jumlah dokumen, tanggal, status, tombol **Tinjau**) beserta tombol **Catat Sanggah**. Dialog `SanggahDialog.vue` (`AppFormDialog` + `AppFileDropzone`): mode **catat baru** (penyedia + alasan) lalu lanjut ke mode **tinjau** dengan **Informasi Penyedia** (identitas + klasifikasi usaha: KBLI/bidang/wilayah), **Alasan & Dokumen Sanggah** (daftar dokumen, tambah/hapus: jenis, keterangan, nomor, tanggal, berkas) dan **Keputusan**.
- **Alur status**: `diajukan` → (opsional **Mulai tinjau** = `diproses`) → **Diterima (sesuai)** atau **Ditolak (tidak sesuai)**; keterangan keputusan wajib untuk diterima/ditolak; setelah diputuskan data (alasan, dokumen, keputusan) terkunci; penyedia diberi notifikasi.
- **Aturan**: sanggah baru hanya dapat dicatat saat tahap Masa Sanggah berstatus berjalan dan penyedia adalah peserta pengadaan (hasil evaluasi ∪ negosiasi ∪ pernah menyanggah). Opsi **Batalkan penetapan pemenang** pada keputusan *diterima* membatalkan penetapan `ditetapkan` paket (alasan terisi otomatis) bila belum ada kontrak; tender ulang tetap manual dari modul Paket. Berbeda dari acuan yang menggagalkan seluruh kegiatan.
- Logika: `_shared/eprocSanggahService.ts` + `eprocSanggahHelpers.ts` (tes murni). Tabel: kolom keputusan pada `sanggah` + `sanggah_dokumen` (skrip `160_alter_sanggah_dokumen.sql`); aksi `sanggah.get|detail|catat|dokumen_upload|dokumen_delete|putuskan` (RBAC `sanggah_*`). Antarmuka penyedia, banding berjenjang, dan cetak jawaban sanggah di luar cakupan.

## Tahap PO/SPK — kontrak, PO/SPK, termin, dokumen SPK (acuan eproc-pid tahap `contract`)
Panel `components/spk/SpkBody.vue` menampilkan empat kartu ringkas (Dokumen, Kontrak, Termin, Status PO/SPK), catatan akses (aksi SPK hanya untuk tim pengadaan/legal), kartu **Detail Kontrak** (penyedia pemenang, nomor, pekerjaan, lingkup, nilai, mulai/selesai, status), kartu **PO/SPK** dengan tabel **Termin** pembayaran, dan daftar **Dokumen SPK** (versi, tipe, nama, lihat, hapus). Dialog `AppFormDialog`: `SpkKontrakDialog` (nomor, nilai, tanggal), `SpkPoDialog` (nominal, status, lingkup, tabel termin dengan total/selisih), `SpkDokumenDialog` (tipe, nama, keterangan, berkas).
- **Alur**: *Buat Kontrak* dari penetapan `ditetapkan` (nilai awal = HPS paket, pola penutupan dari flag tenant, seperti `kontrak_insert`) → *Ubah Data Kontrak* → *PO/SPK* (menaikkan kontrak draft → berjalan) → *Dokumen SPK* (versi kontrak draft/revisi/addendum, nomor otomatis). Data terkunci bila kontrak `selesai`/`dibatalkan`.
- **Termin** (`po_spk_termin` JSONB): nama wajib, persen 0–100, total persen ≤ 100%, total nominal ≤ nominal PO/SPK; hanya `developer`/`tim-pengadaan` yang boleh mengubah (selaras modul `kontrak`). Aksi SPK (`spk_*`) juga diberikan ke grup `legal` bila ada; `executive` hanya baca.
- Logika: `_shared/eprocSpkService.ts` + `eprocSpkHelpers.ts` (tes murni). Tabel: kolom `kontrak_versi_nama/ket` (skrip `161_alter_kontrak_spk_detail.sql`); aksi `spk.get|kontrak_buat|kontrak_ubah|simpan|dokumen_upload|dokumen_delete` (RBAC `spk_*`). Agreement/BAST/Kick Off/TTE tetap di modul `kontrak`; jenis dokumen dinamis, akta direksi, adendum bernilai, dan cetak SPK di luar cakupan.

## Option / action
`aanwijzing.get|upsert|presensi_set|presensi_verifikasi|tanya_insert|jawab|finalisasi_set|berkas_upload|berkas_delete` (RBAC `aanwijzing_*`), `data.list`, `proses.get`, `tahap.get`, `paket.publish`, `stage.open|close|submit|summary` (RBAC granular `stage_{kode}_{aksi}`).

## Tabel
Dibaca: `paket`, `paket_detail`, `paket_tahap`, `md_tahap`, `md_metode_tahap`, `paket_persyaratan`, `paket_dokumen`, `paket_vendor`, `tender_undangan`, `aanwijzing*`, `bidding_ronde`, `bidding_submission` (harga hanya bila tidak disegel), `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `penetapan`, `sanggah`, `kontrak`, `po_spk`. Ditulis: `paket`, `paket_detail`, `paket_status_history`, `paket_tahap` (lewat stage engine), `audit_log`.

## Hubungan modul
Layanan di `apps/mod/_shared/eprocPaketProsesService.ts` dan `eprocPaketStageService.ts`; modul tidak mengimpor modul lain. Skrip registrasi: `docs/database/script/153_insert_paket_detail_module.sql`.

## Batas tanggung jawab
Entri skor, konfigurasi ronde, keputusan sanggah, pembuatan SPK/kontrak tetap di modul masing-masing.
