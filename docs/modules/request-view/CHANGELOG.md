# Changelog: request-view

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — daftar kebutuhan tabel halus

### Changed

- **Daftar kebutuhan** kembali memakai `DataTable` dengan shell rounded, stripe lembut, hover, dan tipografi angka tabular.

## 2026-10-29 — preferensi metode & vendor seragam

### Changed

- **Preferensi pengadaan**: **Metode usulan** dan **Calon vendor** memakai pola sama — judul di atas, isi kartu atau keterangan kosong.

## 2026-10-29 — calon vendor hanya bila ada daftar

### Changed

- **Preferensi pengadaan**: daftar **Calon vendor** (bukan tabel) selalu tampil; bila kosong, keterangan sesuai flag usulan unit.

## 2026-10-29 — dokumen tanpa pratinjau

### Changed

- Kartu **Dokumen & lampiran**: daftar kartu (bukan tabel) dengan meta jenis/tanggal/nomor dan tautan **Buka** / **Unduh**; pratinjau inline dihapus.

## 2026-10-29 — tautan View milestone

### Added

- Kartu **Milestone**: tautan **View** di kanan tahap yang sudah ada (RUP / paket pengadaan / kontrak).

## 2026-10-29 — riwayat aktivitas per orang

### Changed

- Tab **Riwayat aktivitas**: timeline per orang (titik + garis) dengan daftar aksi di bawah nama; **setiap kegiatan** menampilkan tanggal singkat.

## 2026-10-29 — layout Ringkasan 70/30

### Changed

- Tab **Ringkasan**: **70%** informasi + daftar kebutuhan + dokumen; **30%** milestone (atas) + preferensi (bawah).

## 2026-10-29 — auto-tab Approval

### Changed

- Tab **Approval** aktif otomatis hanya bila dibuka dari **`request-approval`** dan `approval_get.boleh_memutuskan`; buka dari daftar PR / monitoring / deeplink tanpa aksi tetap di **Ringkasan**.

## 2026-10-29 — milestone di bawah preferensi

### Changed

- Kartu **Milestone** pindah ke kolom preferensi (40%), tepat di bawah **Preferensi pengadaan**; dokumen tetap 60% kanan.

## 2026-10-29 — milestone di tab Ringkasan

### Added
- Kolom **30%** kartu **Milestone** (Rencana → PR → Pengadaan → Kontrak → Pekerjaan → Selesai); tahap aktif dari `requestMilestone.ts` (plan_item, status request, paket terkait).

## 2026-10-29 — subjudul identitas kategori · item

### Added
- Di bawah nomor PR: `{kategori} - {n} item` (dari kategori request + jumlah baris kebutuhan).

## 2026-10-29 — hero identitas tanpa grid meta

### Changed
- Kartu identitas: grid Unit / Pemohon / Tanggal / Kategori / Sumber Anggaran dihapus (detail ada di tab Ringkasan).

## 2026-10-29 — daftar kebutuhan di Ringkasan

### Changed
- Tab **Daftar kebutuhan** dihapus; tabel kebutuhan + total estimasi pindah ke tab **Ringkasan** (di bawah informasi permintaan).

## 2026-10-29 — Ringkasan preferensi / dokumen 40/60

### Changed
- Tab **Ringkasan**: kartu **Preferensi pengadaan** (40%) dan **Dokumen & lampiran** (60%) sejajar; informasi permintaan tetap full-width di atas.

## 2026-10-29 — tab Approval (timeline + form)

### Changed
- Tab **Approval** selalu ada; label menggantikan **Peninjauan**.
- Kartu **Persetujuan** (timeline) pindah dari Ringkasan ke tab Approval; layout **40/60** dengan kartu **Keputusan** (`PeninjauanPanel` variant form).
- Kartu **Keputusan** selalu tampil; bila tidak ada aksi, isi diganti ikon + keterangan (bukan form).

## 2026-10-29 — tab pill seperti procurement-paket-view

### Changed
- Tab detail: PrimeVue `Tabs` diganti nav pill (`rv-tabs-nav` / `rv-tab-btn`) selaras **`procurement-paket-view`**.

## 2026-10-29 — Buat ProcReq di menu Proses Lanjutan

### Changed
- **Buat Procurement Requisition** jadi item menu **Proses Lanjutan** (nonaktif sampai PR disetujui + hak `proc_req_insert`); tombol terpisah di header dihapus.

## 2026-10-29 — persetujuan di tab Ringkasan

### Changed
- Tab **Persetujuan** dihapus; timeline persetujuan vertikal (`ApprovalTimeline`) pindah ke kartu sidebar tab **Ringkasan**.
- Sidebar Ringkasan: kartu Status & proses / Aktivitas terbaru dihapus.
- Timeline persetujuan: baris **jabatan** di bawah nama approver (`approver_jabatan_nama` dari `loadApprovalTimeline`; konseptor memakai snapshot `request.jabatan_nama`).

## 2026-10-28 — hapus aktor keu/kepatuhan

