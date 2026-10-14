# Form tambah/ubah modul transaksi — tab penuh (bukan dialog)

**Untuk form tambah/ubah modul transaksi, rule ini mengalahkan §5 "Dialog tambah / ubah" di `25_addon_ui-standar-list-detail-form.md`** (dialog `{X}FormDialog`). Bagian lain rule 25 (daftar, detail, backend) tetap berlaku. Modul lama berbentuk dialog tidak wajib direfaktor sampai disentuh besar.

Acuan: `apps/mod/request-edit/` (Purchase Request) dan `apps/mod/plan-edit/` (RUP).

## Aturan

1. **Modul terpisah `{id}-edit`** (folder + `{id}-edit.ts` + `{id}-edit.vue` + `{id}-edit.css`), terdaftar `onmenu=0`, `onview=panel`, dibuka dari modul daftar/detail lewat composable `use{X}Edit()` → `modulesStore.openModule({ module_id: '{id}-edit', … }, false, payload, true)` (tab baru per record). Payload: `mode` (`create`/`edit`), PK record, `title`, `from_module_id`.
2. **Registrasi**: skrip SQL `docs/database/script/NNN_insert_{id}-edit_module.sql` — `fw_modules`, `fw_actions` (`data_list`, `{x}_get`, `{x}_insert`, `{x}_update`, picklist yang dipakai form), `fw_group_has_*` untuk `developer` + grup pemohon. `module_id` di `.vue` = `{id}-edit` (isolasi modul); tidak boleh memanggil modul daftar.
3. **Backend berbagi lewat `_shared`**: logika service/helper tinggal di `apps/mod/_shared/eproc{X}Service.ts` + `eproc{X}Helpers.ts`; handler `{id}.ts` dan `{id}-edit.ts` hanya dispatch tipis (pola `request`, `plan`).
4. **Tata letak**: header putih (tile ikon, judul "Tambah …/Ubah …", subjudul, `RefStatusTag`), badan scroll (`.re-body > * { flex: 0 0 auto }`), grid `minmax(0,1fr) 20rem` — kiri kartu bagian (ikon + judul, label di atas kontrol, wajib `*` merah), kanan sticky Ringkasan live + Kelengkapan Informasi (maks. 90%, checklist per bagian) + kartu peringatan bila ada hal belum tersedia; footer tetap: **Batal · Simpan Draft · Simpan & Lanjutkan**. Kontrol `size="small"`; CSS token `--drc-*` root `.module-{id}-edit`.
5. **Aksi footer**: *Simpan Draft* = validasi minimal, simpan, **tetap di form** (record dimuat ulang; lampiran/anak aktif setelah PK ada). *Simpan & Lanjutkan* = validasi lengkap, simpan, **tutup tab form**, lalu buka/aktifkan detail. Pengajuan approval dilakukan dari detail (Proses Lanjutan), bukan dari form.
6. **Sinkron ke modul daftar** lewat event window `fw:{x}-saved` (`detail: { pk, open_detail }`); modul daftar memuat ulang dan (bila `open_detail`) membuka detail. Detail boleh modul sendiri (`{id}-view`) atau tampilan di modul daftar.
7. **`form-rules.ts` + tes wajib** di folder `{id}-edit/` (`evaluateForm`, `validateForSave(values, mode)`); server tetap memvalidasi ulang. Galat server tampil di halaman (`Message` error), galat muat halaman lewat `AppPageAlert`.
8. **Dialog tetap boleh** hanya untuk sub-isian kecil di dalam form (mis. ruang lingkup) atau konfirmasi — memakai `AppModalDialog`.
9. Dokumentasi: `docs/modules/{id}-edit/SPEC.md` + `CHANGELOG.md` (`22_addon_eproc-module-spec.md`).
