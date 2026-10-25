# Changelog: plan-approval

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-09-30 — standar UI baru (rule 25)

### Changed
- Daftar approval: breadcrumb, kartu ringkasan personal, filter Tahun/Unit/Jenis/Status + cari + Export CSV, tabel dengan urut server-side, pil status tugas berikon, paginasi bernomor (menggantikan tab Menunggu/Riwayat).
- Detail approval: hero + kartu angka, Informasi/Jadwal/Dokumen, Riwayat Persetujuan (timeline baru), Aktivitas Terakhir; tombol keputusan di hero.
- `approval_list`: parameter `status`, `plan_tahun`, `unit`, `jenis_pengadaan_id`, `sort_field`/`sort_order`, `summary`; `approval_get`: `aktivitas`.
- Helper bersama dipindah ke `_shared` (`eprocDetailRules`, `describeAktivitas`, `loadPlanAktivitas`) karena dipakai modul `plan` dan `plan-approval`.

## 2026-09-29 — modul baru

### Added
- Modul `plan-approval`: daftar tugas (Menunggu saya / Riwayat), detail paket + timeline, keputusan setuju/tolak/kembalikan dengan catatan (wajib untuk tolak/kembalikan).
- `approval_decide` menjalankan `decideApproval` + sinkron status paket dalam satu transaksi.
- Registrasi modul + RBAC (`122_insert_plan-approval_module.sql`): `developer`, `approver`, `direksi`, `admin-sistem`.
