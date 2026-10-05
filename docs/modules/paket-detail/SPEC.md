# SPEC — paket-detail (Detail Paket Pengadaan)

## Tujuan
Halaman satu paket pengadaan dengan stepper tahap (pengumuman, undangan, aanwijzing, penawaran harga, evaluasi teknis, klarifikasi/negosiasi, penetapan pemenang, masa sanggah, PO/SPK, kontrak). Tiap tahap menampilkan ringkasan data nyata, aksi tahap (Buka / Tutup / Lewati), dan tombol ke modul proses yang menangani tahap itu. UI proses lengkap tidak diduplikasi.

## Aktor
Tim pengadaan (kelola tahap), executive & pemeriksa BAST (baca), developer.

## Flow
1. Dibuka dari modul `paket` (aksi "Detail Proses") lewat `usePaketDetail().openPaketDetail(row)` — tab per paket, payload `paket_id`, opsional `initial_tahap`.
2. `proses.get` memuat header, tahapan, dan KPI; `tahap.get` memuat ringkasan tahap terpilih.
3. Aksi tahap dilayani stage engine bersama (`_shared/paketStages`, `eprocPaketStageService.handleStage`); tahap berikutnya tidak dibuka otomatis.
4. "Buka modul proses" membuka `tender` / `bidding` / `evaluasi` / `penetapan` / `kontrak` dengan payload `paket_id` (evaluasi & penetapan langsung memilih paket).
5. Umumkan paket (`paket.publish`) memakai `eprocPaketProsesService.publishPaket`.

## Option / action
`data.list`, `proses.get`, `tahap.get`, `paket.publish`, `stage.open|close|submit|summary` (RBAC granular `stage_{kode}_{aksi}`).

## Tabel
Dibaca: `paket`, `paket_detail`, `paket_tahap`, `md_tahap`, `md_metode_tahap`, `paket_persyaratan`, `paket_dokumen`, `paket_vendor`, `tender_undangan`, `aanwijzing*`, `bidding_ronde`, `bidding_submission` (harga hanya bila tidak disegel), `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `penetapan`, `sanggah`, `kontrak`, `po_spk`. Ditulis: `paket`, `paket_detail`, `paket_status_history`, `paket_tahap` (lewat stage engine), `audit_log`.

## Hubungan modul
Layanan di `apps/mod/_shared/eprocPaketProsesService.ts` dan `eprocPaketStageService.ts`; modul tidak mengimpor modul lain. Skrip registrasi: `docs/database/script/153_insert_paket_detail_module.sql`.

## Batas tanggung jawab
Entri skor, konfigurasi ronde, keputusan sanggah, pembuatan SPK/kontrak tetap di modul masing-masing.
