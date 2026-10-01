# SPEC: paket-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 5 — Paket) |
| Requirement | Alur pengadaan: Procurement Request disetujui → Paket Pengadaan |

## Tujuan Modul

Form bentuk/ubah **Paket Pengadaan** sebagai tab penuh (rule 26), dibuka dari modul `paket` lewat `usePaketEdit` (`openPaketCreate({ proc_req_ids })`, `openPaketEdit(row)`). Tidak tampil di menu (`onmenu=0`, `onview=panel`).

## Flow

1. **Bentuk**: daftar paket → dialog pilih Procurement Request disetujui (metode harus sama) → form. Tab **Informasi** (judul, deskripsi, penanggung jawab) dan **Sumber & Item** terbuka; tab lain terkunci sampai draft pertama tersimpan (isiannya disalin otomatis dari ProcReq).
2. **Ubah** (hanya paket `draft`): semua tab terbuka — Sumber & Item (harga/spesifikasi item), Klasifikasi (jenis, kategori, kontrak, profil evaluasi, KBLI, TKDN; metode terkunci), Anggaran (pagu, sumber/kode), Jadwal (rentang + jadwal tahap), Persyaratan & Dokumen, Tim & Penyedia.
3. **Simpan Draft** (tetap di form) / **Simpan & Lanjutkan** (tutup tab, buka detail, `fw:paket-saved`). Aturan kelengkapan di `form-rules.ts` (dites); server memvalidasi ulang.

## Daftar option/action

`data_list`, `paket_get`, `paket_insert`, `paket_update`, picklist: `paket_proc_req_picklist`, `paket_metode_picklist`, `paket_evaluasi_metode_picklist`, `paket_jenis_pengadaan_picklist`, `paket_jenis_kontrak_picklist`, `paket_kbli_picklist`, `paket_vendor_picklist`, `paket_user_picklist`, `paket_organisasi_picklist`, `paket_tahap_default`, `paket_persyaratan_default`. Grup: `developer`, `tim-pengadaan`.

## Dependensi Helper `_shared`

`eprocPaketService.ts`, `eprocPaketHelpers.ts`, `eprocMdHelpers.ts` (`unwrapList`).

## Bukan Tanggung Jawab Modul Ini

Daftar, detail, umumkan, batalkan, tender ulang, ruang kerja tahap — modul `paket`. Unggah berkas nyata (dokumen berupa tautan/path).
