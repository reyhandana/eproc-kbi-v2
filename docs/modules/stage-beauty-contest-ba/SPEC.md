# SPEC: stage-beauty-contest-ba

## Tujuan Modul

Penyusunan **Berita Acara Beauty Contest** per sesi/penyedia. Dibuka sebagai **dialog** (`onmenu=0`) lewat `useStageBeautyContestBa` dari ruang kerja `stage-beauty-contest-process`, kertas kerja `procurement-process`, dan daftar `stage-beauty-contest`. Payload: `beauty_contest_sesi_id` (wajib), `paket_id`, `paket_tahap_id`, `paket_kode`, `paket_judul`.

## Flow

1. `ba_get` → status boleh-dibuat (hanya sesi `selesai`; `dijadwalkan`/`berlangsung`/`dibatalkan` ditolak), ringkasan kehadiran/skor, isian tersimpan, dokumen terakhir.
2. Panitia mengisi nomor, tempat (wajib), pembahasan, kesimpulan → **Buat/Perbarui Berita Acara** (`ba_simpan`).
3. Server membuat **.docx** (`ba-docx.ts`, tanpa dependensi; ZIP deflate + WordprocessingML), menyimpannya sebagai `beauty_contest_berkas` jenis `berita_acara` (satu per sesi; simpan ulang = dokumen diganti), dan menyimpan isian + cuplikan penilaian beku (`ba_ringkasan`) di `beauty_contest_ba`.
4. Event `fw:beauty-contest-ba-saved` `{ beauty_contest_sesi_id }`.

Dokumen: judul, nomor, paragraf pembuka (hari/tanggal WIB, tempat, metode, paket, penyedia), tabel pelaksanaan (penyedia, kehadiran, waktu aktual), tabel penilaian (skor, jadwal presentasi, catatan), pembahasan, kesimpulan, penutup, blok tanda tangan tim pengadaan (`paket_tim` peran `pengadaan`; cadangan PIC sesi).

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh |

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `beauty_contest_sesi`, `beauty_contest`, `paket`, `paket_tahap`, `paket_tim`, `vendor`, `fw_users` | ✅ | – |
| `beauty_contest_berkas` | ✅ | ✅ (`berita_acara`) |
| `beauty_contest_ba` | ✅ | ✅ |
| `audit_log` | – | ✅ (`ba_buat` / `ba_ubah`) |

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk |
| `ba_get` | ba | get | Bahan dialog |
| `ba_simpan` | ba | simpan | Simpan + hasilkan .docx |

## Batas Tanggung Jawab

Bukan tanda tangan elektronik; dokumen dicetak/ditandatangani di luar sistem. Penyedia tidak punya akses.

## SQL

- `docs/database/script/256_beauty_contest_sesi_per_vendor.sql` — tabel `beauty_contest_ba`
- `docs/database/script/257_beauty_contest_modul_per_vendor.sql` — registrasi modul & action
