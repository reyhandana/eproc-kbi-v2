# UI standar — daftar, detail, dan form tambah/ubah (acuan: modul `plan`)

**Untuk modul biasa (list / detail / form) yang baru, rule ini mengalahkan bagian "Acuan UI" dan "A. Modul biasa — `dev-ref-customer`" di `03-ui-primevue.md`** (shell `drc-shell` header · body · footer). Acuan visual dan struktur kini adalah modul **`apps/mod/plan/`** (RUP). Dashboard tetap mengikuti `dev-ref-dashboard-customer` (`13-dashboard-data-source.md`). Modul lama tidak wajib direfaktor; terapkan saat modul disentuh besar atau dibuat baru. Aturan lain (`01-core`, `16-user-facing-errors`, `21_addon_header-modul-dari-fw-modules`, RBAC, isolasi modul) tetap berlaku.

Bila desain layar berbeda eksplisit dari standar ini, mockup layar mengalahkan rule ini; catat bedanya di `SPEC.md`.

---

## 1. Struktur file modul

| File | Peran (contoh di `apps/mod/plan/`) |
|------|-----------------------------------|
| `{id}.vue` | Orkestrator: `currentView` list/detail, `pageError` + `AppPageAlert`, muat picklist, buka dialog, aksi kirim/hapus, `handleSave(payload, mode)` |
| `components/{X}ListView.vue` | Halaman daftar (§3) |
| `components/{X}DetailView.vue` | Halaman detail (§4) |
| `components/{X}FormDialog.vue` | Dialog tambah/ubah dua kolom (§5) |
| `components/RefStatusTag.vue`, `RefHighlightText.vue`, `UserAvatar.vue`, `ApprovalTimeline.vue` | Komponen kecil **lokal modul** (salin pola, jangan impor lintas-modul) |
| `components/{x}Status.js` | Label, nada warna, ikon status + aturan boleh-ubah/ajukan/hapus per status (satu sumber untuk list & detail) |
| `form-rules.ts` | Murni: bagian form, `evaluateForm` (kelengkapan), `validateForSave(values, mode)` — **wajib ada tes** |
| `detail-rules.ts` | Murni: hari relatif, durasi, persen, inisial — kini di `apps/mod/_shared/eprocDetailRules.ts` (dipakai `plan` + `plan-approval`); modul lain impor dari sana |
| `helpers.ts` | Backend murni: matriks status, `resolve{X}Sort` (whitelist), `format{X}Kode`, `describeAktivitas` — ada tes |
| `{id}.css` | Token `--drc-*` (fallback `--fw-*`/`--p-*`), kelas `.pl-*`-setara per modul; **gaya dialog ditulis global** (dialog di-teleport keluar root modul) |

Orkestrator: daftar tetap mounted (`v-show`), detail `v-if` dengan spinner saat muat; setelah mutasi tandai daftar kotor lalu muat ulang. Judul, subjudul, dan breadcrumb dari metadata `fw_modules` (`name`, `description`, `menu`) sesuai `21_addon_header-modul-dari-fw-modules.md` — breadcrumb: ikon rumah › grup menu (segmen ke-2 `fw_modules.menu`) › singkatan dalam kurung pada nama modul (mis. "RUP") atau nama utuh.

## 2. Ukuran & tata letak umum

- Halaman datar (bukan `drc-shell`): root modul `overflow: hidden; height: 100%`, kontainer halaman `.pl-page` `flex: 1; min-height: 0; overflow-y: auto; gap: .75rem; padding: .75rem 1rem`.
- **Anak halaman wajib `flex: 0 0 auto`** (`.pl-page > *`) — tanpa ini kartu menyusut dan footer paginasi terpotong, halaman tidak bisa di-scroll.
- Skala ringkas: judul halaman 1,4rem/700; subjudul .85rem; kontrol PrimeVue `size="small"`; kartu radius .7rem, padding .75–1rem; teks tabel .85rem.
- Ikon: PrimeIcons (`pi pi-*`); tombol ikon-saja wajib `aria-label`.
- Tabel lebih lebar dari kartu → bungkus `.pl-table-scroll { overflow-x: auto }`.
- `Select` dengan nilai "semua" bernilai kosong **wajib `placeholder="Semua …"`** (PrimeVue menganggap `''` = belum dipilih).

## 3. Halaman daftar

