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

Baca `katalog_item` + `katalog_item_dokumen`; tulis `katalog_kontrak` + `katalog_kontrak_item` (+ undangan penawaran bila RFQ).

## Hubungan Modul

Beli langsung dan minta penawaran dari layar ini; detail RFQ/kontrak dibuka lewat composable ke modul view terkait.

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `item_get` | Detail published (+ dokumen) |
| `kontrak_beli_langsung` | Buat kontrak aktif |
| `penawaran_create` | Buat RFQ ke vendor produk |
| `picklist_user_instansi` | Picklist instansi actor (`user_instansi`) |

## Konteks kerja actor (2026-10-29)

Detail / beli / RFQ memakai `instansi_id` dari `user_instansi` (payload tab atau picklist). Tidak memakai `user_jabatan_id`.
