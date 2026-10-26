# SPEC: katalog-penawaran-view

| Field | Nilai |
|-------|-------|
| Status | Gelombang B (aktif) |
| Plan | `docs/plans/22-e-katalog.md` |
| Requirement | Kandidat / Pluggable e-katalog |

## Tujuan Modul

Detail RFQ e-katalog: lihat kebutuhan, jawaban penyedia, terima/tolak/minta revisi, batalkan.

## Flow

1. Dibuka dari daftar penawaran atau setelah create dari marketplace.
2. Pembeli menerima satu penyedia → status RFQ `selesai` + buat `katalog_kontrak` (sumber=`penawaran`).
3. Minta revisi → status undangan `revisi`; tolak → `tidak_terpilih`.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| `unit-pemohon` | Putuskan / batalkan |
| `tim-pengadaan` | Putuskan / batalkan |

## Tabel DB

**Dibaca/ditulis:** `katalog_penawaran*`, `katalog_kontrak*` (saat terima)

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | data | list | Akses panel | 0 |
| `penawaran_get` | penawaran | get | Detail + jawaban | 0 |
| `penawaran_decide` | penawaran | decide | Terima / tolak / revisi | 1 |
| `penawaran_cancel` | penawaran | cancel | Batalkan RFQ | 1 |

## `_shared`

`eprocKatalogService`, `eprocKatalogHelpers`

## Bukan tanggung jawab

UI list kontrak katalog penuh (gelombang C).
