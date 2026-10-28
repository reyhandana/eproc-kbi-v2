---
name: fw-form-dialog-standard
description: Standar modal input (tambah/ubah baris, mis. NIB, izin, akta, pengurus, rekening) FW-Integra — AppFormDialog dua kolom (form + Ringkasan Data), AppFileDropzone untuk unggah berkas, kelas afd-*. Aktif saat membuat atau mengubah dialog input/form modal, field unggah berkas, atau panel ringkasan kelengkapan.
---

# Modal input standar (AppFormDialog)

Acuan visual: modal **Tambah Nomor Induk Berusaha (NIB)**. Implementasi acuan: `apps/mod/vendor-edit/vendor-edit.vue` (dialog baris) + definisi isian `apps/mod/vendor-edit/components/rowTabs.js`.

Berlaku untuk **semua modal input** (tambah/ubah data). `AppModalDialog` tetap dipakai untuk konfirmasi/aksi singkat (tolak, batalkan, pilih sumber) — `fw/03-ui-primevue.md` §4.

## Komponen global (tanpa import)

| Komponen | File | Peran |
|----------|------|-------|
| `AppFormDialog` | `apps/web/resources/js/components/ui/AppFormDialog.vue` | Shell dialog: header putih (tile ikon + judul + badge + subjudul), kolom kiri = slot form, kolom kanan = **Ringkasan Data**, footer **Batal · [Simpan Draft] · Simpan** |
| `AppFileDropzone` | `.../ui/AppFileDropzone.vue` | Zona seret-lepas + "Pilih Berkas"; setelah ada berkas → baris berkas (jenis, nama, ukuran, badge *Terunggah*, lihat, ganti, hapus) |
| CSS | `apps/web/resources/css/fw-form-dialog.css` | Token `--fw-*` + fallback `--p-*`; kelas `afd-*` (global karena dialog di-teleport) |

### Props `AppFormDialog`

`v-model:visible`, `title`, `subtitle`, `icon` (PrimeIcons), `badge` (**"Data Baru"** saat tambah, **"Ubah Data"** saat ubah), `width` (default `min(66rem, 96vw)`), `saving`, `saveLabel` (mis. "Simpan NIB"; saat ubah "Simpan Perubahan"), `showDraft` + `draftLabel` (hanya bila entitas memang punya draft), `saveDisabled`, `error` (galat server/validasi — tampil di dalam dialog, **bukan toast**), panel kanan: `summaryTitle`, `summarySubtitle`, `summaryRows` `[{icon,label,value}]`, `percent` (0–100 atau `null`), `valid` (`true/false/null`), `info` (kotak biru). Slot: default (form), `summary-extra`. Event: `save`, `draft`, `hide`.

## Struktur isi form (slot default)

1. **Kartu "Informasi {entitas}"** — `section.afd-section` → `afd-section-head` (tile `afd__tile afd__tile--sm` + `h3.afd-section-title` + `p.afd-section-hint`) → `div.afd-grid` (2 kolom; `afd-span-2` untuk Textarea).
   - Tiap isian `div.afd-field`: `<label>` di atas kontrol, wajib diberi `<span class="afd-req">*</span>`; petunjuk di bawah kontrol `small.afd-hint` (`afd-hint--ok` hijau + ikon centang bila valid, `afd-hint--warn` jingga bila belum).
   - Kontrol PrimeVue native `size="small"`, `class="w-full"`; tanggal `DatePicker date-format="dd MM yy" show-icon`.
2. **Kartu "Dokumen Pendukung"** (bila entitas punya berkas) — satu `AppFileDropzone` per isian berkas. Induk yang mengunggah: `@select` → panggil API unggah → simpan URL ke isian; `@clear` → kosongkan; `@invalid` → isi `error`.
3. Panel kanan diisi dari state form: ringkasan 3–4 isian utama (tanggal diformat `formatDate`, pilihan diberi label) + baris **Dokumen "n berkas"**; `percent` = isian wajib terisi ÷ total wajib; `valid` = semua wajib terisi; `info` = satu kalimat Bahasa Indonesia untuk pengguna (tanpa istilah teknis — `fw/16-user-facing-errors.md`).

## Unggah berkas (pola backend)

- Aksi `{entity}_file_upload` di modul `-edit`; klien `useApi().moduleWithFiles(moduleId, option, action, data, { file })` (multipart; field `file` tiba sebagai `Buffer` di `params.file`, nama di `params.file_name`).
- Validasi server: tujuan (whitelist), ukuran (≤ 10 MB), ekstensi (PDF, PNG/JPG/WEBP, Word, Excel), isi vs ekstensi (magic bytes). Acuan: `apps/mod/_shared/vendorFileStorage.ts` (+ tes). Simpan di disk publik `…/{domain}/{id}/{tujuan}_{waktu}_{acak}.{ext}` → URL `/storage/…`.
- `/storage` disajikan **publik** (nama acak ≠ kontrol akses). Dokumen sensitif butuh penyimpanan privat + unduh berotorisasi (belum ada).
- Daftarkan aksi RBAC lewat skrip SQL (`docs/database/script/`), beri ke grup pemilik aksi insert dokumen + `developer`.

## Aturan perilaku

- Validasi wajib-isi sebelum kirim → `error` dialog; galat server → `error` dialog; sukses → tutup dialog, muat ulang daftar, `toast.success`.
- **Pesan isian wajib** harus menyebut label field yang kosong: `formatRequiredFieldsMessage` dari `apps/mod/_shared/eprocFormValidation.ts` → contoh `Lengkapi isian yang wajib: Nomor NIB, Tanggal Terbit.` — rule **`.cursor/rules/fw/34_addon_form-pesan-isian-wajib.mdc`**. Jangan toast/error generik tanpa daftar field.
- Tombol simpan label spesifik ("Simpan NIB"), ikon centang; Batal di kiri.
- Jangan membuat varian visual baru di modul; kebutuhan khusus lewat slot / `summary-extra`. Jangan mengubah `AppFormDialog`/`AppFileDropzone` tanpa memperbarui skill ini.
- Dialog satu kolom sederhana (satu-dua isian) boleh `AppModalDialog` `size="md"`.

## Checklist

1. Pakai `AppFormDialog` (bukan `Dialog`/`AppModalDialog`) untuk input data.
2. Kartu Informasi + (opsional) Dokumen Pendukung memakai kelas `afd-*`.
3. `badge` Data Baru / Ubah Data, `saveLabel` spesifik, `error` di dalam dialog.
4. Panel Ringkasan: `summaryRows`, `percent`, `valid`, `info`.
5. Berkas via `AppFileDropzone` + aksi unggah tervalidasi + RBAC.
6. Teks Indonesia untuk pengguna; `aria-label` pada tombol ikon.
