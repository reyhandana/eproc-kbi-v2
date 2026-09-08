# SPEC: usulan-view

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/08-usulan.md` |
| Requirement | FSD-3.2–3.3, PRD §5.3; Tech Spec §6.1 |

## Tujuan Modul

Profil **baca** usulan pengadaan (hero + KPI + tab). Tidak tampil di menu (`onmenu=0`); dibuka sebagai tab multi-instance dari daftar `usulan` lewat `openUsulanView` (`payload.usulan_id`). Tanpa id → pesan “tidak ditemukan”.

Mutasi form tidak ada di sini. Pemohon dapat **mengajukan** dari profil (`usulan_submit`) dan membuka wizard `usulan-edit` bila status masih dapat diubah.

## Flow

1. Daftar `usulan` memanggil `openUsulanView({ usulan_id, usulan_judul })`.
2. Handler `usulan_get` (plus sync approval) mengisi hero, KPI, dan tab Ringkasan (identitas & anggaran termasuk RUP; metode boleh kosong) / Lingkup (kartu + rincian) / Lampiran.
3. Tombol Ubah → `useUsulanEdit` (wizard panel/tab).
4. Tombol Ajukan → `usulan_submit` lalu event `fw:usulan-saved`.

### Status / state

Baca semua status. Edit/ajukan hanya `draft` / `dikembalikan`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `unit-pemohon` | Baca + submit |
| `approver` / `keu` / `kepatuhan` / `tim-pengadaan` | Baca |

## Requirement yang Dicakup

- FSD-3.2 — Monitoring isi usulan
- FSD-3.3 — Status & notifikasi
- PRD §5.3 — Procurement requisition

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `usulan` / `rencana_item` / `approval_*` | Hanya saat `usulan_submit` (sama service list/edit) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `usulan*` / `usulan_lingkup*` | domain usulan | Profil + rincian HPS + identitas |
| `md_metode` / `md_jenis_pengadaan` / `rencana_item` | modul tetangga | Label di bundel get |
| `tenant_config` | `config-engine` | Flags |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `usulan` | dibuka dari daftar | `useUsulanView` — bukan `module('usulan')` |
| `usulan-edit` | tombol Ubah | `useUsulanEdit` + `useRbac('usulan-edit')` |
| Tabel domain | baca | Knex `_shared/eprocUsulanService` |

Tidak boleh: impor handler modul lain, `module('usulan', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka profil + meta flag | semua grup di atas | 0 |
| `usulan_get` | `usulan` | `get` | Bundel detail | semua | 0 |
| `usulan_submit` | `usulan` | `submit` | Ajukan dari profil | `developer`, `unit-pemohon` | 1 |
| `usulan_dokumen_list` | `usulan_dokumen` | `list` | Daftar lampiran | semua | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Submit | `fw_log_activity` + approval / `fw-notifikasi` | Approver |
| Submit / edit di panel | `fw:usulan-saved` | Profil memuat ulang |

## Dependensi Helper `_shared`

- `eprocUsulanService.ts` — `dataList`, `usulanGet`, `usulanSubmit`, `usulanDokumenList`
- `eprocUsulanHelpers.ts`

## Bukan Tanggung Jawab Modul Ini

- Daftar paginasi — `usulan`
- Wizard form, lampiran/tim/vendor mutasi — `usulan-edit`
- Membentuk paket — `paket`
