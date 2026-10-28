# Changelog: procurement-request-approval

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29

### Changed
- Kolom Status daftar: subteks **Langkah N** dihilangkan (selaras `request-approval`).
- Scope daftar memakai `user_jabatan_id` (`useActorWorkContext`); pesan actor memakai instansi, bukan “organisasi tenant”.
- `instansiOf` tidak lagi menelan error jabatan/instansi menjadi pesan tenant lama.

## 2026-10-28 — Grup approver-pengadaan

### Added
- Grup RBAC `approver-pengadaan` (Kepala Divisi Pengadaan) untuk Review Paket (`412`).

### Changed
- Otoritas Review Paket dipindah dari `tim-pengadaan` / `approver` ke `approver-pengadaan`.
- User seed `hari` dipindah ke `approver-pengadaan`; `kadivpeng` mendapat grup itu (cabut `approver`).

## 2026-10-28 — Review di detail paket (pola request)

### Changed
- Inbox hanya daftar; ikon mata membuka `procurement-paket-view` tab **Review** (hapus tombol Tinjau + detail inline).
- Keputusan Publish / Koreksi kembali + catatan di panel Review (pola `request-view`).

## 2026-10-28 — Review Paket (publish / koreksi)

### Changed
- Menu diaktifkan kembali sebagai **Review Paket** (`onmenu=1`, skrip `409`).
- Alur WME `PROCUREMENT_REQUEST_APPROVAL`: START → Kepala Divisi Pengadaan → END.
- Keputusan **Publish** menyinkronkan status paket ke `published` (siap masuk modul paket); UI hanya **Publish** + **Koreksi kembali**.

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
