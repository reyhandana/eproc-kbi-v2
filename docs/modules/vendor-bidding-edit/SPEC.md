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

Registrasi: `docs/database/script/265_insert_bidding_split_modules.sql`.
