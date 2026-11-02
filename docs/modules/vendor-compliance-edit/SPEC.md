# SPEC: vendor-compliance-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Requirement | Desain manajemen kelengkapan penyedia |

## Tujuan Modul

Panel tinjauan kelengkapan. Tim pengadaan memutuskan setiap versi dokumen (setuju, revisi, tolak). Aktivasi penyedia hanya lewat tombol **Aktifkan vendor**, setelah semua kelengkapan wajib disetujui.

## Flow

1. Dibuka dari Manajemen Vendor dengan `vendor_id`.
2. `compliance_get` mengembalikan `review_mode`:
   - **`onboarding`** — belum pernah terverifikasi/disahkan (registrasi, usulan, pending pertama).
   - **`kelengkapan`** — perbaikan data: penyedia pernah disetujui, status aktif/nonaktif/daftar hitam, riwayat `verifikasi_ulang`, atau jejak audit `reverify`.
3. Kartu **Identitas penyedia** tampil di kedua mode. Nilai yang berbeda dari data resmi terakhir (audit `update` terbaru, atau baseline persetujuan terakhir) ditampilkan `lama → baru` dengan tanda **Diubah**. Bila ada perubahan yang belum disetujui, tombol **Setujui** tetap ada (pendaftaran maupun perbaikan data) dan meminta konfirmasi.
4. `identity_mark` menyimpan jejak persetujuan identitas untuk nilai yang sedang ditinjau. Berlaku di kedua mode.
5. **Ringkasan** menampilkan dua angka. **Verifikasi wajib** = butir `is_onboarding_required` yang sudah disetujui ÷ seluruh butir wajib untuk tipe penyedia. **Kelengkapan vendor** = seluruh bagian yang terisi, termasuk yang tidak wajib. Jenis periodik (Pajak, Keuangan) dihitung sebagai kolam periode. Hanya jenis yang berlaku untuk `vendor_tipe` yang ditampilkan — PT tidak menampilkan KTP, perorangan tidak menampilkan NIB. Laporan keuangan audited dan non-audited tidak menjadi baris jenis sendiri; perbedaannya penanda **Audited** atau **Non-Audited** pada jenis Laporan Keuangan.
6. `dokumen_decide` menulis status versi dan jejak review. Daftar **Review dokumen** menampilkan yang menunggu persetujuan dan yang berstatus **Diminta Revisi**, ditambah yang baru disetujui pada sesi tinjauan yang sama. Bila tidak ada, panel daftar dan pratinjau tidak ditampilkan. Laporan pajak dan keuangan menampilkan paling banyak tiga tab periode; satu keputusan Setuju, Revisi, atau Tolak berlaku untuk ketiga berkas sekaligus. Setuju dan tolak berkas meminta konfirmasi di layar. Revisi dan tolak wajib catatan.
7. **Aktivasi penyedia** (`vendor_finalize` dengan status aktif) adalah satu-satunya perubahan status di layar ini. Setelah berhasil, tab tinjauan ditutup dan modul **Onboarding Vendor** (`vendor-approval`) dibuka kembali dengan daftar yang dimuat ulang. Keterangan opsional dan milik sesi tinjauan yang sedang berjalan. Sesi baru dimulai saat penyedia diajukan atau mengubah data kritis lagi; catatan aktivasi sebelumnya tidak diisi ulang. Tombol **Aktifkan vendor** hanya lolos bila identitas sudah disetujui (tidak ada perubahan yang masih menunggu **Setujui**) dan setiap butir wajib sudah disetujui. Versi lama yang sudah disetujui tidak menutup berkas baru yang masih draf, menunggu tinjauan, atau diminta revisi, termasuk NIB, akta, izin, pajak, dan keuangan. Izin usaha wajib minimal satu. Tidak ada ambang persen dan tidak ada pilihan status lain (menunggu, draf, tolak). Keputusan aktif menulis `vendor_verifikasi`, `vendor_riwayat`, dan audit, masing-masing dengan catatan sesi itu.
8. `vendor_status_set` keputusan setuju memakai gerbang yang sama (semua wajib disetujui). Layar tidak lagi menampilkan Kembalikan, Tolak penyedia, atau Setujui langkah.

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
| `compliance_get` | Muat tinjauan (+ `review_mode`, `identity`, `pemeriksaan`) |
| `identity_mark` | Setujui identitas (nilai yang sedang ditinjau) |
| `dokumen_decide` | Putusan per versi |
| `vendor_status_set` | Langkah aktivasi (onboarding saja) |
| `vendor_finalize` | Aktifkan penyedia bila semua kelengkapan wajib sudah disetujui |

## Batas

Bukan antrian usulan. Persetujuan usulan tidak memakai ambang 90%. Evaluasi tender tidak mengubah status versi.
