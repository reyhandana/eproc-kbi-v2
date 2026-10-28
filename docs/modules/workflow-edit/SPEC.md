# SPEC: workflow-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Pisah list / view / edit workflow |

## Tujuan Modul

Tab penuh untuk **mengubah rancangan**: tambah/ubah/hapus langkah dan jalur, buat draf, publikasi. Form langkah memakai `AppFormDialog` di atas halaman (bukan modal bertingkat di katalog).

## Flow

1. Dibuka dari katalog `workflow` atau dari `workflow-view` lewat `useWorkflowEdit`.
2. Muat `definition_get` + picklist resolver/org/jabatan (scope instansi actor lewat `eprocStruktur`).
3. Versi terbit: banner + **Buat draf baru** sebelum edit.
4. Draf: **Tambah langkah** / **Tambah jalur** membuka dialog form; klik kotak/jalur di kanvas untuk ubah/hapus.
5. **Publikasikan** memvalidasi graf lalu menonaktifkan versi terbit lama.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `admin-master-data` | CRUD rancangan + publish |
| `admin-sistem` | Penuh |

## Tabel DB

Ditulis/dibaca: `workflow_versions`, `workflow_nodes`, `workflow_edges`, `workflow_*_policies` via `_shared/eprocWorkflowAdminService`.

## Hubungan modul

| Modul | Arah |
|-------|------|
| `workflow` | sumber buka tab |
| `workflow-view` | tampilan baca |

Vue hanya `module('workflow-edit', …)`.

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `data_list` | Buka layar |
| `definition_get` | Detail + graf |
| `version_create_draft` / `version_publish` | Draf / terbit |
| `node_*` / `edge_*` | Mutasi langkah/jalur |
| `picklist_*` | Form resolver; `jabatan` / `organisasi` via `picklistJabatanForActor` / `picklistOrganisasiForActor` |

## Bukan tanggung jawab

- Katalog definisi → `workflow`
- Tampilan baca saja → `workflow-view`
- Tambah `workflow_key` baru → seed SQL (kunci hard-coded di modul bisnis)
