# SPEC: stage-kualifikasi

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang B) + remap katalog 268 |
| Requirement | FSD-4.2 (tahap Kualifikasi: skor + passing grade) |

## Tujuan Modul
Menu sendiri untuk tahap **Kualifikasi** (`tahap_kode = kualifikasi`): menilai kualifikasi penyedia dan menetapkan lolos/tidak lolos berdasarkan skor dan ambang lulus (passing grade). Satu tahap kualifikasi per paket. Mesin di `_shared/eprocKualifikasiService.ts`. **UI** daftar dan detail hanya untuk **panitia** (`tim-pengadaan`); alur penyedia (unggah dokumen, hasil sendiri) direncanakan di modul vendor terpisah — API/RBAC penyedia di backend tetap ada.

Modul lama `stage-prakualifikasi` / `stage-pascakualifikasi` digabung ke `stage-kualifikasi` (skrip `269_rename_stage-prakualifikasi_to_stage-kualifikasi.sql`).

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, atur penilaian (ambang lulus, jadwal, status), nilai per kriteria, putuskan lolos/tidak lolos, hapus dokumen |
| `vendor` | (Backend/RBAC) unggah/hapus dokumen dan lihat hasil sendiri — **bukan** lewat UI modul ini; modul vendor terpisah (belum) |

## Flow
1. **Daftar** (`kualifikasi_list`): satu baris = satu tahap kualifikasi pada paket diumumkan. Kartu ringkasan, filter tahun + status + cari, urut server, paginasi, export CSV. Aksi cepat **Atur penilaian**.
2. **Atur penilaian** (`upsert`, panitia): ambang lulus (bawaan `tenant_config.passing_grade_kualifikasi` / legacy `passing_grade_prakualifikasi`, selain itu 70), jadwal, catatan, status `draft` → `berjalan` → `selesai`. Nomor `KUAL-{tahun}-{urut}` otomatis.
3. **Nilai** (`nilai_set`): nilai 0–100 per kriteria → skor akhir berbobot; tanpa kriteria, skor langsung.
4. **Putuskan** (`keputusan_set`): lolos / tidak lolos / menunggu (aturan alasan sama seperti sebelumnya).
5. **Dokumen** (penyedia, API): unggah ke folder sendiri (maks. 30).
6. Dibuka dari detail paket / kertas kerja lewat "Buka Kualifikasi" (payload `paket_tahap_id`).

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia dari `vendor_user`.
- Peserta = undangan ∪ yang sudah punya baris penilaian; tanpa baris = **menunggu**.
- Keputusan dan unggah dokumen hanya saat status `berjalan`; tutup tahap di `paket` / `procurement-process` mensyaratkan semua diputuskan.

## Tabel DB
### Ditulis
`kualifikasi`, `kualifikasi_peserta`, `kualifikasi_nilai`, `kualifikasi_dokumen`, `audit_log`.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `md_kriteria_evaluasi`, `tenant_config`, `tender_undangan`, `paket_vendor`, `vendor`, `vendor_detail`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `kualifikasi_list` / `kualifikasi_get` | Daftar + ringkasan / detail | idem |
| `kualifikasi_upsert` (log) | Atur penilaian | developer, tim-pengadaan |
| `kualifikasi_nilai_set` (log) | Simpan penilaian | developer, tim-pengadaan |
| `kualifikasi_keputusan_set` (log) | Putuskan | developer, tim-pengadaan |
| `kualifikasi_dokumen_upload` (log) | Unggah dokumen | vendor |
| `kualifikasi_dokumen_delete` (log) | Hapus dokumen | developer, tim-pengadaan, vendor (milik sendiri) |

Registrasi historis: `175_register_kualifikasi_modules.sql`. Rename modul/action: `269_rename_stage-prakualifikasi_to_stage-kualifikasi.sql`. Tautan katalog: `md_tahap_module` → `stage-kualifikasi`.

## Event/Notifikasi
Dokumen diunggah → notifikasi PIC paket; keputusan → notifikasi penyedia (tautan modul `stage-kualifikasi`).

## Dependensi Helper `_shared`
`eprocKualifikasiService`, `eprocKualifikasiHelpers` (+tes), `eprocTahapContext`, `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers`.

## Batas tanggung jawab
Tidak mengatur peserta Bidding otomatis dari hasil gugur; buka/tutup tahap tetap di `paket` / `procurement-process`.
