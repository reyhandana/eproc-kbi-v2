# SPEC: workflow

| Field | Nilai |
|-------|-------|
| Status | Implementasi Fase 1 |
| Plan | `docs/superpowers/specs/2026-10-27-workflow-engine-hardcut-design.md` |
| Requirement | `docs/requirement/workflow_engine_spesifikasi_integrasi_modul.md` §8.1 (katalog, langkah, routing, assignment, publish) |

## Tujuan Modul

Admin merancang **Workflow Definition** berversi: kunci proses, langkah (node), jalur (edge), resolver penerima, mode routing, dan kebijakan ad-hoc. Runtime eksekusi milik `_shared/eprocWorkflowEngine` — modul ini tidak mengubah status dokumen bisnis.

## Flow

1. Admin membuka katalog (`workflow_definitions`) sebagai **grid kartu** (bukan tabel). **Tidak ada tambah/salin katalog** — `workflow_key` dipanggil hard-coded dari modul bisnis (`eprocApproval.workflowKeyForTipeDokumen`); baris katalog dipasang lewat seed SQL.
2. Ubah nama/modul/aktif katalog dibuka di dialog `AppFormDialog` (kunci proses terkunci).
3. Ikon mata / judul → tab **`workflow-view`** (baca kanvas). Pensil / Ubah rancangan → tab **`workflow-edit`** (tambah langkah, jalur, publikasi).
4. Engine memakai versi `published` terbaru per `workflow_key` saat `startWorkflow`.

### Seed contoh (struktur Grahatama)

| `workflow_key` | Modul | Ringkas alur |
|----------------|-------|--------------|
| `PURCHASE_REQUEST_APPROVAL` | PROCUREMENT | Unit → Divisi → [Anggaran 1.04.02.03] → gerbang amount → Direktur (skrip 379) |
| `VENDOR_ONBOARDING_VERIFICATION` | VENDOR_MANAGEMENT | Kepatuhan 1.04.03.02 → Vendor 1.04.04.02 → Kepala Divisi Pengadaan (skrip 380; sekuensial, tanpa PARALLEL_FORK) |

### Status / state

Definisi: `aktif` / `nonaktif`.  
Versi: `draft` → `published` → `retired`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Penuh |
| `admin-master-data` | CRUD definisi dan publikasi |
| `admin-sistem` | Penuh |

## Requirement yang Dicakup

- Dokumen WME §7.1 — tabel definisi/konfigurasi
- Dokumen WME §8.1 butir 1, 3, 4, 7 — katalog, routing/assignment, ad-hoc dasar, publish
- Dokumen WME §18 Fase 1 — master definition/version + publish (tanpa simulator visual)

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `workflow_definitions` | Katalog proses |
| `workflow_versions` | Draf / terbit / diganti |
| `workflow_nodes` | Langkah template |
| `workflow_edges` | Jalur template |
| `workflow_assignment_policies` | Resolver penerima |
| `workflow_routing_policies` | AUTO/MANUAL/HYBRID/CONDITIONAL |
| `workflow_adhoc_policies` | Izin review/revisi |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `organisasi_level`, `organisasi`, `jabatan`, `user_jabatan`, `user_instansi` | master organisasi | Picklist resolver via `eprocStruktur` (scope instansi actor) |
| `workflow_instances` | engine | Tolak hapus bila sudah dipakai |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` / `*-approval` | baca versi terbit | `startApproval` → `startWorkflow` di `_shared` |
| `master-alur-sistem` | diganti | RBAC dihapus di skrip 373 |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada; runtime lewat `_shared` |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka katalog | developer, admin-master-data, admin-sistem | 0 |
| `definition_list` | `definition` | `list` | Daftar definisi | sama | 0 |
| `definition_get` | `definition` | `get` | Detail + graf versi kerja | sama | 0 |
| `definition_insert` | `definition` | `insert` | Ditolak UI/API (katalog lewat seed) | sama | 1 |
| `definition_update` | `definition` | `update` | Ubah nama/modul/aktif | sama | 1 |
| `definition_delete` | `definition` | `delete` | Hapus draf belum terbit | sama | 1 |
| `definition_copy` | `definition` | `copy` | Ditolak UI/API | sama | 1 |
| `picklist_module_key` | `picklist` | `module_key` | Filter katalog | sama | 0 |

Rancangan (get / node / edge / version / picklist resolver): lihat `workflow-view` dan `workflow-edit`.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Publikasi | `audit_log` | jejak admin |

Outcome transaksi diterbitkan engine (`workflow_outbox_events`), bukan UI ini.

## Dependensi Helper `_shared`

- `eprocWorkflowTypes` (nama tabel)
- `eprocStruktur` (`getActorInstansiId`, `picklistJabatanForActor`, `picklistOrganisasiForActor`)
- `eprocAudit`, `eprocMdHelpers`, `fwModuleHelpers`

## Bukan Tanggung Jawab Modul Ini

- Eksekusi task, inbox, keputusan approver (`eprocWorkflowEngine` / modul `*-approval`).
- Status domain PR/vendor/kontrak (adapter modul bisnis).
- Flow builder visual, simulator, SLA, monitoring (Fase 3 dokumen).
- Parallel fork/join penuh dan insert ad-hoc runtime (Fase 2).
