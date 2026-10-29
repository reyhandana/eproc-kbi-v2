# SPEC: vendor-compliance-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Requirement | Desain manajemen kelengkapan penyedia |

## Tujuan Modul

Panel tinjauan kelengkapan. Tim pengadaan memutuskan setiap versi dokumen (setuju, revisi, tolak) lalu menyelesaikan langkah alur penyedia.

## Flow

1. Dibuka dari Manajemen Vendor dengan `vendor_id`.
2. `compliance_get` memuat versi, riwayat, persen terverifikasi, dan tugas alur yang terbuka.
3. `dokumen_decide` menulis status versi dan jejak review. Revisi dan tolak wajib catatan.
4. `vendor_status_set` menyelesaikan tugas `VENDOR_COMPLIANCE_REVIEW`. Aktivasi pertama hanya bila ambang dan item kritis terpenuhi. Penyedia yang sudah aktif tidak diturunkan.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `tim-pengadaan` | Meninjau |
| `admin-master-data` | Meninjau |

## Tabel DB

Dibaca dan ditulis: `vendor`, `vendor_dokumen`, `vendor_dokumen_review`, `vendor_requirement`, `vendor_requirement_type`, `workflow_instances`, `workflow_tasks`.

## Option / action

| action_id | Fungsi |
|-----------|--------|
| `data_list` | Wajib framework |
| `compliance_get` | Muat tinjauan |
| `dokumen_decide` | Putusan per versi |
| `vendor_status_set` | Lanjutkan, tolak, atau kembalikan |

## Batas

Bukan antrian usulan. Persetujuan usulan tidak memakai ambang 90%. Evaluasi tender tidak mengubah status versi.
