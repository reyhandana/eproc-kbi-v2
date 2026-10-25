# SPEC: stage-bidding-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented (MVP) |
| Plan | Arsitektur modul Bidding |
| Requirement | FSD-4.2 |

## Tujuan Modul
Tab form **pemeriksaan** penawaran panitia (wizard: dokumen, rincian, koreksi harga/TKDN, keputusan). Dibuka dari `stage-bidding` detail atau kertas kerja.

## Aktor
`developer`, `tim-pengadaan`

## Tabel DB
Ditulis/dibaca lewat `_shared/eprocPenawaranService` (sama tahap Bidding): `penawaran_pemeriksaan`, `penawaran_rincian`, `bidding_submission*`.

## option/action
`data_list`, `penawaran_periksa_get`, `penawaran_dokumen_verifikasi`, `penawaran_rincian_set`, `penawaran_harga_koreksi`, `penawaran_periksa_set`

Registrasi: `docs/database/script/265_insert_bidding_split_modules.sql`.

## Bukan Tanggung Jawab
Setup jadwal/skema (`procurement-process`); submit vendor (`vendor-bidding-edit`).
