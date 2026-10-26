# SPEC: katalog-marketplace-view

| Field | Nilai |
|-------|-------|
| Status | Wave A UI (detail tab) |
| Plan | `docs/plans/22-e-katalog.md` |
| Parent | `katalog-marketplace` |

## Tujuan Modul

Detail produk published + beli langsung (kontrak katalog).

## Flow

1. Dibuka dari grid marketplace lewat `useKatalogMarketplaceView`.
2. Muat `item_get` (`publishedOnly`).
3. Input qty ≥ min order → `kontrak_beli_langsung`.

## Aktor

Pembeli internal (grup pengadaan sesuai RBAC plan 22).

## Tabel DB

Baca `katalog_item`; tulis `katalog_kontrak` + `katalog_kontrak_item`.

## Hubungan Modul

Hanya modul ini untuk beli langsung; penawaran multi-vendor menyusul (`katalog-penawaran`).

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `item_get` | Detail published |
| `kontrak_beli_langsung` | Buat kontrak aktif |
