# SPEC: katalog-kontrak-view

| Field | Nilai |
|-------|-------|
| Status | Gelombang C (aktif) |
| Plan | `docs/plans/22-e-katalog.md` |

## Tujuan Modul

Detail kontrak katalog: info, baris item, unggah/hapus dokumen, selesaikan / batalkan.

## Flow

1. Dibuka dari list atau setelah beli langsung / terima RFQ.
2. Unggah/hapus lampiran saat status draf atau aktif.
3. **Selesaikan** (aktif → selesai) atau **Batalkan** (draft/aktif → batal).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| `unit-pemohon` / `tim-pengadaan` | Lihat + status + dokumen |

## Tabel DB

**Dibaca:** `katalog_kontrak`, `katalog_kontrak_item`, `katalog_kontrak_dokumen`, `vendor`, `katalog_penawaran`  
**Ditulis:** `katalog_kontrak` (complete/cancel); `katalog_kontrak_dokumen` (upload/delete)

## option/action

| action_id | option | action | log |
|-----------|--------|--------|-----|
| `data_list` | data | list | 0 |
| `kontrak_get` | kontrak | get | 0 |
| `kontrak_complete` | kontrak | complete | 1 |
| `kontrak_cancel` | kontrak | cancel | 1 |
| `kontrak_dokumen_upload` | kontrak | dokumen_upload | 1 |
| `kontrak_dokumen_delete` | kontrak | dokumen_delete | 1 |

## Bukan tanggung jawab

Bridge ke `contract*` (fase 2).
