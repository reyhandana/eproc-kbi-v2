# SPEC: vendor-katalog-kontrak

| Field | Nilai |
|-------|-------|
| Status | Gelombang C (aktif) |
| Plan | `docs/plans/22-e-katalog.md` |
| Menu | `017;Katalog Vendor;ti ti-tags/` (skrip `423`; sebelumnya Portal Vendor) |

## Tujuan Modul

Daftar + detail (dialog) kontrak katalog milik penyedia (own-data), termasuk unggah/hapus lampiran saat draf/aktif.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` / `vendor` | List + get own + dokumen |

## option/action

| action_id | option | action | log |
|-----------|--------|--------|-----|
| `data_list` | data | list | 0 |
| `kontrak_list` | kontrak | list | 0 |
| `kontrak_get` | kontrak | get | 0 |
| `kontrak_dokumen_upload` | kontrak | dokumen_upload | 1 |
| `kontrak_dokumen_delete` | kontrak | dokumen_delete | 1 |
