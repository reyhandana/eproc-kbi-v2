# Changelog: procurement-request-approval

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — baca tabel paket + breakdown lingkup

### Changed
- List/get/decide memakai tabel `paket` (bukan `proc_req` yang sudah digabung).
- Detail memakai `procReqGet` sehingga `lingkup[]` + item per ruang lingkup tampil untuk mode multi.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-21 — menu disembunyikan sementara

### Changed
- `onmenu=0` — menu **Approval Proc. Request** nonaktif dari sidebar; section dipindah ke Procurement bersama ProcReq (skrip `204`).

## 2026-10-01 — modul baru

### Added
- Inbox approval Procurement Request (daftar tugas + detail + keputusan), registrasi + RBAC (`139`), alur dummy (`140`).
