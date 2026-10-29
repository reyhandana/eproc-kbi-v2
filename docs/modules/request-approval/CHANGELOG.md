# Changelog: request-approval

## 2026-10-30 — pesan tenant & jabatan aktif

### Fixed
- Daftar inbox memakai `useActorWorkContext` + `user_jabatan_id` (storage selaras `request-view`: `fw:request:user_jabatan_id`).
- Handler `user_jabatan_list`; skrip RBAC `456_request-approval_user_jabatan_list_rbac.sql`.
- `instansiOf` tidak lagi menutupi error asli dengan teks «Organisasi tenant belum terpasang…» (`request-approval.ts`, `eprocRequestApprovalInbox.ts`).

## 2026-10-29 — daftar tanpa subteks Langkah N

### Changed
- Kolom Status daftar inbox: hanya pil status tugas (subteks «Langkah …» dihapus).

## 2026-10-29 — inbox kosong approver GTN

### Fixed
- `approval_list` / `approval_get` / `approval_decide` memfilter `workflow_*` dengan `instansi_id` penempatan jabatan (selaras WME), bukan `config_tenant_id` (`instansi.tenant_id`).

## 2026-10-28 — kolom daftar: Konseptor + Anggaran

### Changed
- Kolom **HPS** diganti **Anggaran** (`request_pagu`, fallback HPS).
- Kolom **Konseptor** (nama + jabatan snapshot) ditambah setelah **Unit**.
- Filter Metode dihilangkan; ringkasan KPI memakai total anggaran menunggu.

### Removed
- Kolom **Metode** di tabel daftar (dan filter Metode).

## 2026-10-28 — tinjau lewat request-view + tab Peninjauan

### Changed
- **Tinjau** membuka modul `request-view` (payload `approval_tugas_id`, `initial_tab: peninjauan`) alih-alih detail inline.
- Logika `approval_get` / `approval_decide` dipindah ke `_shared/eprocRequestApprovalInbox.ts` (tetap diekspos di handler modul ini).
- Setelah keputusan: event `fw:request-approval-decided` memuat ulang daftar.

### Removed
- Orkestrator tidak lagi memasang `RequestApprovalDetailView` di modul inbox.

## 2026-10-28 — alur diawali konseptor

### Changed
- Timeline tugas diawali langkah **Konseptor** (user yang mengajukan).

## 2026-10-28 — decide memakai user_jabatan_id

### Fixed
- `approval_decide` / aksi tugas meneruskan `user_jabatan_id` ke WME (tenant kolom dari organisasi jabatan).

## 2026-10-28 — WME + aksi Verifikasi / routing HYBRID

### Changed
- Runtime tugas/timeline dari `workflow_*` (bukan `approval_*` + `md_alur`).
- `approval_get` mengembalikan `available_actions` + `next_routing`; tombol primer **Setujui** atau **Verifikasi** menurut tipe node.
- `approval_decide` menerima `verify` dan opsional `next_routing` (alihkan ke Unit Anggaran pada langkah Kepala Divisi).
- SPEC: konfigurasi alur → modul `workflow`; hapus rujukan `master-alur-sistem`.

### Removed
- Ketergantungan dokumentasi/UI pada `md_alur_level` untuk nama langkah.

## 2026-10-23 — kolom No menggantikan checklist

### Changed
- Kolom centang di daftar diganti kolom **No** (nomor urut lintas halaman).

## 2026-10-19 — detail tinjau selaras PR

### Changed
- `approval_get`: lingkup lengkap (item + subtotal) dan dokumen pendukung via `loadRequestLingkupTree`.
- Layar tinjau: struktur sama `request-view` (informasi, anggaran, jadwal, rincian, dokumen) + kartu konteks langkah/pemohon.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-30 — modul baru

### Added

- Modul `request-approval`: inbox Purchase Request (daftar tugas milik user, detail + timeline, keputusan setuju / tolak / kembalikan).
- `request_submit` (modul `request`) membuat instance tipe `request` dan `request_status` `pending`; `approval_decide` menjalankan `decideApproval` + `syncRequestApproval` (status terminal + lepas saldo bila ditolak/dikembalikan, commit flag reserved bila disetujui) dalam satu transaksi.
- Action: `data_list`, `approval_list`, `approval_get`, `approval_decide`.
- Registrasi modul + RBAC (`134_insert_request-approval_module.sql`): `developer`, `approver`, `direksi`, `admin-sistem`. Alur dari `master-alur-sistem` flag `request`.

### Changed

- (kosongkan bila tidak ada)

### Fixed

- Glob tes API memuat `request-approval/*.test.ts`.
- Aktivitas inbox memakai `loadRequestApprovalAktivitas` (terpisah dari `eprocApprovalView.loadRequestAktivitas`).
- Sinkron lazy atomik: transaksi bila pemanggil belum dalam trx; `approved_by` / `updated_by` dari tugas terakhir yang sudah diputuskan bila aktor kosong.

### Removed

- (kosongkan bila tidak ada)
