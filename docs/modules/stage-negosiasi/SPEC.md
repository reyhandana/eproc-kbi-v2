# SPEC: stage-negosiasi

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 176) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang C) |
| Requirement | FSD-4.2 (tahap Klarifikasi/Negosiasi) |

## Tujuan Modul
Menu sendiri untuk tahap **Klarifikasi & Negosiasi** (`tahap_kode = klarifikasi_negosiasi`): daftar paket dengan status negosiasi, lalu pencatatan negosiasi per penyedia dan per ronde (penawaran, tawar balik, harga setelah negosiasi, pajak, jangka waktu, garansi, rincian harga) serta berita acara (unggah dan ajukan, dengan persetujuan Tim Pemeriksa bila diaktifkan tenant). **Khusus panitia.**

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, simpan negosiasi, unggah dan ajukan berita acara |
| `executive` | Baca saja: daftar, daftar penyedia, detail |

## Flow
1. **Daftar** (`negosiasi_list`): satu baris = satu tahap pada paket diumumkan; status `belum` / `berlangsung` / `selesai` (semua berita acara sudah diajukan). Kartu ringkasan, filter tahun + status + cari, urut server (whitelist), paginasi, export CSV.
2. **Detail** (`negosiasi_get`): penyedia peringkat teratas (dari `evaluasi_hasil`, atau yang lengkap pada pemeriksaan SPH bila belum ada hasil) dengan ronde terakhir, harga, hemat, status, status BA.
3. **Negosiasi per penyedia** (`negosiasi_detail`, `negosiasi_simpan`): per ronde, rincian harga sebelum (penawaran dibuka atau item paket) dan sesudah; harga akhir wajib kecuali penyedia tidak hadir.
4. **Berita acara** (`negosiasi_ba_upload`, `negosiasi_ba_ajukan`): setelah diajukan data terkunci; bila `require_ba_approval` aktif, status `pending_ba` dan alur approval dimulai.

### Aturan server
- RBAC per action; layanan menolak aktor penyedia. Harga penawaran hanya dipakai bila sudah dibuka.
- Hanya penyedia peserta negosiasi paket ini yang dapat disimpan/dibuka; ronde harus berurutan (ronde yang ada atau tepat satu setelah terakhir); URL berita acara hanya dari unggahan tahap ini (`/storage/vendor/nego_{paket_id}/`).
- Pengajuan berita acara dan pembuatan approval satu transaksi: bila matriks persetujuan belum disiapkan, pengajuan ditolak dan data tidak terkunci.
- **Buka/tutup tahap tetap di `paket`.**

## Tabel DB
### Ditulis
`negosiasi`, `negosiasi_rincian`, `approval_*` (lewat `eprocApproval`), `audit_log`.
> Dualitas: tabel `negosiasi` juga ditulis modul `evaluasi` (aksi lama) dan tahap di `paket`. Logika: `_shared/eprocNegosiasiService.ts`.
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `evaluasi_hasil`, `penawaran_pemeriksaan`, `bidding_submission`, `penawaran_rincian`, `paket_item`, `vendor`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list` | Buka modul | developer, tim-pengadaan, executive |
| `negosiasi_list` / `negosiasi_get` / `negosiasi_detail` | Daftar / penyedia / detail | idem |
| `negosiasi_simpan` (log) | Simpan negosiasi | developer, tim-pengadaan |
| `negosiasi_ba_upload` (log) | Unggah berita acara | developer, tim-pengadaan |
| `negosiasi_ba_ajukan` (log) | Ajukan berita acara | developer, tim-pengadaan |

Registrasi: `docs/database/script/176_register_evaluasi_teknis_negosiasi_modules.sql`.

## Dependensi Helper `_shared`
`eprocNegosiasiService`, `eprocNegosiasiHelpers` (+tes), `eprocPenawaranHelpers` (rincian), `eprocApproval`, `eprocFlags`, `eprocNotify`, `eprocTahapContext`, `vendorFileStorage`.

## Bukan Tanggung Jawab Modul Ini
Buka/tutup tahap (`paket`), penetapan pemenang (`penetapan`), konfigurasi matriks approval.
