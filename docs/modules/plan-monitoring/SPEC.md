# SPEC: plan-monitoring

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | FSD-2.1 (visibilitas peplanan), PRD §5.2 |

## Tujuan Modul

Modul **Monitoring RUP** memberi **tim pengadaan** (dan peran terkait) tampilan **read-only** atas paket RUP **berstatus dikirim** di **instansi** actor — tanpa batas visibilitas unit seperti modul `plan` untuk unit pemohon. Draft tidak ditampilkan. Dipakai untuk pantau pagu/saldo, jadwal, dan riwayat persetujuan lintas direktorat/unit.

## Flow

1. User tim pengadaan membuka modul (menu **Planning**) → daftar paket **dikirim** (`monitoring_list`) dengan filter tahun, unit, jenis, pencarian, ringkasan KPI (toggle), ekspor CSV.
2. Klik judul / ikon mata → detail (`monitoring_get`): hero, stat pagu, informasi paket, jadwal, timeline approval, aktivitas audit — **tanpa** ubah/hapus/ajukan/PR.
3. Scope data = `instansi_id` dari jabatan login; **tidak** memfilter `organisasi_kode` turunan unit actor.

### Status / state

Sama dengan `plan_item.plan_item_status` (draft, dikirim, …). Modul ini **tidak** mengubah status.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `tim-pengadaan` | Daftar, detail, filter, export |
| `admin-sistem` | Sama (operasional) |
| `executive` | Baca agregat lintas unit |

## Requirement yang Dicakup

- FSD-2.1 — Visibilitas RUP instansi untuk pengadaan
- PRD §5.2 — Peplanan (monitoring operasional)

## Tabel DB

### Ditulis

Tidak ada — modul read-only.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `plan`, `plan_item` | `plan` | Daftar & detail paket |
| `jenis_pengadaan`, `metode` | master | Label join & filter |
| `approval_*`, `audit_log` | framework/domain | Timeline & aktivitas (via helper plan) |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `plan` | baca tabel sama | Query Knex di `_shared/eprocPlanService` dengan scope `instansi` |
| `plan-edit` | — | Tidak dibuka dari monitoring (bukan tanggung jawab) |
| `plan-approval` | — | Keputusan approval tetap di modul approval |

Vue hanya memanggil `module('plan-monitoring', …)`.

## Action (option / action)

| action_id | option | action | Deskripsi | Grup |
|-----------|--------|--------|-----------|------|
| `data_list` | data | list | Meta buka modul | developer, tim-pengadaan, admin-sistem, executive |
| `user_jabatan_list` | user | jabatan_list | Jabatan aktif | sama |
| `monitoring_list` | monitoring | list | Daftar paginasi + summary | sama |
| `monitoring_get` | monitoring | get | Detail paket | sama |
| `monitoring_jenis_picklist` | monitoring | jenis_picklist | Filter jenis | sama |
| `monitoring_unit_picklist` | monitoring | unit_picklist | Filter unit (distinct paket instansi) | sama |
| `monitoring_metode_picklist` | monitoring | metode_picklist | Picklist metode | sama |

## Notifikasi

Tidak ada.

## `_shared`

- `eprocPlanService.ts` — `planMonitoringList`, `planMonitoringGet`, `planMonitoringDataList`, `planMonitoringUnitPicklist`; scope `PlanListScope = 'instansi'`.
- `eprocPlanHelpers.ts`, `eprocPlanApproval.ts` — join, sort, timeline (dipakai service plan).

## Bukan tanggung jawab

- CRUD paket RUP (`plan`, `plan-edit`).
- Keputusan approval (`plan-approval`).
- Impor RKAP / mutasi pagu.
