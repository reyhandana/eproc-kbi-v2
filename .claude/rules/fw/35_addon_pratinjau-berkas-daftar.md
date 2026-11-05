---
description: Layout yang punya daftar berkas wajib menampilkan pratinjau langsung di sebelahnya lewat AppFilePreview (paket file-preview).
alwaysApply: true
---

# Pratinjau berkas — daftar langsung ada preview

**Untuk layar baru atau yang disentuh dan punya daftar berkas/lampiran, rule ini mengalahkan** kalimat "daftar berkas dengan Lihat/Unduh" di `25_addon_ui-standar-list-detail-form.mdc` §4 dan pilihan komponen di `28_addon_modul-list-view-edit.mdc` §4.

Modul lama yang masih `AppDocumentPreview` atau tautan mata tidak wajib diganti sampai layarnya disentuh.

## Paket

`dual-vue-document-viewer` di `apps/web` — **vendored** `file:vendor/dual-vue-document-viewer` (asal `https://git.integra.id/said/file-preview.git`). Jangan memakai `git+https://…` di `package.json`: `npm ci` di CI/deploy tidak punya kredensial ke repo itu.

Dipasang sekali di `apps/web/resources/js/plugins/documentViewer.js` (`<document-viewer>`). Modul memakai **`AppFilePreview`** (`apps/web/resources/js/components/ui/AppFilePreview.vue`), sudah global. Jangan menyalin skrip viewer ke folder modul. Jangan memakai `<document-viewer>` langsung dari modul domain.

Vue aplikasi memakai build berkompiler (`vue/dist/vue.esm-bundler.js` di `apps/web/vite.config.js`) karena viewer memakai template string.

## Layout

Satu komposisi: **daftar di kiri, pratinjau di kanan**, berkas terpilih langsung tampil (tanpa langkah buka tab).

- Induk pratinjau punya tinggi nyata (`flex: 1; min-height: 0` di kolom yang mengisi sisa halaman, atau tinggi tetap di dialog).
- Di bawah ~900px daftar dan pratinjau bertumpuk; pratinjau tetap terlihat, bukan hanya nama berkas.
- Pilih item pertama (atau yang menunggu tindakan) saat daftar termuat.
- Keadaan kosong: teks ramah, bukan panel rusak.

## Perilaku penampil

| Prop | Nilai di `AppFilePreview` |
|------|----------------------------|
| `viewer-default` | `local` — dokumen internal tidak dikirim ke Microsoft/Google |
| `filename` | Wajib berekstensi. Nama tanpa ekstensi dilengkapi dari URL |
| `mime-type` | Hanya MIME `type/subtype`, bukan path |
| Unduh | Toolbar viewer. Jangan mengandalkan tautan tab baru sebagai satu-satunya cara melihat |

Format inline: PDF, gambar, DOCX, Excel, CSV, teks. Jenis lain menampilkan keadaan kosong penampil plus unduh bila toolbar ada.

PDF.js, docx-preview, dan SheetJS dimuat dari CDN saat format itu dibuka. Lingkungan tanpa CDN: `window.DocumentViewer.configure({ pdf, pdfWorker, jszip, docx, xlsx })` ke salinan lokal sebelum mount.

## Jangan

- Daftar berkas yang hanya berisi ikon mata / tautan unduh, tanpa panel pratinjau di layout yang sama.
- Mengirim URL dokumen internal ke viewer Microsoft atau Google (`viewer-default` selain `local`).
- Mengimpor handler atau komponen dari modul lain hanya untuk pratinjau.

Acuan penerapan: `apps/mod/vendor-compliance-edit/`.
