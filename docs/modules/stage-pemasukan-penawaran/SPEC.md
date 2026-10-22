# SPEC: stage-pemasukan-penawaran

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 173) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang B, tahap pertama) |
| Requirement | FSD-4.2 (tahap Pemasukan SPH), FSD-5.2 (aturan ronde e-Bidding) |

## Tujuan Modul
Menu sendiri untuk tahap **Pemasukan Surat Penawaran Harga (SPH)** (`tahap_kode = penawaran_harga`): daftar tahap per paket dengan ringkasan penyedia yang mengirim, lalu detail untuk membuka penawaran tersegel dan memeriksa kelengkapan (panitia), serta mengirim/memperbarui penawaran (penyedia). Satu modul melayani **panitia** (`tim-pengadaan`) dan **penyedia** (`vendor`, own-data).

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, buka penawaran, periksa (verifikasi dokumen, rincian harga, koreksi harga/TKDN, keputusan lengkap/revisi/tidak lengkap) |
| `vendor` | Own-data: hanya paket yang diikuti dan tahap yang sudah dimulai; kirim/perbarui penawaran (harga tersegel + dokumen), unggah dokumen, lihat status pemeriksaan sendiri. **Tidak** melihat HPS maupun penawaran penyedia lain |

## Flow
1. **Daftar** (`penawaran_list`): satu baris = satu tahap `penawaran_harga`. Kartu ringkasan, filter tahun + status (belum/diperiksa/selesai) + cari, urut server (whitelist), paginasi, export CSV. Panitia melihat jumlah penyedia masuk/lengkap/perlu revisi dan HPS; penyedia melihat status penawarannya sendiri.
2. **Detail** (`penawaran_get`): panitia — tab Peserta & Pemeriksaan (harga disamarkan selama tersegel) dan Ronde; penyedia — ronde, penawaran saya, hasil pemeriksaan.
3. Panitia: **Buka Penawaran** (unseal; hanya setelah ada ronde ditutup berisi penawaran tersegel), lalu **Periksa** per penyedia (wizard: identitas, verifikasi dokumen, rincian harga, koreksi harga/TKDN, keputusan). Keputusan "lengkap" mensyaratkan semua dokumen terverifikasi dan harga terisi; penyedia diberi tahu.
4. Penyedia: **Kirim/Perbarui Penawaran** selama tahap `ongoing` dan ronde berjalan; kirim ulang membuka kembali pemeriksaan.
5. Dibuka dari detail paket lewat "Buka Pemasukan Penawaran" (payload `paket_tahap_id` membuka detail langsung).

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia selalu dari `vendor_user`; penyedia wajib terdaftar pada paket (`tender_undangan`).
- Kirim penawaran divalidasi di server: peserta ronde `included`, ronde `ongoing` dalam jendela waktu, wajib dokumen/harga, ceiling dan wajib perbaikan harga (`_shared/eprocBiddingRules.ts`).
- Berkas penyedia hanya dari `/storage/vendor/{vendor_id}/`; harga/TKDN/dokumen tidak terlihat selama tersegel; HPS tidak pernah dikirim ke penyedia.
- **Pembuatan ronde standar saat tahap dibuka dan penutupan ronde saat tahap ditutup tetap di modul `paket`** (`stages/penawaran_harga/ronde.ts`); modul ini tidak mengubah `paket_tahap`.

## Tabel DB
### Ditulis
`bidding_submission`, `bidding_submission_dokumen`, `penawaran_pemeriksaan`, `penawaran_rincian`, `audit_log`.
> Dualitas: tabel `bidding_*` dimiliki modul `stage-bidding`; tahap SPH di `paket` dan `paket-pekerjaan` juga menulisnya. Logika bersama: `_shared/eprocPenawaranService.ts`.
### Dibaca
`paket`, `paket_tahap`, `paket_item`, `md_tahap`, `bidding_ronde`, `bidding_ronde_peserta`, `tender_undangan`, `paket_vendor`, `vendor`, `vendor_detail`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, vendor |
| `penawaran_list` / `penawaran_get` | Daftar + ringkasan / detail | idem |
| `penawaran_submission_buka` (log) | Buka penawaran | developer, tim-pengadaan |
| `penawaran_periksa_get` | Detail pemeriksaan penyedia | developer, tim-pengadaan |
| `penawaran_dokumen_verifikasi` (log) | Verifikasi dokumen | developer, tim-pengadaan |
| `penawaran_rincian_set` (log) | Rincian harga | developer, tim-pengadaan |
| `penawaran_harga_koreksi` (log) | Koreksi harga/TKDN | developer, tim-pengadaan |
| `penawaran_periksa_set` (log) | Keputusan pemeriksaan | developer, tim-pengadaan |
| `penawaran_submit` (log) | Kirim penawaran | vendor |
| `penawaran_dokumen_upload` (log) | Unggah dokumen penawaran | vendor |
| `penawaran_rincian_import` | Baca rincian dari berkas xlsx/csv (tidak menyimpan) | vendor |
| `penawaran_rincian_template` | Template Excel rincian berisi item paket tanpa harga | vendor |

Registrasi + RBAC + tautan `md_tahap_module`: `docs/database/script/173_register_pemasukan_penawaran_module.sql`.

## Event/Notifikasi
Penawaran masuk/diperbarui → notifikasi ke PIC paket; keputusan pemeriksaan → notifikasi ke penyedia (non-kritis, tautan modul `stage-pemasukan-penawaran`).

## Dependensi Helper `_shared`
`eprocPenawaranService`, `eprocPenawaranHelpers` (+tes), `eprocBiddingRules`, `eprocAanwijzingHelpers` (parser teks/enum), `eprocTahapContext`, `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Konfigurasi ronde e-Bidding dan filter peserta (`bidding`), buka/tutup tahap dan pembuatan ronde standar (`paket`), evaluasi dan penetapan pemenang.

## Rincian harga penyedia
`penawaran_submit` menerima `rincian[]`; bila ada, server menimpa seluruh `penawaran_rincian` penawaran itu dan menetapkan harga = total subtotal (klien tidak menentukan harga). Kunci `rincian` tidak dikirim → rincian lama dipertahankan. `paket_item_id` yang bukan milik paket diabaikan. Penyedia hanya menerima kerangka item paket tanpa HPS.
