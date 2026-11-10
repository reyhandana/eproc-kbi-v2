# Design: Pengumuman — publikasi, undangan, pendaftaran

**Status:** Disetujui (chat 2026-11-10)
**Keputusan:** Cara 1 — tab kertas kerja sebagai ringkasan; isian tetap di form tahap.

## Ringkas

Tahap Pengumuman di `procurement-process` punya tiga blok berurutan: publikasi, undangan, pendaftaran. Pendaftaran selalu ada dan punya periode sendiri. Vendor yang mendaftar tampil sebagai tabel di tab ini. Panitia hanya melihat profil dan dokumen. Keputusan lolos tetap di tahap Kualifikasi, dan tahap itu tidak diubah di pekerjaan ini.

## Saklar

Kolom baru `paket.pakai_publikasi` (`boolean NOT NULL DEFAULT false`).

| Metode | Publikasi | Undangan |
|---|---|---|
| `tender` | Selalu `true`. Tidak ada saklar di form. | Tidak ada |
| Selain `tender` (`tender-terbatas`, `penunjukan-langsung`, `pengadaan-langsung`, metode lain) | Default `false`. Satu saklar di `procurement-paket-edit` | Otomatis. Tidak ada saklar |

`procurement-paket-edit` memaksa `true` saat menyimpan paket tender, meskipun klien mengirim `false`.

Saklar tidak bisa dimatikan bila pengumuman pernah diterbitkan: status `diterbitkan` atau `ditarik`, atau `pengumuman_diterbitkan_pada` terisi. Menyala dari mati tetap boleh selama tahap belum ditutup.

## Data

Tabel `paket_pengumuman` menambah:

- `pendaftaran_mulai timestamptz NULL`
- `pendaftaran_batas_akhir timestamptz NULL`

Baris pengumuman boleh tersimpan sebagai `draf` hanya untuk menyimpan periode. Tidak wajib terbit bila `pakai_publikasi` mati.

Skrip: `docs/database/script/488_paket_pengumuman_pendaftaran.sql` (DDL kolom di atas + aksi `pengumuman_pendaftar_dokumen` pada modul `procurement-process`, grant `developer` dan `tim-pengadaan`).

## Layar

| Layar | Peran |
|---|---|
| `procurement-paket-edit` | Saklar publikasi, hanya bila `metode_kode` bukan `tender` |
| `stage-pengumuman-edit` | Materi publikasi bila saklar menyala, plus periode pendaftaran selalu |
| `stage-pengumuman-email` | Kirim undangan, hanya bila bukan tender |
| Tab Pengumuman di `procurement-process` | Tiga blok ringkasan + tabel pendaftar. Tidak menulis lolos/tidak lolos |

Tombol **Buka Tahap** dan **Tutup Tahap** tetap di hero.

**Publikasi** tampil bila `pakai_publikasi`. Isi: status tayang, nomor, judul, periode tayang. Tombol **Ubah Pengumuman** membuka `stage-pengumuman-edit`.

**Undangan** tampil bila bukan tender. Isi: jumlah vendor, email terkirim, cuplikan daftar undang (tetap dipotong 8 baris). Tombol **Kirim Undangan** membuka `stage-pengumuman-email`. Vendor yang baru diundang dan belum daftar ulang tidak masuk tabel pendaftar.

**Pendaftaran** selalu tampil. Isi: periode, dan status pintu (sedang menerima, atau belum, plus alasan).

**Tabel pendaftar** di blok pendaftaran: semua `paket_apply` berstatus `diajukan` untuk paket itu (tanpa potongan 8). Kolom: nama, email, waktu daftar. Aksi: **Lihat profil** membuka tab `vendor-profile-view`; **Lihat dokumen** membuka panel di tab ini (daftar kiri, `AppFilePreview` kanan) lewat action `pengumuman_pendaftar_dokumen`. Kosong: belum ada yang mendaftar.

Form `stage-pengumuman-edit`:

- Periode pendaftaran selalu ada. **Simpan** boleh menyimpan periode meski status masih draf.
- Bila publikasi menyala: judul, uraian, periode tayang, narahubung, lampiran, **Terbitkan**, **Tarik** tetap seperti sekarang.
- Bila publikasi mati: materi publikasi dan tombol terbitkan tidak ditampilkan.
- Menulis hanya saat tahap Pengumuman `ongoing`.
- Setelah modal ditutup, tab memuat ulang lewat event `fw:pengumuman-saved` / `fw:pengumuman-email-saved`.

## Aturan server

Satu helper murni `apps/mod/_shared/eprocPengumumanGate.ts`. Tab, form, portal pendaftaran, dan tutup tahap memakai helper ini.

**Periode.** Kedua tanggal kosong boleh. Salah satu saja ditolak. `pendaftaran_batas_akhir` harus setelah `pendaftaran_mulai`.

**Terbitkan** ditolak bila `pakai_publikasi` mati.

**Vendor boleh mendaftar** (`applyGet` dan `applySubmit` di `eprocPaketPekerjaan/service.ts`) bila semua benar:

- Tahap Pengumuman `ongoing`.
- Waktu sekarang di dalam periode (batas inklusif).
- Bila `pakai_publikasi`: status pengumuman `diterbitkan`.
- Bila bukan tender: vendor itu punya `tender_undangan` berstatus email `terkirim` pada paket yang sama.

Tender tidak mensyaratkan undangan. Saringan kelayakan yang sudah ada (termasuk KBLI) tetap berjalan. Di luar syarat, portal menolak dengan alasan yang bisa dibaca penyedia: periode belum diisi, periode belum mulai, periode sudah lewat, pengumuman belum terbit, atau undangan belum terkirim.

**Tutup tahap** ditolak bila:

- periode pendaftaran belum lengkap (dua tanggal terisi dan urut);
- `pakai_publikasi` dan status bukan `diterbitkan`;
- bukan tender dan belum ada satu pun undangan `terkirim`.

Tahap boleh ditutup meskipun periode masih berjalan dan belum ada pendaftar. Tidak ada syarat jumlah pendaftar.

`pengumuman_ringkas` mengembalikan `pakai_publikasi`, tampil/sembunyi tiap blok, periode, alasan pintu, `close_blockers`, dan daftar pendaftar. `validateClose` di `stages/pengumuman.ts` memanggil helper yang sama.

Pesan penolakan memakai bahasa panitia atau penyedia, tanpa nama tabel.

## Di luar lingkup

- Mengubah sumber peserta atau keputusan lolos di tahap Kualifikasi.
- Menunggu periode habis sebelum tahap boleh ditutup.
- Saklar undangan.

## Pengujian

Tes murni `eprocPengumumanGate.test.ts`:

- Tender: publikasi wajib, undangan tidak diminta, daftar diizinkan di dalam periode bila sudah terbit.
- Selain tender, publikasi mati: cukup undangan `terkirim` untuk vendor itu dan periode sedang berjalan.
- Selain tender, publikasi nyala: undangan terkirim dan status `diterbitkan` keduanya wajib.
- Periode kosong, belum mulai, atau sudah lewat menolak dengan alasan yang sesuai.
- Tutup tahap menolak bila periode belum lengkap, publikasi yang dipakai belum terbit, atau bukan tender tanpa undangan terkirim.
- Tutup tahap lolos bila periode masih berjalan dan belum ada pendaftar, selama syarat tutup terpenuhi.
- Saklar tidak bisa dimatikan setelah pernah diterbitkan.
- Pasangan tanggal: keduanya kosong lolos; salah satu ditolak; batas akhir harus setelah mulai.

`validateClose` tahap Pengumuman memakai helper yang sama, bukan salinan aturan di handler.
