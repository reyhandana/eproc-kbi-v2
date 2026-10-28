# SPEC: katalog-penawaran

| Field | Nilai |
|-------|-------|
| Status | Gelombang B (aktif) |
| Plan | `docs/plans/22-e-katalog.md` |
| Requirement | Kandidat / Pluggable e-katalog |

## Tujuan Modul

Daftar dan kelola permintaan penawaran (RFQ) multi-vendor dari e-katalog (sisi pembeli).

## Flow

1. Pembeli membuat RFQ dari `katalog-marketplace-view` (produk) atau melihat daftar di sini.
2. Klik baris → `katalog-penawaran-view` untuk bandingkan jawaban & putuskan.
3. Batalkan RFQ (bila masih dibuka/evaluasi) lewat detail atau action cancel.

### Status header

`draft` → `dibuka` → `evaluasi` → `selesai` | `batal` | `kedaluwarsa`

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| `unit-pemohon` | List / batalkan RFQ milik tenant |
| `tim-pengadaan` | List / batalkan RFQ tenant |

## Tabel DB

**Dibaca:** `katalog_penawaran`, `katalog_penawaran_vendor`  
**Ditulis:** `katalog_penawaran` (cancel), `katalog_penawaran_riwayat`

## Hubungan dengan Modul Lain

- `katalog-marketplace-view` — buat RFQ  
- `katalog-penawaran-view` — detail & keputusan  
- `vendor-katalog-penawaran` — inbox penyedia (tabel bersama)

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | data | list | Akses modul | 0 |
| `penawaran_list` | penawaran | list | Daftar RFQ | 0 |
| `penawaran_get` | penawaran | get | Detail ringkas | 0 |
| `penawaran_cancel` | penawaran | cancel | Batalkan | 1 |

## `_shared`

`eprocKatalogService`, `eprocKatalogHelpers`

## Bukan tanggung jawab

Kontrak katalog list UI penuh (gelombang C); bridge ke `contract*`.

## Konteks kerja actor (2026-10-28)

Modul ini (pembeli/internal) memakai `user_jabatan_id` dari penempatan jabatan aktif untuk resolve `config_tenant_id` (filter `tenant_id` domain). Bukan `fw_users.meta.tenant_id`. Action `user_jabatan_list` wajib. Modul `vendor-katalog-*` tetap meta sesi vendor.

