# SPEC — beauty-contest (Beauty Contest)

## Tujuan
Mengelola sesi beauty contest per paket mengikuti konsep eproc-pid: jadwal & acara, kehadiran penyedia yang diverifikasi panitia, penilaian opsional per penyedia, dan berita acara. Tersedia sebagai modul mandiri (daftar lintas paket + detail) dan sebagai panel tahap Beauty Contest di `paket-detail`.

## Aktor
Tim pengadaan (kelola), executive (baca), developer. Penyedia belum diberi hak di modul ini (layanan sudah membatasi penyedia ke datanya sendiri).

## Flow
1. Tahap `beauty_contest` ada pada paket (dari metode). Panitia memilih tahap → **Setup Beauty Contest** (nomor `BC-{tahun}-{urut}`, waktu mulai/selesai, metode, tempat, PIC + WhatsApp, catatan, status).
2. **Daftar Hadir**: peserta = penyedia diundang ∪ kandidat paket ∪ baris beauty contest. Penyedia (atau panitia atas namanya) mengirim kehadiran + keterangan + bukti → status "menunggu"; panitia memverifikasi hadir / tidak hadir / ditolak (alasan wajib untuk tidak hadir/ditolak). Skor, slot presentasi, dan catatan per penyedia diisi panitia (opsional).
3. **Berita Acara**: unggah/hapus berkas (berita acara, materi, notulen).
4. Sesi berstatus `selesai` mengunci kehadiran baru. Daftar modul menampilkan kartu ringkasan, filter tahun/status/kata kunci, urut server (whitelist), paginasi.

## Option / action
Modul `beauty-contest`: `data.list`, `sesi.list|get|upsert`, `presensi.set|verifikasi`, `skor.set`, `berkas.upload|delete`. Panel di `paket-detail`: `beauty_contest.get|upsert|presensi_set|presensi_verifikasi|skor_set|berkas_upload|berkas_delete`. Logika: `_shared/eprocBeautyContestService.ts` + `eprocBeautyContestHelpers.ts` (tes murni).

## Tabel
`beauty_contest_sesi` (baru), `beauty_contest` (+kolom presensi; jadwal/skor/catatan tetap), `beauty_contest_berkas` (baru); dibaca: `paket_tahap`, `paket`, `md_tahap`, `vendor`, `vendor_detail`, `tender_undangan`, `paket_vendor`. Skrip: `155_create_beauty_contest_sesi.sql`.

## Hubungan modul
Tombol "Buka Beauty Contest" dari `paket-detail` (payload `paket_id`, `paket_tahap_id`). Modul `tender` tetap memiliki aksi `beauty_contest_*` lama (per penyedia) yang bekerja pada tabel yang sama.

## Batas tanggung jawab
Tidak mencakup partisipan internal berbasis jabatan, cetak berita acara, atau pembatasan penutupan tahap menurut kehadiran.
