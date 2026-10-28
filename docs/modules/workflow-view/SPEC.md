# SPEC: workflow-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Pisah list / view / edit workflow |

## Tujuan Modul

Tampilan **baca** rancangan workflow (kanvas Vue Flow memenuhi sisa tinggi halaman). Tidak menambah/ubah langkah. Ubah dilakukan di `workflow-edit`. Riwayat versi tidak ditampilkan di layar ini.

## Flow

1. Dibuka dari katalog `workflow` (ikon mata / judul) lewat `useWorkflowView`.
2. Muat `definition_get` — kanvas read-only memenuhi area bawah hero.
3. Bila versi terbit: **Buat draf & ubah** → `version_create_draft` lalu buka `workflow-edit`.
4. Bila sudah draf: **Ubah rancangan** membuka `workflow-edit`.
5. **Kembali** menutup tab dan membuka katalog.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `admin-master-data` | Baca + buat draf |
| `admin-sistem` | Penuh |

## Tabel DB

Dibaca: `workflow_*` (via `_shared/eprocWorkflowAdminService`). Tidak menulis kecuali `version_create_draft`.

## Hubungan modul

| Modul | Arah |
|-------|------|
| `workflow` | sumber buka tab |
| `workflow-edit` | tujuan ubah rancangan |

Vue hanya `module('workflow-view', …)`.

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `data_list` | Buka layar |
| `definition_get` | Detail + graf |
| `version_create_draft` | Draf dari terbit |
| `picklist_*` | Label jenis/resolver (baca) |

## Bukan tanggung jawab

- Katalog / ubah nama workflow → `workflow`
- Tambah/ubah langkah/jalur/publish → `workflow-edit`