### Removed

- Aktor baca `keu` dan `kepatuhan` (grup dihapus, skrip `421`).

## 2026-10-28 — buat ProcReq bawa request_id

### Fixed
- Tombol buat Procurement Request mengirim `request_ids` + `request_seed` dari detail PR (sebelumnya form terbuka tanpa PR terpilih).

## 2026-10-28 — baca dari monitoring se-instansi

### Fixed
- `request_get`: viewer dengan `instansi_id` sama dengan unit pengusul PR boleh membaca di luar scope jabatan/unit (perbaiki “Data request tidak ditemukan” dari `request-monitoring`).

## 2026-10-28 — tab Peninjauan dari request-approval

### Added
- Tab **Peninjauan** (form catatan + Tolak / Kembalikan / Setujui|Verifikasi) bila dibuka dari `request-approval` dengan `approval_tugas_id`.
- Action `approval_get` / `approval_decide` di handler (service `_shared/eprocRequestApprovalInbox`); RBAC skrip `396_request-view_approval_actions.sql`.
- Auto-aktifkan tab Peninjauan saat `initial_tab: peninjauan` / `from_module_id: request-approval`.

### Changed
- Tombol kembali dari approval mengaktifkan modul `request-approval`; aksi pemohon (ubah / proses lanjutan / buat ProcReq) disembunyikan seperti mode monitoring.
- `useRequestView` + profil: cadangan payload (memory/session) agar `request_id` tidak hilang di tick pertama mount (sama pola `procurement-paket-view`).
- `request_get`: approver yang punya tugas WME pada PR boleh membaca di luar scope jabatan/unit (perbaiki “Data request tidak ditemukan” dari inbox).

## 2026-10-28 — alur diawali konseptor

### Changed
- Stepper/timeline persetujuan diawali langkah **Konseptor** (user yang mengajukan), lalu atasan pada jalur jabatan.

## 2026-10-28 — konteks user_jabatan_id

### Changed
- Muat detail/submit/hapus menyertakan `user_jabatan_id` lewat `useRequestWorkContext` (organisasi scope server).

## 2026-10-27 — redesign Detail PR (hero + KPI + tabs)

### Changed
- Judul/subjudul halaman dari metadata `fw_modules` (`pl-title` / `pl-subtitle`), pola sama modul `request` / `plan`.
- Layout detail mengikuti mockup: page head hybrid (**Kembali** · **Salin nomor** · **Cetak PR** · **Ubah** · **Proses Lanjutan**), hero (nomor, status, badge **Proses pengadaan** bila ada `proc_req`, meta), 4 KPI (estimasi / pagu / selisih / tanggal dibutuhkan), tabs SSOT Ringkasan · Daftar kebutuhan · Persetujuan · Riwayat.
- Tab Ringkasan: informasi + preferensi + dokumen (daftar kiri + `AppDocumentPreview`); sidebar Status & proses + Aktivitas terbaru (tautan ke tab Riwayat).

### Removed
- Kartu **Paket terkait** di hero detail request.

### Changed
- Kartu identitas hero diselaraskan dengan `procurement-paket-view`: judul + nomor di kiri, badge di kanan, grid label (Unit / Pemohon / Tanggal / Kategori / Sumber Anggaran).

### Added
- Desain: `docs/superpowers/specs/2026-10-27-request-view-redesign-design.md`.

## 2026-10-25 — kembali dari monitoring

### Changed

- Profil yang dibuka dari `request-monitoring` menampilkan tombol **Kembali** ke daftar monitoring, dan menyembunyikan ubah, proses lanjutan, serta buat procurement request.

## 2026-10-22 — keadaan kosong + kembali ke daftar

### Changed
- Tab dibuka tanpa request (mis. dari menu) kini menampilkan keadaan kosong sederhana: ikon + satu kalimat dengan tautan ke **daftar Purchase Request** (tanpa tombol).
- Tombol **Purchase Request** (ex-Kembali) menutup tab detail lalu mengaktifkan modul daftar `request`; berlaku juga setelah hapus.

## 2026-10-22 — riwayat sampai tahap paket saat ini

### Changed
- Riwayat Aktivitas jadi timeline perjalanan (lama → baru, badge fase **PR** / **Paket**) seperti `procurement-paket-view`, menyambung dari PR sampai tahap paket saat ini: paket dibentuk, diajukan, keputusan approver, diumumkan/berjalan/selesai, serta tahap pengadaan yang sedang berjalan atau sudah ditutup.
- `request_get.aktivitas` memuat hingga 50 baris dan menambah `fase` / `sumber_label` (helper `loadRequestPaketAktivitas` di `_shared/eprocProcReqApproval.ts`; sumber paket lewat `paket_item_source`).

### Added
- Komponen lokal `ActivityTimeline.vue` + gaya `rv-act-*`.

## 2026-10-21 — tanpa breadcrumb

### Removed
- Breadcrumb di header detail (selaras kebijakan global di `themes/base.css`).

