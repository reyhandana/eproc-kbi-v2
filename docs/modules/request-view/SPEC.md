# SPEC: request-view

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/08-request.md` |
| Requirement | FSD-3.2–3.3, PRD §5.3; Tech Spec §6.1 |

## Tujuan Modul

Profil **baca** Purchase Request (detail satu tab). Tidak tampil di menu (`onmenu=0`); dibuka sebagai tab multi-instance dari daftar `request` (atau inbox `request-approval`) lewat `openRequestView` (`payload.request_id`). Tanpa id → pesan “tidak ditemukan”.

Mutasi form pemohon tidak ada di sini. Pemohon dapat **mengajukan** dari profil (`request_submit`), **menghapus** request (draft / dikembalikan / ditolak), membuka form `request-edit` bila status masih dapat diubah, **menyalin nomor**, dan **mencetak** halaman. Layout: page head, kartu identitas, 4 KPI, tabs SSOT (**Ringkasan** — kolom 70%: informasi, daftar kebutuhan, dokumen & lampiran (daftar kartu + Buka/Unduh, tanpa pratinjau) · kolom 30%: milestone, preferensi | **Approval** — timeline + kartu keputusan 40/60 | **Riwayat aktivitas**). **Buat Procurement Requisition** di menu Proses Lanjutan (aktif setelah disetujui; disembunyikan dari monitoring/approval).

Dari **`request-approval`**: payload `from_module_id: request-approval`, `approval_tugas_id`, opsional `initial_tab: peninjauan` — tab **Approval** dibuka otomatis **hanya** bila `approval_get.boleh_memutuskan`; selain itu tetap **Ringkasan**. Kartu keputusan menampilkan form bila boleh memutuskan, otherwise state kosong berikon; aksi lewat `approval_get` / `approval_decide` (`_shared/eprocRequestApprovalInbox`).

## Flow

1. Daftar `request` memanggil `openRequestView({ request_id, request_judul })`. Inbox approval memanggil dengan `approval_tugas_id` + `initial_tab: 'peninjauan'`.
2. Handler `request_get` (plus sync approval) mengisi meta, informasi, kebutuhan (flat dari `lingkup`), calon vendor, lampiran, alur, dan aktivitas. Baca diizinkan bila PR dalam scope jabatan/unit actor, **atau** user punya tugas WME pada PR, **atau** unit pengusul se-`instansi_id` (monitoring). Alur persetujuan **diawali Konseptor** (user yang mengajukan), lalu langkah atasan. Bila ada `approval_tugas_id`, muat juga `approval_get`.
3. Tombol Ubah → `useRequestEdit` (panel/tab) — disembunyikan dari monitoring/approval.
4. Proses Lanjutan → Ajukan (`request_submit`) / Hapus → event `fw:request-saved`.
5. Tab Approval → `approval_decide` (bila kartu keputusan tampil) → toast + `fw:request-approval-decided` + tutup tab kembali ke inbox.

### Status / state

Baca semua status. Edit/ajukan hanya `draft` / `dikembalikan`. Label `pending` = Menunggu Persetujuan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `unit-pemohon` | Baca + submit |
| `approver` / `tim-pengadaan` | Baca |

## Requirement yang Dicakup

- FSD-3.2 — Monitoring isi request
- FSD-3.3 — Status & notifikasi
- PRD §5.3 — Procurement requisition

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `request` / `plan_item` / `approval_*` | Hanya saat `request_submit` (sama service list/edit) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `request*` / `request_lingkup*` | domain request | Profil + rincian HPS + identitas |
| `md_metode` / `md_jenis_pengadaan` / `plan_item` | modul tetangga | Label di bundel get |
| `tenant_config` | `config-engine` | Flags |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` | dibuka dari daftar | `useRequestView` — bukan `module('request')` |
| `request-approval` | dibuka dari inbox | `useRequestView('request-approval')` + `approval_tugas_id`; tab Peninjauan; kembali ke inbox |
| `request-monitoring` | dibuka dari pantauan pengadaan | `useRequestView('request-monitoring')`; profil baca saja (tanpa ubah / proses lanjutan / buat paket); tombol kembali mengaktifkan modul itu |
| `request-edit` | tombol Ubah | `useRequestEdit` + `useRbac('request-edit')` |
| `procurement-paket-view` | (tidak dibuka dari hero) | data `proc_req` dari `request_get` tetap dipakai untuk badge proses pengadaan |
| Tabel domain | baca | Knex `_shared/eprocRequestService` + `eprocRequestApprovalInbox` |

Tidak boleh: impor handler modul lain, `module('request', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka profil + meta flag | semua grup di atas | 0 |
| `request_get` | `request` | `get` | Bundel detail | semua | 0 |
| `request_submit` | `request` | `submit` | Ajukan dari profil | `developer`, `unit-pemohon` | 1 |
| `request_delete` | `request` | `delete` | Hapus request (draft / dikembalikan / ditolak) dari profil | `developer`, `unit-pemohon` | 1 |
| `request_dokumen_list` | `request_dokumen` | `list` | Daftar lampiran | semua | 0 |
| `approval_get` | `approval` | `get` | Konteks tugas untuk tab Peninjauan | `developer`, `approver`, `direksi`, `admin-sistem` | 0 |
| `approval_decide` | `approval` | `decide` | Putuskan dari tab Peninjauan | sama | 1 |

Registrasi tambahan: `docs/database/script/396_request-view_approval_actions.sql`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Submit | `fw_log_activity` + approval / `fw-notifikasi` | Approver |
| Submit / edit di panel | `fw:request-saved` | Profil memuat ulang |

## Dependensi Helper `_shared`

- `eprocRequestService.ts` — `dataList`, `requestGet`, `requestSubmit`, `requestDokumenList`
- `eprocRequestHelpers.ts`
- `eprocRequestApprovalInbox.ts` — `approvalGet`, `approvalDecide` (tab Peninjauan)

## Bukan Tanggung Jawab Modul Ini

- Daftar paginasi inbox approval — `request-approval`
- Daftar paginasi — `request`
- Wizard form, lampiran/tim/vendor mutasi — `request-edit`
- Membentuk paket — `paket`
