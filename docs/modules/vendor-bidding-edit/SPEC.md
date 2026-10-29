# SPEC: vendor-bidding-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented (MVP) |
| Plan | Arsitektur modul Bidding |
| Requirement | FSD-4.2 |

## Tujuan Modul
Tab form **kirim/revisi** penawaran vendor (harga, dokumen, rincian harga satuan). Mode terbuka: revisi sampai deadline dengan isi terlihat panitia. Dibuka dari panel tahap di `paket-pekerjaan` / kertas kerja `procurement-process-vendor` (modul daftar `vendor-bidding` dihapus).

## Aktor
`developer`, `vendor`

## option/action
`data_list`, `penawaran_get`, `penawaran_submit`, `penawaran_dokumen_upload`, `penawaran_rincian_import`, `penawaran_rincian_template`

`penawaran_get` menyertakan `kelengkapan_unggah`: syarat tender `profile_or_upload` yang punya peta ke jenis kelengkapan. Bila penyedia memilih syarat itu saat kirim, berkas menjadi versi baru di repository (`pending_review`, sumber bidding) dan terhubung lewat `vendor_dokumen_id`. Syarat `tender_upload` tidak ditawarkan dan tidak masuk profil.

Registrasi: `docs/database/script/265_insert_bidding_split_modules.sql`.
