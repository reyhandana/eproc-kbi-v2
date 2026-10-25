# Design: UI `stage-*` panitia-only (pendekatan A)

**Tanggal:** 2026-10-23  
**Status:** Implemented (UI) — 2026-10-23  
**Keputusan user:** Bersihkan semua `stage-*` dual peran di UI; vendor nanti modul terpisah. Backend own-data **tidak** dipotong di gelombang ini.

## Tujuan

Modul menu `stage-*` menampilkan **hanya alur panitia** (daftar + detail bawaan). Cabang UI penyedia (`isPenyedia` / template “Penyedia: …”) dihapus. Layanan vendor akan hidup di modul `vendor-*` (terpisah; di luar scope gelombang ini kecuali yang sudah ada seperti `vendor-bidding`).

## Non-tujuan (gelombang ini)

- Tidak mengubah handler/`_shared` service cabang `peran: 'penyedia'` (kode mati dari UI; dipakai lagi saat `vendor-*`).
- Tidak mencabut RBAC grup `vendor` dari `fw_group_has_*` (itu pendekatan B — nanti).
- Tidak mengimplementasikan modul vendor baru.
- Tidak redesign visual besar (empty state, kolom, dll.) kecuali yang ikut hilang bersama cabang penyedia.

## Inventaris modul terdampak

| Modul | List | Detail / catatan |
|-------|------|------------------|
| `stage-bidding` | Ya | `PenawaranDetailView` — buang blok penyedia + `SphFormDialog` kirim |
| `stage-prakualifikasi` | Ya | `KualDetailView` — buang blok unggah/hasil saya |
| `stage-pascakualifikasi` | Ya | sama pola kualifikasi |
| `stage-masa-sanggah` | Ya | `MasaDetailView` — buang ajukan/dokumen penyedia + dialog vendor |
| `stage-reverse-auction` | Ya | `LelangDetailView` — buang bid penyedia; sisakan konfigurasi + leaderboard panitia |
| `stage-beauty-contest` | Ya (list) | Detail lewat `*-view` / `*-process` — bersihkan aksi list khusus penyedia |
| `stage-aanwijzing` | Ya (list) | Detail lewat `*-view` / `*-process` — bersihkan cabang list penyedia |
| `stage-pemasukan-penawaran` | Folder sisa | Hapus sisa UI/folder jika masih ada (sudah diganti `stage-bidding`) |

**Sudah panitia-only di UI:** `stage-evaluasi`, `stage-negosiasi`, `stage-pengumuman*`.

## Aturan pembersihan (per file Vue)

1. Hapus `computed` / flag `isPenyedia` dan semua cabang template `v-if="isPenyedia"`.
2. List: copy/KPI/kolom/aksi selalu versi panitia; empty state panitia saja.
3. Detail: sisakan hero + konten panitia; hapus prop khusus vendor (`autoOpenKirim`, `autoOpenCatat` bila hanya untuk penyedia).
4. Hapus import/dialog yang **hanya** dipakai alur penyedia di modul stage (contoh di `stage-bidding`: `SphFormDialog` + handler `kirim`/`buka`/`uploadDokumen` vendor). Dialog panitia (`SphWizard`, `SanggahDialog`, setup kualifikasi, dll.) tetap.
5. Jangan panggil `module('vendor-…')` dari `stage-*` (isolasi modul).
6. Update `docs/modules/{module_id}/SPEC.md` + `CHANGELOG.md`: UI panitia only; penyedia → modul vendor (nanti).

## Backend

- Tidak diubah. Response tetap boleh berisi `peran` / payload penyedia.
- UI mengabaikan cabang itu; asumsi pemakai menu `stage-*` = panitia.

## Risiko & mitigasi

| Risiko | Mitigasi |
|--------|----------|
| Vendor masih punya akses menu `stage-*` dan melihat UI panitia | Dicatat; gelombang B = cabut RBAC vendor. Sementara: jangan andalkan `stage-*` untuk vendor. |
| `vendor-bidding` masih salinan dual-UI | Di luar scope A; rapikan saat fokus modul vendor. |
| Regresi aksi panitia | Setelah edit, smoke: buka list+detail tiap modul di tabel inventaris sebagai panitia. |

## Urutan kerja yang disarankan

1. `stage-bidding` (list + detail) — acuan paling aktif di UI.
2. Kualifikasi (`prakualifikasi` + `pascakualifikasi`).
3. `stage-masa-sanggah`, `stage-reverse-auction`.
4. List-only: `stage-beauty-contest`, `stage-aanwijzing`.
5. Bersihkan sisa `stage-pemasukan-penawaran` bila masih ada.
6. Docs SPEC/CHANGELOG per modul.

## Kriteria selesai

- Tidak ada `isPenyedia` / template penyedia di Vue `apps/mod/stage-*/` (kecuali komentar historis di SPEC).
- Detail bawaan `stage-*` hanya menampilkan alur panitia.
- Backend & RBAC vendor tidak diubah.
- SPEC/CHANGELOG modul yang disentuh sudah mencatat perubahan.
