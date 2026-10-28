# SPEC: katalog-kontrak

| Field | Nilai |
|-------|-------|
| Status | Gelombang C (aktif) |
| Plan | `docs/plans/22-e-katalog.md` |

## Tujuan Modul

Daftar kontrak e-katalog sisi pembeli (beli langsung atau hasil RFQ).

## Flow

1. Kontrak dibuat otomatis dari marketplace (beli langsung) atau terima RFQ.
2. List di sini → detail `katalog-kontrak-view` (selesaikan / batalkan).

### Status

`draft` → `aktif` → `selesai` | `batal`

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| `unit-pemohon` / `tim-pengadaan` | List + buka detail |

## Tabel DB

**Dibaca:** `katalog_kontrak`, `vendor`

## option/action

| action_id | option | action | log |
|-----------|--------|--------|-----|
| `data_list` | data | list | 0 |
| `kontrak_list` | kontrak | list | 0 |
| `kontrak_get` | kontrak | get | 0 |

## `_shared`

`eprocKatalogService`, `eprocKatalogHelpers`

## Konteks kerja actor (2026-10-28)

Modul ini (pembeli/internal) memakai `user_jabatan_id` dari penempatan jabatan aktif untuk resolve `config_tenant_id` (filter `tenant_id` domain). Bukan `fw_users.meta.tenant_id`. Action `user_jabatan_list` wajib. Modul `vendor-katalog-*` tetap meta sesi vendor.

