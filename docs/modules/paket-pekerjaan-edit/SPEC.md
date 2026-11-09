# SPEC: paket-pekerjaan-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Wizard Apply paket terbuka: persyaratan, pakta, kirim. Aturan tetap di layanan bersama (`resolveApplyState`, KBLI, blacklist, pakta).

## Flow

1. Dibuka dari detail pengumuman dengan `paket_id`.
2. `apply.get` memuat isian. Layar: hero (status + batas akhir), empat langkah, kartu isi, panel kanan **Kelengkapan Pengajuan**. Langkah pengumuman wajib centang baca. Persyaratan: unggah berkas atau dokumen profil, plus pernyataan. Langkah **Pakta Integritas**: `apply.pakta_pdf` generate PDF template (`applyPaktaPdf.ts`, versi `PAKTA_VERSI`), unduh; `apply.pakta_basah_upload` unggah scan tandatangan basah (PDF/gambar). `apply.submit` wajib `pakta_draft_url` + `pakta_basah_url`, menulis undangan dan apply dalam transaksi. Konfirmasi menampilkan status lengkap / belum lengkap.
3. Setelah terkirim, tab form ditutup dan `paket-saya-view` dibuka.

### Status / state

Apply baru menulis `tender_undangan` sumber apply dan `paket_apply`. Apply ganda ditolak.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Apply hanya untuk vendor sendiri yang lolos aturan |

## Requirement yang Dicakup

- Apply tender terbuka.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `tender_undangan` | Undangan sumber apply |
| `paket_apply`, `paket_apply_dokumen` | Jejak apply dan berkas |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `paket`, `vendor`, `vendor_detail`, `vendor_dokumen`, `vendor_blacklist` | pengadaan / vendor | Kelayakan apply |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `paket-pekerjaan-view` | dibuka dari | composable |
| `paket-saya-view` | setelah kirim | composable |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka wizard | `developer`, `vendor` | 0 |
| `apply_get` | `apply` | `get` | Muat isian | `developer`, `vendor` | 0 |
| `apply_dokumen_upload` | `apply` | `dokumen_upload` | Unggah berkas | `developer`, `vendor` | 1 |
| `apply_pakta_pdf` | `apply` | `pakta_pdf` | Generate PDF pakta | `developer`, `vendor` | 0 |
| `apply_pakta_basah_upload` | `apply` | `pakta_basah_upload` | Unggah pakta basah | `developer`, `vendor` | 1 |
| `apply_submit` | `apply` | `submit` | Kirim Apply | `developer`, `vendor` | 1 |

## Event / Notifikasi

Notifikasi non-kritis ke PIC paket saat apply terkirim (di layanan bersama).

## Dependensi Helper `_shared`

- `apps/mod/_shared/eprocPaketPekerjaan` (service, helpers, tahap) dan `eprocVendorHelpers.resolveVendorId`.

## Bukan Tanggung Jawab Modul Ini

- Mengubah pengumuman atau menilai penawaran.
