# Dialog input standar — AppFormDialog

**Untuk dialog input data (tambah/ubah baris, unggah berkas), rule ini mengalahkan pemakaian `AppModalDialog` bergaya form di `03-ui-primevue.md` §4 dan bentuk dialog di `25_addon_ui-standar-list-detail-form.md` §5.** `AppModalDialog` tetap untuk konfirmasi / aksi singkat (alasan tolak, pilih sumber).

## Aturan

1. Dialog input memakai komponen global **`AppFormDialog`** (header putih + badge, form kiri, panel **Ringkasan Data** kanan, footer Batal · [Draft] · Simpan). Detail komponen, kelas `afd-*`, dan pola unggah berkas: skill **`fw-form-dialog-standard`**.
2. Isian berkas memakai **`AppFileDropzone`** (bukan kolom path/tautan saja) dengan aksi unggah tervalidasi di server + RBAC.
3. Galat validasi/server tampil di dalam dialog (`error`), bukan toast. Teks pengguna Bahasa Indonesia (`16-user-facing-errors.md`).
4. Acuan implementasi: `apps/mod/vendor-edit/` (dialog baris NIB, izin, akta, pengurus, rekening, pengalaman). Modul lama tidak wajib direfaktor sampai disentuh besar.