## 2026-10-21 — layout detail mockup ProcurePro

### Changed
- Detail PR mengikuti mockup: header (judul + Kembali/Cetak), meta strip (nomor, status, tanggal, unit, pemohon, prioritas, tanggal dibutuhkan), Informasi Permintaan dua kolom, Daftar Kebutuhan datar + total estimasi, Preferensi Pengadaan (calon vendor + badge Direkomendasikan/Alternatif), Lampiran berkas, Alur Persetujuan stepper horizontal, Riwayat Aktivitas, footer Buat Procurement Requisition.
- Status `pending` dilabeli **Menunggu Persetujuan**.
- `request_get` menambah `pemohon_nama` dari `fw_users`.

### Removed
- Hero KPI lama (Pagu/Lingkup/Dokumen) dan kartu Lingkup multi-ruang terpisah diganti daftar kebutuhan datar.

## 2026-10-21 — sumber anggaran teks bebas

### Changed
- Detail Sumber Anggaran menampilkan nilai apa adanya (bukan normalisasi CAPEX/OPEX).

## 2026-10-21 — tampilan Informasi Request

### Added
- Detail Informasi Request: kategori kebutuhan, tanggal dibutuhkan, prioritas, lokasi penggunaan, justifikasi.

### Changed
- Lokasi dipindah ke Informasi Request.
- Hero: HPS & selisih pagu diganti hitungan lingkup; HPS dihapus dari kartu Anggaran (kolom DB tetap).

### Removed
- Kartu Jadwal & Pelaksanaan dari detail.

## 2026-10-19 — selaras form PR

### Changed
- Isian detail ditampilkan sebagai **view read-only** (label di atas, kotak nilai) mengikuti urutan form tambah/ubah request.
- Lingkup: nama/uraian + tabel rincian; dokumen pendukung sebagai tabel kolom sama seperti form.
- Kartu terpisah **Anggaran** (sumber, pagu, HPS dari rincian) dan **Jadwal & Pelaksanaan**; informasi request disederhanakan.
- Lokasi/jadwal dibaca dari `request_detail`; tanpa jangka waktu / justifikasi penunjukan / saldo RUP di hero.
- Hero: label Dokumen; HPS & selisih pagu konsisten dengan rincian.

## 2026-10-19 — jadwal & dokumen PR

### Changed
- Informasi: tanpa jenis/metode; jadwal target mulai/selesai pengadaan; dokumen pendukung menampilkan nomor/tanggal/publik.

## 2026-10-19 — selaras form request-edit

### Changed
- Kartu Informasi: field yang dihapus di form (PIC, Kategori, Kode Anggaran, Jenis Kontrak, TKDN, PIC Teknis, Cara Pembayaran) tidak ditampilkan; Sumber Anggaran dengan normalisasi CAPEX/OPEX.

### Removed
- Baris Paket RUP di kartu Informasi (selaras form PR mandiri).

## 2026-10-01 — kartu Procurement Request

### Added
- Kartu Procurement Request pada detail PR: daftar ProcReq turunan dan status pemrosesan.

## 2026-09-30 — standar UI baru (rule 25)

### Changed
- Detail request: hero (nomor, unit, tahun, status) + 4 kartu angka (HPS, Pagu, Saldo/Selisih, Lampiran), Informasi Request, Lingkup & Rincian, Dokumen Pendukung, Riwayat Persetujuan, Aktivitas Terakhir. Tab lama dihapus.
- Tombol Kembali / Ubah / Proses Lanjutan (Ajukan, Ajukan ulang, Hapus menurut status dan hak akses).

### Added
- Aksi `request_delete` di modul ini (tombol Hapus di detail).

## 2026-09-10 — Rename usulan-view → request-view

### Changed

- `module_id` / folder: `usulan-view` → `request-view` (skrip `116`); composable `useRequestView`.

## 2026-09-08 — picklist RUP

### Changed

- Ringkasan menampilkan **Plan Umum Pengadaan** di atas identitas.

## 2026-09-08 — tanpa tim & penyedia

### Removed

- Tab dan KPI Tim / Penyedia.

## 2026-09-08 — metode opsional

### Changed

- Ringkasan menampilkan metode kosong bila unit belum mengusulkan.

## 2026-09-08 — identitas & anggaran

### Changed

- Tab Ringkasan menampilkan seluruh field identitas/anggaran/pelaksanaan.

## 2026-09-08 — multi ruang lingkup

### Changed

- Tab Lingkup menampilkan kartu ruang lingkup + tabel rincian + justifikasi + total HPS.

## 2026-09-08 — v0.1

### Added

- Modul profil baca request (`onmenu=0`, tab multi-instance).
- Layout hero + KPI + tab Ringkasan / Lingkup / Lampiran / Tim / Penyedia.
- Action `request_get`, `request_submit`, `request_dokumen_list`.
- Registrasi RBAC `docs/database/script/080_insert_request-edit_request-view_modules.sql`.
- Composable `useRequestView`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
