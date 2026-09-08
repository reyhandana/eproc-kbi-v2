# SPEC: prakondisi

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 07 Fase 2) |
| Plan | `docs/plans/07-prakondisi.md` |
| Requirement | FSD-2.2, FSD-2.3; PRD §5 (prakondisi pluggable) |

## Tujuan Modul

Mengelola **Izin Prinsip** dan **Persetujuan Anggaran** sebagai dua kapabilitas on/off independen (`prinsip_enabled`, `anggaran_enabled` di `tenant_config`). Bukan pengganti usulan; usulan boleh merujuk `prinsip_id` / `anggaran_id` (wajib hanya bila flag on).

## Flow

### Prinsip (FSD-2.2)

1. Unit pemohon buat draf (`prinsip_insert`).
2. Lengkapi dokumen (`prinsip_dokumen_*`) bila perlu.
3. Submit → `startApproval` tipe `prinsip` → status `menunggu_approval`.
4. Approver putuskan lewat approval engine → `ditandatangani` | `rejected` | `koreksi`.

### Anggaran (FSD-2.3)

Alur sama dengan entitas `anggaran` / tipe dokumen `anggaran`.

### Status / state

`draft → koreksi | menunggu_approval → ditandatangani | rejected`

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Semua action |
| `unit-pemohon` | CRUD draf + submit + dokumen |
| `approver` | Baca (keputusan lewat approval shared) |
| `tim-pengadaan` | Baca |
| `admin-sistem` | Baca + akses modul |

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `prinsip`, `prinsip_dokumen` | Izin prinsip |
| `anggaran`, `anggaran_dokumen` | Persetujuan anggaran |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `approval_*` | `_shared` | Submit & sync status |
| `tenant_config` | config-engine | Flag on/off |
| `fw_users` | FW | Audit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `usulan` | dibaca FK | `prinsip_id` / `anggaran_id` — wajib bila flag on |
| `config-engine` | baca flag | `prinsip_enabled`, `anggaran_enabled` |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul + meta flag | semua di atas | 0 |
| `prinsip_list` | `prinsip` | `list` | Daftar izin prinsip | … | 0 |
| `prinsip_get` | `prinsip` | `get` | Detail + dokumen | … | 0 |
| `prinsip_insert` | `prinsip` | `insert` | Buat draf | unit-pemohon, developer | 1 |
| `prinsip_update` | `prinsip` | `update` | Ubah draf/koreksi | unit-pemohon, developer | 1 |
| `prinsip_submit` | `prinsip` | `submit` | Ajukan approval | unit-pemohon, developer | 1 |
| `prinsip_dokumen_list` | `prinsip_dokumen` | `list` | Daftar dokumen | … | 0 |
| `prinsip_dokumen_upsert` | `prinsip_dokumen` | `upsert` | Tambah/ubah dokumen | unit-pemohon, developer | 0 |
| `prinsip_dokumen_delete` | `prinsip_dokumen` | `delete` | Hapus dokumen | unit-pemohon, developer | 0 |
| `anggaran_*` | (setara) | … | Mirror prinsip | … | … |

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocFlags`, `eprocApproval`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `EprocDomainCard` + `AppTable` (pola `master-data-metode`; dua tab + filter)

## Bukan Tanggung Jawab Modul Ini

- Usulan / paket / kontrak
- Approval UI putusan (engine shared / inbox)
- OTP publik (Fase 2 lanjutan)
