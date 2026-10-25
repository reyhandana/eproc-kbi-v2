# SPEC: stage-bidding

Isi modul ini adalah **Pemasukan Penawaran** (dulu `stage-pemasukan-penawaran`). Bukan mesin ronde e-Bidding lama.

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang B, tahap pertama) |
| Requirement | FSD-4.2 (tahap Bidding) |

## Tujuan Modul
Menu panitia untuk tahap **Bidding** (`tahap_kode = penawaran_harga`): daftar/detail tahap per paket, buka penawaran tersegel, dan tautan ke form pemeriksaan.

**Arsitektur target (pecah modul):**
| Modul | Peran |
|-------|-------|
| `procurement-process` (panel Bidding) | Jadwal, skema 1/2 amplop, kerahasiaan (default metode + override), monitoring, Finalisasi Pembukaan (hanya mode tersegel) |
| `stage-bidding` | Daftar/detail **panitia** |
| `stage-bidding-edit` | Wizard pemeriksaan panitia |
| `vendor-bidding-edit` | Form kirim/revisi penawaran vendor |
| `procurement-process-vendor` / `paket-pekerjaan` | Pintasan & panel tahap Bidding sisi penyedia (modul `vendor-bidding` dihapus) |

### Tiga alur kanonik
- **2 amplop + tersegel:** buka teknis → Evaluasi (vendor bisa gugur, harga belum dibuka) → Evaluasi Harga unseal harga hanya yang lulus.
- **1 amplop + tersegel:** setelah Bidding (+ pembukaan) → satu evaluasi.
- **Terbuka (live):** isi terlihat selama Bidding; revisi (termasuk harga satuan) sampai deadline; tanpa Finalisasi Pembukaan.

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, buka penawaran, periksa (atau buka `stage-bidding-edit`) |
| `vendor` | *(bukan UI modul ini)* Layar vendor → `procurement-process-vendor` / `paket-pekerjaan` + form `vendor-bidding-edit` |

## Flow
1. **Daftar** (`penawaran_list`): satu baris = satu tahap `penawaran_harga`. Kartu ringkasan, filter tahun + status + cari, urut server, paginasi, export CSV. Kolom jumlah penyedia masuk/lengkap/perlu revisi dan HPS.
2. **Detail** (`penawaran_get`): tab Peserta & Pemeriksaan (harga disamarkan selama tersegel) dan Ronde — **UI panitia only**.
3. **Buka Penawaran** (unseal), lalu **Periksa** per penyedia (`stage-bidding-edit` atau wizard lokal).
4. Kirim/revisi penawaran penyedia **bukan** di modul ini (lihat `vendor-bidding-edit` / `paket-pekerjaan`).
5. Dibuka dari detail paket / kertas kerja lewat payload `paket_tahap_id`.

### Aturan server (bukan hanya UI)
- RBAC per action; `vendor_id` penyedia selalu dari `vendor_user`; penyedia wajib terdaftar pada paket (`tender_undangan`).
- Kirim penawaran divalidasi di server: peserta ronde `included`, ronde `ongoing` dalam jendela waktu, wajib dokumen/harga, ceiling dan wajib perbaikan harga (`_shared/eprocBiddingRules.ts`).
- Berkas penyedia hanya dari `/storage/vendor/{vendor_id}/`; harga/TKDN/dokumen tidak terlihat selama tersegel; HPS tidak pernah dikirim ke penyedia.
- **Pembuatan ronde standar saat tahap dibuka dan penutupan ronde saat tahap ditutup tetap di modul `paket`** (`stages/penawaran_harga/ronde.ts`); modul ini tidak mengubah `paket_tahap`.

## Tabel DB
### Ditulis
`bidding_submission`, `bidding_submission_dokumen`, `penawaran_pemeriksaan`, `penawaran_rincian`, `audit_log`.
> Dualitas: tabel `bidding_*` juga ditulis tahap di `paket` dan `paket-pekerjaan`. Logika bersama: `_shared/eprocPenawaranService.ts`.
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
Penawaran masuk/diperbarui → notifikasi ke PIC paket; keputusan pemeriksaan → notifikasi ke penyedia (non-kritis, tautan modul `stage-bidding`).

## Dependensi Helper `_shared`
`eprocPenawaranService`, `eprocPenawaranHelpers` (+tes), `eprocBiddingRules`, `eprocAanwijzingHelpers` (parser teks/enum), `eprocTahapContext`, `fwModuleHelpers`, `vendorFileStorage`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Konfigurasi ronde e-Bidding dan filter peserta (`bidding`), buka/tutup tahap dan pembuatan ronde standar (`paket`), evaluasi dan penetapan pemenang.

## Rincian harga penyedia
`penawaran_submit` menerima `rincian[]`; bila ada, server menimpa seluruh `penawaran_rincian` penawaran itu dan menetapkan harga = total subtotal (klien tidak menentukan harga). Kunci `rincian` tidak dikirim → rincian lama dipertahankan. `paket_item_id` yang bukan milik paket diabaikan. Penyedia hanya menerima kerangka item paket tanpa HPS.
