# SPEC: contract-payment

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` Task 1.3 dan 2.2 |
| Requirement | `docs/requirement/contract_management.md` §7 |

## Tujuan Modul

Modul **`contract-payment`** mengatur jadwal pembayaran kontrak yang sedang berjalan: termin, syarat pencairan, tagihan penyedia, dan status uang yang masuk. Pembayaran aktual tidak diketik sebagai buku besar. Keuangan menyinkronkan ID transaksi eksternal yang unik per organisasi.

Modul `contract` tetap menjadi hub. Tab Termin & Pembayaran membuka modul ini dengan `contract_id`.

## Flow

1. Tim pengadaan atau PIC menyusun termin: urutan, jenis, nilai atau persen, dan tanggal rencana.
2. Total jenis `term` tidak boleh melebihi nilai berjalan. Uang muka, retensi, dan jenis lain tidak dijumlahkan. Centang rekonsiliasi mewajibkan jumlah jenis `term` sama dengan nilai berjalan.
3. Syarat pencairan (manual, milestone, progres, BAST, dokumen) dicatat pada termin. Saat pengajuan, syarat yang belum terpenuhi tetap hanya menjadi catatan.
4. Pada kontrak berstatus berjalan, penyedia mengajukan tagihan. Nilai tagihan yang masih terbuka tidak boleh melebihi nilai termin.
5. Keuangan menyetujui, meminta revisi, menolak, atau membatalkan. Nilai yang disetujui tidak boleh melebihi yang ditagihkan maupun sisa nilai termin. Persetujuan ditolak bila syarat belum terpenuhi: BAST dan progres harus berstatus disetujui, milestone selesai atau terverifikasi, dokumen tersedia atau tercatat terpenuhi, dan syarat manual tercatat terpenuhi. Pengecualian hanya bila pemutus mengirim override dan catatan; keduanya masuk jejak audit.
6. Keuangan mengirim `payment_sync` dengan ID transaksi eksternal. ID yang sama memperbarui baris yang sama. ID yang sudah terikat tagihan lain ditolak. Jumlah berstatus lunas tidak boleh melebihi nilai yang disetujui.
7. Status termin mengikuti fakta: tertagih, dibayar sebagian, atau lunas. Status tagihan tidak pernah disamakan dengan status pembayaran.

### Status / state

Termin: `scheduled | eligible | invoiced | partially_paid | paid | on_hold`.

Tagihan: `draft | submitted | under_review | revision_required | approved | rejected | cancelled`.

Pembayaran: `pending | processing | paid | failed | reversed`.

Pengajuan dari layar ini langsung berstatus `submitted`. `draft` tetap sah bila sudah terisi dan diajukan ulang dari `revision_required`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Menyusun termin dan syarat, membaca pembayaran |
| `contract-owner` | Menyusun termin dan syarat pada kontrak yang menjadi tanggung jawabnya |
| `keu` | Membaca, memutuskan tagihan, menerima sinkron pembayaran |
| `vendor` | Membaca dan mengajukan tagihan kontrak sendiri |

Penyedia murni dibatasi `vendor_user` → `vendor_id` → `contract.vendor_id`. PIC murni hanya melihat kontrak dengan `pic_user_id` dirinya. Staf luas (`developer`, `tim-pengadaan`, `keu`, `executive`) melihat seluruh tenant. Grup `executive` belum diberi menu di skrip 282.

## Requirement yang Dicakup

- Requirement §7.1–§7.4 — termin, tagihan, pembayaran, dan status
- §7.3.1 — jadwal jenis termin direkonsiliasi dengan nilai berjalan; uang muka dan retensi di luar jumlah itu
- §7.3.2 — persetujuan tagihan gagal bila syarat termin belum terpenuhi, kecuali pengecualian berotorisasi dengan catatan audit
- §7.3.3 — satu termin boleh punya beberapa transaksi; tiap transaksi punya ID eksternal
- §7.3.4 — uang yang lunas tidak melebihi nilai yang disetujui
- §7.3.5 — status tagihan berbeda dari status pembayaran
- §7.3.6 — sinkron memakai ID transaksi eksternal unik per organisasi

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `contract_payment_term` | Tambah, ubah, dan status mengikuti tagihan serta uang lunas |
| `payment_term_requirement` | Syarat pencairan |
| `payment_request` | Tagihan dan nilai yang disetujui |
| `payment_transaction` | Pembayaran tersinkron, unik per `tenant_id` + `external_transaction_id` |
| `audit_log` | Jejak simpan termin, syarat, ajukan, putusan, dan sinkron |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | pelaksanaan | Nilai berjalan, status, PIC, penyedia |
| `bast` | pemeriksaan | Status BAST yang disyaratkan termin; yang dihitung tanpa rujukan adalah BAST pelaksanaan |
| `progress_report` | progres | Status laporan progres yang disyaratkan termin |
| `contract_milestone` | progres | Status milestone yang disyaratkan termin |
| `contract_document` | pelaksanaan | Ada tidaknya dokumen yang dirujuk syarat |
| `vendor_user` | vendor | Batas data milik penyedia dan penerima revisi |
| `fw_group_has_users` | framework | Lingkup peran dan penerima notifikasi keuangan |
| `fw_notifikasi` | framework | Kabar tagihan dan permintaan revisi |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | baca `contract`; dibuka dari tab Termin & Pembayaran | Knex. UI hub hanya `openModule` |
| `contract-progress` | baca `progress_report` dan `contract_milestone` | Tidak saling memanggil. Persetujuan tagihan membaca status progres dan milestone |
| `contract-bast` | baca `bast` | Tidak saling memanggil. Persetujuan tagihan membaca status BAST pada kontrak yang sama |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada action proxy. Modul lain membaca tabel lewat Knex bila perlu |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul | semua grup di atas | 0 |
| `term_list` | `term` | `list` | Daftar termin, syarat halaman ini, ringkasan uang | semua grup di atas | 0 |
| `term_upsert` | `term` | `upsert` | Tambah atau ubah termin | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `requirement_upsert` | `requirement` | `upsert` | Tambah atau ubah syarat | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `invoice_submit` | `invoice` | `submit` | Ajukan tagihan | `developer`, `vendor` | 1 |
| `invoice_decide` | `invoice` | `decide` | Setujui, revisi, tolak, atau batalkan. Setujui gagal bila syarat belum terpenuhi, kecuali `override` plus catatan | `developer`, `keu` | 1 |
| `payment_sync` | `payment` | `sync` | Upsert pembayaran by ID eksternal | `developer`, `keu` | 1 |
| `payment_list` | `payment` | `list` | Daftar transaksi | semua grup di atas | 0 |

`payment_sync` menerima `payment_request_id`, `external_transaction_id`, `paid_amount`, `paid_at`, `status`. Tagihan harus sudah disetujui.

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Ajukan tagihan | `eprocNotify` + `audit_log` | Anggota `keu`, kecuali pengaju |
| Revisi atau tolak | `eprocNotify` + `audit_log` | Pengaju dan akun penyedia pada kontrak itu |
| Setujui / sinkron | `audit_log` | Tidak dikirim sebagai notifikasi |

Kegagalan kirim notifikasi tidak membatalkan simpan.

## Dependensi Helper `_shared`

- `eprocContractPaymentHelpers` — rekonsiliasi nilai, ikatan ID eksternal, matriks status, gerbang syarat persetujuan
- `eprocContractPaymentService` — daftar, simpan, ajukan, putuskan, sinkron, lingkup
- `eprocNotify`, `eprocAudit`, `eprocTenant`, `eprocTahapContext.ownVendorId`
- `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Buku besar, pajak, atau pencairan di sistem keuangan
- Mengubah nilai berjalan kontrak (addendum)
- Menerbitkan BAST atau mengesahkan progres
