# SPEC: vendor-compliance-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Requirement | Desain manajemen kelengkapan penyedia |

## Tujuan Modul

Panel tinjauan kelengkapan. Tim pengadaan memutuskan setiap versi dokumen (setuju, revisi, tolak). Untuk **pendaftaran atau usulan awal** saja: kartu identitas + langkah aktivasi penyedia. Untuk **perbaikan data** (penyedia pernah terverifikasi / verifikasi ulang): hanya putusan per kelengkapan.

## Flow

1. Dibuka dari Manajemen Vendor dengan `vendor_id`.
2. `compliance_get` mengembalikan `review_mode`:
   - **`onboarding`** — belum pernah terverifikasi/disahkan (registrasi, usulan, pending pertama). Tampil kartu identitas (satu kolom, diff bila ada, **Tandai lengkap**) dan footer langkah aktivasi (`vendor_status_set`).
   - **`kelengkapan`** — perbaikan data: penyedia pernah disetujui, status aktif/nonaktif/daftar hitam, riwayat `verifikasi_ulang`, atau jejak audit `reverify`. **Tanpa** kartu identitas dan **tanpa** footer langkah; reviewer hanya `dokumen_decide` per jenis.
3. `identity_mark` hanya untuk `review_mode = onboarding`.
4. `dokumen_decide` menulis status versi dan jejak review. Revisi dan tolak wajib catatan.
5. `vendor_status_set` hanya untuk `review_mode = onboarding` — menyelesaikan tugas `VENDOR_COMPLIANCE_REVIEW` / aktivasi pertama (ambang + item kritis).

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `tim-pengadaan` | Meninjau |
| `admin-master-data` | Meninjau |

## Tabel DB

Dibaca dan ditulis: `vendor`, `vendor_dokumen`, `vendor_dokumen_review`, `vendor_requirement`, `vendor_requirement_type`, `vendor_riwayat`, `vendor_verifikasi`, `workflow_instances`, `workflow_tasks`, `audit_log` (jejak `identity_complete` bila onboarding).

## Option / action

| action_id | Fungsi |
|-----------|--------|
| `data_list` | Wajib framework |
| `compliance_get` | Muat tinjauan (+ `review_mode`) |
| `identity_mark` | Tandai identitas lengkap (onboarding saja) |
| `dokumen_decide` | Putusan per versi |
| `vendor_status_set` | Langkah aktivasi (onboarding saja) |

## Batas

Bukan antrian usulan. Persetujuan usulan tidak memakai ambang 90%. Evaluasi tender tidak mengubah status versi.
