# SPEC: stage-aanwijzing-ba

## Tujuan Modul

Penyusunan **Berita Acara Aanwijzing**. Dibuka sebagai **dialog** (modal, `onmenu=0`) lewat composable `useStageAanwijzingBa` dari:

- hero ruang `stage-aanwijzing-process` (tombol *Buat/Ubah Berita Acara*), dan
- kertas kerja `procurement-process` → kartu Setup Aanwijzing → **Berita Acara** (semua metode).

Payload: `aanwijzing_id` (wajib), `paket_id`, `paket_tahap_id`, `paket_kode`, `paket_judul`, `from_module_id`.

## Flow

1. `ba_get` → status boleh-dibuat, isian tersimpan, butir kandidat (E-Aanwijzing), daftar peserta + kehadiran, dokumen terakhir.
2. Panitia mengisi form → **Buat/Perbarui Berita Acara** (`ba_simpan`).
3. Server menyinkronkan kehadiran/final, **membuat .docx otomatis** (`ba-docx.ts`, tanpa dependensi), menyimpannya sebagai `aanwijzing_berkas` jenis `berita_acara` (satu per aanwijzing; simpan ulang = dokumen diganti) dan menyimpan isian di `aanwijzing_ba`.
4. Event window `fw:aanwijzing-ba-saved` `{ aanwijzing_id }` → ruang E-Aanwijzing memuat ulang kartu unduh.

| Metode | Kapan | Isi |
|--------|-------|-----|
| **E-Aanwijzing** (`hybrid`) | Setelah sesi **ditutup** | Panitia **menyortir** pertanyaan/jawaban forum (hanya yang sudah dijawab; bawaan terpilih semua). Butir terpilih ditandai final (`aanwijzing_final` + teks final), sisanya dicabut. Peserta **otomatis** (lihat presensi otomatis di SPEC `stage-aanwijzing-process`) |
| **Offline / Online** | Setelah **Tandai Selesai** | Panitia menulis tempat, pembahasan, tanya-jawab, kesimpulan; admin **menandai kehadiran** tiap penyedia (`aanwijzing_presensi`: `hadir`/`tidak_hadir`, diverifikasi admin) |

Dokumen: judul, nomor, paragraf pembuka (hari/tanggal WIB, tempat, metode, paket), tabel peserta, pembahasan, tabel tanya-jawab, kesimpulan, penutup, blok tanda tangan tim pengadaan (`paket_tim` peran `pengadaan`; cadangan PIC aanwijzing).

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh |

Penyedia tidak memiliki akses modul ini.

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `aanwijzing`, `paket`, `paket_tahap`, `paket_tim`, `fw_users` | ✅ | – |
| `aanwijzing_presensi` | ✅ | ✅ (tanda hadir admin — offline/online) |
| `aanwijzing_tanya_jawab` | ✅ | ✅ (final saat E-Aanwijzing) |
| `aanwijzing_berkas` | ✅ | ✅ (jenis `berita_acara`) |
| `aanwijzing_ba` | ✅ | ✅ (isian + cuplikan butir/peserta) |
| `audit_log` | – | ✅ (`ba_buat` / `ba_ubah`) |

## Option / Action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk |
| `ba_get` | ba | get | Bahan dialog |
| `ba_simpan` | ba | simpan | Simpan + hasilkan .docx |

## Batas Tanggung Jawab

- Bukan ruang chat/sesi (itu `stage-aanwijzing-process`) dan bukan setup jadwal (`stage-aanwijzing-edit`).
- Bukan tanda tangan elektronik/pengesahan; dokumen dicetak/ditandatangani di luar sistem.
- Meeting yang sudah dibatalkan ditolak (hanya meeting aktif).

## SQL

- `docs/database/script/251_aanwijzing_berita_acara.sql` — tabel `aanwijzing_ba` + registrasi modul & action + hak `developer`/`tim-pengadaan`
