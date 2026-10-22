# SPEC: stage-pascakualifikasi

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 174 dan 175) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang B) |
| Requirement | FSD-4.2 (tahap Pascakualifikasi: verifikasi kualifikasi setelah harga diketahui) |

## Tujuan Modul
Menu sendiri untuk tahap **Pascakualifikasi** (`tahap_kode = pascakualifikasi`): memverifikasi dan menilai kualifikasi penyedia **setelah** harga diketahui dan menetapkan lolos/tidak lolos berdasarkan skor dan ambang lulus (passing grade). Modul ini berbagi mesin dan tabel dengan `prakualifikasi` (`_shared/eprocKualifikasiService.ts`); keduanya dibedakan oleh kode tahap. Satu modul melayani **panitia** (`tim-pengadaan`) dan **penyedia** (`vendor`, own-data).

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, atur penilaian (ambang lulus, jadwal, status), nilai per kriteria, putuskan lolos/tidak lolos, hapus dokumen |
| `vendor` | Own-data: hanya paket yang diikuti dan sudah diatur; unggah/hapus dokumen kualifikasi selama penilaian `berjalan` dan belum diputuskan; lihat hasil sendiri setelah diputuskan. **Tidak** melihat penyedia lain |

## Flow
1. **Daftar** (`pascakualifikasi_list`): satu baris = satu tahap pascakualifikasi pada paket diumumkan. Kartu ringkasan (total, belum diatur, berjalan, selesai), filter tahun + status + cari, urut server (whitelist), paginasi, export CSV. Panitia melihat jumlah lolos/tidak lolos/menunggu; penyedia hanya status dan hasil miliknya.
2. **Atur penilaian** (`upsert`, panitia): ambang lulus (bawaan dari `tenant_config.passing_grade_pascakualifikasi`, selain itu 70; dapat diubah per paket-tahap), jadwal, catatan, status `draft` → `berjalan` → `selesai`. Nomor `PASCA-{tahun}-{urut}` otomatis. Status `selesai` hanya bila semua penyedia dinilai sudah diputuskan.
3. **Nilai** (`nilai_set`): nilai 0–100 per kriteria (kriteria dari `md_kriteria_evaluasi` tahap ini, dikelola di Master Tahap) → skor akhir = rata-rata berbobot, dihitung bila **semua** kriteria terisi; bila tahap belum punya kriteria, panitia mengisi skor langsung. Mengubah skor membatalkan keputusan sebelumnya.
4. **Putuskan** (`keputusan_set`): lolos / tidak lolos / menunggu. Tidak lolos wajib beralasan; lolos dengan skor di bawah ambang (atau belum ada skor) wajib beralasan sebagai pengecualian. Penyedia diberi tahu.
5. **Dokumen** (penyedia): unggah dokumen kualifikasi (maks. 30/penyedia) ke folder sendiri.
6. Dibuka dari detail paket lewat "Buka Pascakualifikasi" (payload `paket_tahap_id` membuka detail langsung).

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia dari `vendor_user`; penyedia wajib terdaftar pada paket (`tender_undangan`).
- Peserta = undangan/apply (`tender_undangan`, sama dengan gerbang penyedia) ∪ yang sudah punya baris penilaian. Penyedia tanpa baris penilaian dihitung **menunggu** pada daftar dan syarat tutup tahap.
- Pengaturan berstatus `draft` belum terlihat oleh penyedia (ambang lulus dan catatan masih tertutup). Penilaian boleh dimulai saat `draft`, tetapi **keputusan lolos/tidak lolos** dan pemberitahuan ke penyedia hanya saat `berjalan`.
- Pengaturan yang disimpan tanpa mengirim field tertentu (jadwal, catatan, status) mempertahankan nilai lama.
- Penilaian/keputusan/hapus dokumen ditolak bila pengaturan belum ada atau sudah `selesai`.
- Penyedia: unggah hanya saat `berjalan` dan sebelum diputuskan; hasil dan skor baru terlihat setelah diputuskan.
- **Tutup tahap** di modul `paket` mensyaratkan pengaturan ada, ada penyedia dinilai, dan tidak ada yang `menunggu` (`cekBisaTutup`, dipakai StageModule `kualifikasi` di `paket`). Buka/tutup tahap tetap di `paket`.
- Hasil **tidak** otomatis mengubah peserta ronde e-Bidding/undangan; penyedia gugur harus dikeluarkan manual oleh panitia (di luar lingkup versi ini).

## Tabel DB
### Ditulis (skrip 174)
`kualifikasi` (1 per paket-tahap), `kualifikasi_peserta` (skor + keputusan), `kualifikasi_nilai` (nilai per kriteria, snapshot nama + bobot), `kualifikasi_dokumen`, `audit_log`.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `md_kriteria_evaluasi`, `tenant_config`, `tender_undangan`, `paket_vendor`, `bidding_submission`, `vendor`, `vendor_detail`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `pascakualifikasi_list` / `pascakualifikasi_get` | Daftar + ringkasan / detail | idem |
| `pascakualifikasi_upsert` (log) | Atur penilaian | developer, tim-pengadaan |
| `pascakualifikasi_nilai_set` (log) | Simpan penilaian | developer, tim-pengadaan |
| `pascakualifikasi_keputusan_set` (log) | Putuskan | developer, tim-pengadaan |
| `pascakualifikasi_dokumen_upload` (log) | Unggah dokumen | vendor |
| `pascakualifikasi_dokumen_delete` (log) | Hapus dokumen | developer, tim-pengadaan, vendor (milik sendiri) |

Registrasi + RBAC + tautan `md_tahap_module`: `docs/database/script/175_register_kualifikasi_modules.sql`.

## Event/Notifikasi
Dokumen diunggah penyedia → notifikasi ke PIC paket; keputusan → notifikasi ke penyedia (non-kritis, tautan modul `stage-pascakualifikasi`).

## Dependensi Helper `_shared`
`eprocKualifikasiService`, `eprocKualifikasiHelpers` (+tes), `eprocTahapContext`, `eprocAanwijzingHelpers` (parser teks), `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Buka/tutup/lewati tahap (`paket`), pemetaan tahap ke metode (`master-pemetaan`), pengelolaan kriteria (`master-tahap`), pengeluaran penyedia gugur dari ronde.
