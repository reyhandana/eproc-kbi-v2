# SPEC: request-view

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/08-request.md` |
| Requirement | FSD-3.2–3.3, PRD §5.3; Tech Spec §6.1 |

## Tujuan Modul

Profil **baca** Purchase Request (detail satu tab). Tidak tampil di menu (`onmenu=0`); dibuka sebagai tab multi-instance dari daftar `request` lewat `openRequestView` (`payload.request_id`). Tanpa id → pesan “tidak ditemukan”.

Mutasi form tidak ada di sini. Pemohon dapat **mengajukan** dari profil (`request_submit`), **menghapus** request (draft / dikembalikan / ditolak), membuka form `request-edit` bila status masih dapat diubah, dan **mencetak** halaman. Layout mengikuti mockup detail PR: header + meta strip, Informasi Permintaan, Daftar Kebutuhan, Preferensi Pengadaan, Lampiran, Alur Persetujuan (stepper), Riwayat Aktivitas, footer Buat Procurement Requisition (aktif setelah disetujui). Form keputusan approver **bukan** tanggung jawab modul ini (`request-approval`).

## Flow

1. Daftar `request` memanggil `openRequestView({ request_id, request_judul })`.
2. Handler `request_get` (plus sync approval) mengisi meta, informasi, kebutuhan (flat dari `lingkup`), calon vendor, lampiran, alur, dan aktivitas.
3. Tombol Ubah → `useRequestEdit` (panel/tab).
4. Proses Lanjutan → Ajukan (`request_submit`) / Hapus → event `fw:request-saved`.

### Status / state

Baca semua status. Edit/ajukan hanya `draft` / `dikembalikan`. Label `pending` = Menunggu Persetujuan.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `unit-pemohon` | Baca + submit |
| `approver` / `keu` / `kepatuhan` / `tim-pengadaan` | Baca |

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
| `request-monitoring` | dibuka dari pantauan pengadaan | `useRequestView('request-monitoring')`; profil baca saja (tanpa ubah / proses lanjutan / buat paket); tombol kembali mengaktifkan modul itu |
| `request-edit` | tombol Ubah | `useRequestEdit` + `useRbac('request-edit')` |
| Tabel domain | baca | Knex `_shared/eprocRequestService` |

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

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Submit | `fw_log_activity` + approval / `fw-notifikasi` | Approver |
| Submit / edit di panel | `fw:request-saved` | Profil memuat ulang |

## Dependensi Helper `_shared`

- `eprocRequestService.ts` — `dataList`, `requestGet`, `requestSubmit`, `requestDokumenList`
- `eprocRequestHelpers.ts`

## Bukan Tanggung Jawab Modul Ini

- Daftar paginasi — `request`
- Wizard form, lampiran/tim/vendor mutasi — `request-edit`
- Membentuk paket — `paket`
