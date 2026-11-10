# CHANGELOG: stage-pengumuman-edit

## 2026-11-10 — dialog periode pendaftaran

### Changed
- Tombol Atur periode membuka dialog kecil: mulai dan batas akhir saja, lalu Simpan. Form pengumuman penuh tetap lewat Ubah Pengumuman.

## 2026-11-10 — bagian form tanpa kartu bertumpuk

### Changed
- Isi dialog pengumuman menjadi bagian berjudul dengan garis pemisah. Badan dan footer tidak lagi kotak di dalam dialog.

## 2026-11-10 — periode pendaftaran

### Changed
- Form selalu menyimpan periode pendaftaran (`pendaftaran_mulai`, `pendaftaran_batas_akhir`).
- Bagian materi pengumuman serta tombol Terbitkan dan Tarik hanya tampil bila publikasi dipakai.

### Added
- Action `pengumuman_save`, `pengumuman_terbit`, `pengumuman_tarik`, `pengumuman_lampiran_upload`, `pengumuman_lampiran_delete` (logika di `_shared/eprocPengumumanService.ts` + `eprocPengumumanHelpers.ts`, dipindah dari `paket/stages/pengumuman`; file lama kini re-export).
- `pengumuman_get` mengembalikan `detail` (pengumuman tersimpan, isian awal, kelengkapan, lampiran, hak aksi).
- UI: pil status, bar kelengkapan, lampiran (`AppFileDropzone`), daftar hal yang perlu dilengkapi, dialog alasan tarik; footer Tutup · Tarik · Simpan Draft · Terbitkan.
- Skrip RBAC `245_add_stage-pengumuman-edit_save_actions.sql`.

### Changed
- `PengumumanEditForm` ditulis ulang sesuai kolom `paket_pengumuman` (judul, uraian, mulai, batas akhir, narahubung).

### Removed
- Field palsu media / tautan / catatan internal dan placeholder "Simpan Draft menyusul".

## 2026-10-22 — undangan dipisah ke email

### Removed
- Blok **Undangan Vendor** dari `PengumumanEditForm` → modul `stage-pengumuman-email`.

## 2026-10-22 — tanpa checklist di form

### Removed
- Kartu **Checklist Tahap Pengumuman** dari `PengumumanEditForm` (penyelesaian tahap memakai form tutup di kertas kerja).

## 2026-10-22 — modal

### Changed
- Form dibuka sebagai **modal** (`openModule` + `size: 'form'`), bukan tab panel — dari `procurement-process` dan daftar `stage-pengumuman`.
- Event `fw:pengumuman-saved` saat tutup modal.

## 2026-10-22 — kerangka awal

### Added
- Modul form ubah tahap Pengumuman (`onmenu=0`): `pengumuman_get`, UI form (informasi, undangan kondisional, dokumen placeholder, catatan, checklist).
- Variasi metode: tender umum tanpa undangan; terbatas / penunjukan dengan blok Undangan Vendor.
- Skrip RBAC `231_insert_stage-pengumuman-edit_module.sql` (grup `developer`, `tim-pengadaan`).
