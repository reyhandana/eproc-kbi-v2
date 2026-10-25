# SPEC: stage-evaluasi

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 176) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang C) |
| Requirement | FSD-4.2 (tahap Evaluasi), FSD-5.4 |

## Tujuan Modul
Menu sendiri untuk tahap **Evaluasi** (`tahap_kode = evaluasi`): daftar paket dengan status penilaian, lalu matriks penilaian dinamis (parameter berbobot, sub-penilaian, nilai per penyedia) yang dihitung menjadi skor akhir dan peringkat. Hasil final disalin ke `evaluasi_hasil` untuk penetapan pemenang. **Khusus panitia** (`tim-pengadaan`); penyedia tidak punya akses.

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, simpan draf, finalisasi, buka kembali |
| `executive` | Baca saja: daftar dan detail |

## Flow
1. **Daftar** (`evaluasi_list`): satu baris = satu tahap pada paket diumumkan. Kartu ringkasan (total, belum dinilai, draf, final), filter tahun + status + cari, urut server (whitelist), paginasi, export CSV. Kolom: jumlah parameter, penyedia yang mengirim penawaran, pemenang sudah ditetapkan, tanggal final.
2. **Detail** (`evaluasi_get`): matriks penilaian. Peserta = penyedia yang mengirim penawaran dan tidak dinyatakan "tidak lengkap" pada pemeriksaan SPH.
3. **Simpan** (`simpan`): menyinkronkan parameter/sub (id tersimpan dipertahankan), nilai 0–100 per sub × penyedia; skor dihitung server (nilai parameter = rata-rata sub terisi; skor parameter = nilai × bobot ÷ 100; hasil akhir = jumlah skor parameter).
4. **Finalisasi** (`final`): total bobot harus 100%, semua nilai penyedia terisi; menyalin peringkat ke `evaluasi_hasil` dan mengunci data.
5. **Buka kembali** (`buka`): hanya bila pemenang belum ditetapkan; menghapus hasil bersumber penilaian teknis dan mengembalikan ke draf.
6. Dibuka dari detail paket lewat "Buka Evaluasi".

### Aturan server
- Simpan, finalisasi, dan buka kembali mengunci header penilaian dalam transaksi dan memeriksa ulang status final (cegah dua panitia bekerja bersamaan). Daftar tetap tampil meski tabel penetapan/penawaran belum ada.
- RBAC per action; layanan menolak aktor penyedia. Rumus dan validasi murni di `_shared/eprocPenilaianMath.ts` (dipakai server dan browser).
- **Buka/tutup tahap tetap di `paket`** (tutup tahap di sini bersifat peringatan lunak bila belum ada hasil).

## Tabel DB
### Ditulis
`evaluasi_penilaian`, `evaluasi_penilaian_head`, `evaluasi_penilaian_sub`, `evaluasi_penilaian_nilai`, `evaluasi_hasil`, `audit_log`.
> Dualitas: tabel `evaluasi_*` juga dibaca/ditulis modul `evaluasi` (mesin formula) dan tahap di `paket`. Logika: `_shared/eprocStageEvaluasiService.ts`.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `bidding_submission`, `bidding_ronde`, `penawaran_pemeriksaan`, `penetapan`, `vendor`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, executive |
| `evaluasi_list` / `evaluasi_get` | Daftar + ringkasan / detail | idem |
| `evaluasi_simpan` (log) | Simpan draf | developer, tim-pengadaan |
| `evaluasi_final` (log) | Finalisasi | developer, tim-pengadaan |
| `evaluasi_buka` (log) | Buka kembali | developer, tim-pengadaan |

Registrasi: `docs/database/script/176_register_evaluasi_teknis_negosiasi_modules.sql` (nama saat seed). Rename live: `266_rename_stage-evaluasi-teknis_to_stage-evaluasi.sql`.

## Dependensi Helper `_shared`
`eprocStageEvaluasiService`, `eprocPenilaianMath` (+tes), `eprocTahapContext`, `fwModuleHelpers`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Buka/tutup tahap (`paket`), mesin formula evaluasi lain (`evaluasi`), penetapan pemenang (`penetapan`).