Urutan: **breadcrumb → judul + subjudul + tombol utama "Tambah … " (kanan atas) → 4 kartu ringkasan → kartu filter → kartu tabel (footer paginasi di dalam kartu)**.

- **Kartu ringkasan (4):** ikon tile 2,75rem (biru/hijau/hijau/oranye), label kecil, angka 1,3rem/700; nilai uang ringkas ("Rp18,75 M"). Angka dari `summary` respons list (mis. `status_counts`, `total_pagu`, `tahun_options`) yang mengikuti filter **kecuali filter status**.
- **Filter:** Tahun/Unit/Jenis/Status (label kecil di atas), kolom cari dengan ikon (Enter = terapkan, tombol hapus kata kunci), tombol **Export** (menu popup, CSV lewat API dengan filter aktif, BOM UTF-8), tombol muat ulang. Semua filter dan **urutan kolom diproses server** (whitelist kolom di `helpers.ts`, kunci asing → urutan default).
- **Tabel (`DataTable` native, `lazy`, `removable-sort`):** kolom checkbox; kolom utama = judul biru (klik = detail) + baris kedua abu (uraian/sub); kolom bertumpuk dua baris (mis. Unit/Jenis & Metode/Jadwal/Pagu & Saldo); **Status = pil berwarna + ikon** (`RefStatusTag`, teks Indonesia mis. Disetujui, Proses Persetujuan, Draft, Revisi, Ditolak); kolom **Aksi**: ikon mata (detail), pensil (ubah, hanya bila status mengizinkan), titik tiga (`Menu` popup: Lihat detail, aksi status, Hapus merah). Highlight kata kunci pakai `RefHighlightText` + `appliedKeyword` (`10-table-search-highlight.md`).
- **Footer kartu:** "Baris per halaman [select]" + "1–5 dari N ..." di kiri; tombol halaman bernomor (jendela 5) + panah di kanan.
- Tanggal singkat `formatDate(v, 'DM3Y')`, rupiah `formatRupiah` (`09-formatters-utils.md`); tanpa data → teks kosong yang ramah.

## 4. Halaman detail

Urutan: **breadcrumb (… › Detail …) → kartu hero → (pesan status) → grid dua kolom**.

- **Hero:** tile ikon bulat, judul, **kode dokumen** (abu), "unit • tahun", pil status; kanan: **Kembali** (outlined), **Ubah** (outlined primer, hanya status yang boleh diubah), **Proses Lanjutan ▾** (biru, `Menu` popup, isi menurut status & hak akses; sembunyikan tombol bila menu kosong); di bawahnya 4 kartu angka (contoh: Pagu, Terpakai, Saldo, Utilisasi %).
- **Kolom kiri:** kartu **Informasi** (`dl` 2 kolom label abu / nilai; orang = `UserAvatar` inisial + nama; tanggal = ikon kalender; **Uraian** di bawah garis pemisah), kartu **Jadwal** (3 tile: tanggal + "Dalam N hari"/"N hari lalu", durasi), kartu **Dokumen Pendukung** (daftar berkas dengan Lihat/Unduh bila fitur ada; bila belum → keadaan kosong).
- **Kolom kanan:** **Riwayat Persetujuan** (timeline: lingkaran ikon status hijau/oranye/merah/abu, judul langkah + pil, avatar + nama + waktu `HARI_DMY_JAM`, catatan dalam kotak abu berkutip) dan **Aktivitas Terakhir** (ikon nada, judul, "Oleh {nama}", waktu di kanan; dari `audit_log` lewat `describeAktivitas`).
- Pesan peringatan (revisi/ditolak + catatan approver) dan info (menunggu persetujuan) tampil di atas grid dengan `Message`.
- Aturan tombol/aksi per status berasal dari **satu matriks status** (`{x}Status.js` di UI dan `helpers.ts` di server harus sama); server tetap menolak aksi yang tidak diizinkan.

## 5. Dialog tambah / ubah

> **Pembaruan:** untuk form tambah/ubah modul **transaksi**, bentuk dialog di §5 digantikan tab penuh `{id}-edit` — lihat `26_addon_form-tab-modul-transaksi.md`.

