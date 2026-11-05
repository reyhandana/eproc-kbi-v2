# dual-vue-document-viewer (vendored)

Salinan lokal paket pratinjau berkas agar `npm ci` di CI dan server deploy **tidak** meng-clone repositori privat.

| | |
|---|---|
| Asal | `https://git.integra.id/said/file-preview.git` |
| Commit | `8adef3c97333cb82cb8e1c3971ac235c7590bf2b` |
| Versi | `1.3.18` |
| Dipakai | `dist/document-viewer.vue3.js` + `dist/document-viewer.css` lewat `apps/web/resources/js/plugins/documentViewer.js` |

Pembaruan: clone/checkout commit baru di mesin yang sudah terautentikasi ke git.integra.id, salin `dist/` + `LICENSE`, lalu sesuaikan versi/commit di sini dan di `package.json`.