- `AppModalDialog` (`03-ui-primevue.md` §4) dengan `width="min(66rem, 96vw)"`, `dialog-class="pl-dialog"`, judul "Tambah …/Ubah …" + subjudul singkat; header putih + tile ikon lewat CSS global `.pl-dialog` (jangan ubah `AppModalDialog`).
- **Grid dua kolom** `minmax(0,1fr) 20rem` (satu kolom < 900px): kiri = **kartu bagian** (ikon + judul bagian; grid 2/3 kolom; label di atas kontrol, wajib bertanda `*` merah); kanan (sticky) = **Ringkasan** (ikon, label abu, nilai tebal, live) + **Kelengkapan Informasi** (persen + bar hijau + checklist per bagian `n/m` yang bisa dibuka untuk melihat isian kosong) + kartu peringatan oranye untuk hal yang belum tersedia (mis. dokumen).
- Kontrol: master → `Select` (filter, show-clear, placeholder); uang → `InputGroup` addon "Rp" + `InputNumber` (locale id-ID); tanggal → `DatePicker` `date-format="dd MM yy"` (locale Indonesia global di `app.js`); teks panjang → `Textarea` + penghitung "n/1000".
- **Footer:** Batal · **Simpan Draft** (isian minimal wajib; simpan lalu tutup, kembali ke daftar) · **Simpan & Lanjutkan** (semua isian wajib; simpan lalu buka detail). Aturan kelengkapan/validasi hanya di `form-rules.ts` (dites); server tetap memvalidasi ulang. Galat server tampil di dalam dialog (`Message` error), bukan toast.
- Persen kelengkapan = terisi ÷ total × bobot isian; sisa bobot dicadangkan untuk bagian yang belum ada fiturnya (mis. dokumen). Bagian/kartu yang datanya belum tersedia disembunyikan, bukan dipalsukan.

## 6. Backend pendukung

- `*_list`: paginasi (`listResponse`), filter, `sort_field`/`sort_order` via whitelist, `summary` (hitungan per status, total, opsi tahun). `*_get`: detail + timeline approval + `aktivitas`. Picklist per kebutuhan filter/form (action + RBAC terdaftar lewat skrip).
- Kode dokumen otomatis (`{PREFIX}-{tahun}-{urut 4 digit}`) di kolom `*_kode`, dihitung dalam transaksi dengan `pg_advisory_xact_lock` per tenant+tahun; skrip DDL mengisi data lama.
- Jejak audit via `writeAudit` (nilai Knex `fn.now()` otomatis dibuang oleh `toAuditJson`); aksi audit distandarkan agar terbaca di "Aktivitas Terakhir".

## 7. Checklist modul baru

1. Struktur file §1 lengkap; komponen kecil lokal (tanpa impor lintas-modul).
2. List: breadcrumb, 4 kartu, filter + cari + export, tabel lazy + sort server, pil status berikon, aksi mata/pensil/kebab, paginasi bernomor; halaman bisa di-scroll (`.pl-page > * { flex: 0 0 auto }`).
3. Detail: hero + stat + grid dua kolom; Proses Lanjutan menurut status; timeline & aktivitas.
4. Dialog: dua kolom + ringkasan + kelengkapan; Simpan Draft / Simpan & Lanjutkan; `form-rules.ts` + tes.
5. Teks pengguna Bahasa Indonesia tanpa istilah teknis (`16-user-facing-errors.md`); warna via token dengan fallback dark/light; `aria-label` tombol ikon.
6. `SPEC.md` + `CHANGELOG.md` (`22_addon_eproc-module-spec.md`); skrip SQL di `docs/database/script/` (dieksekusi dengan konfirmasi — `23_addon_sql-eksekusi-dengan-konfirmasi.md`).

Varian daftar tugas/persetujuan (tanpa tombol Tambah, filter status personal, aksi Tinjau, keputusan di hero detail): `apps/mod/plan-approval/`.

Acuan kode: `apps/mod/plan/` (`plan.vue`, `components/`, `form-rules.ts`, `detail-rules.ts`, `helpers.ts`, `plan.css`). Skill: `primevue-development`, `tailwindcss-development`.

**Varian detail/form terpisah:** bila detail dan form dibuka dari banyak tempat (daftar, modul lain), boleh dipecah menjadi modul/tab sendiri (mis. `request` → `request-view` + `request-edit`) — tampilan tetap ikut standar ini; form boleh satu tab penuh (bukan dialog) dengan kartu bagian + panel Ringkasan/Kelengkapan di kanan dan footer Batal · Simpan Draft · Simpan & Lanjutkan. Acuan: `apps/mod/request*`.
