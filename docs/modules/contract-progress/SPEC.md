# SPEC: contract-progress

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` Task 1.2 |
| Requirement | `docs/requirement/contract_management.md` §6 |

## Tujuan Modul

Modul **`contract-progress`** memantau pekerjaan setelah kontrak berjalan: susunan milestone berbobot, laporan progres dari penyedia atau penanggung jawab, dan verifikasi pengawas. Progres yang tampil sebagai resmi hanya berasal dari laporan yang sudah disahkan.

Modul `contract` tetap menjadi hub. Tab Progres di sana membuka modul ini dengan `contract_id`.

Halaman ini daftar milestone. Tambah/ubah milestone, susunan bobot, serta pengajuan dan verifikasi laporan ada di dialog (`AppModalDialog`), bukan panel di bawah tabel.

## Flow

1. Tim pengadaan atau PIC kontrak menyusun milestone (judul, bobot, jadwal, hasil yang diharapkan).
2. Susunan bobot milestone aktif disimpan sekaligus dan harus berjumlah 100% pada model berbobot. Menyimpan satu milestone belum memaksa jumlah itu, agar milestone bisa ditambah bertahap.
3. Pada kontrak berstatus berjalan, penyedia atau PIC mengajukan laporan: periode, persentase periode ini, uraian, dan tautan bukti bila ada.
4. Pengajuan mengunci laporan sampai ada putusan, menandai milestone menunggu verifikasi, dan memberi tahu pengawas teknis serta PIC kontrak.
5. Pengawas memutuskan diterima, diterima sebagian, diminta revisi, atau ditolak. Putusan menulis baris verifikasi dan memperbarui status laporan serta milestone.
6. Laporan yang sudah disahkan atau ditolak tidak diubah di tempat. Koreksi dilakukan dengan versi baru yang menaut ke laporan sebelumnya.
7. Persentase kumulatif yang disahkan pada satu milestone tidak boleh melewati 100%. Mencapai 100% menyelesaikan milestone.

### Status / state

Milestone: `not_started` → `in_progress` | `awaiting_verification` → `revision_required` | `verified` | `completed`.

Laporan: `draft` | `submitted` | `under_review` → `revision_required` | `approved` | `rejected`.

Keputusan verifikasi: `accepted` | `partial` | `revision_required` | `rejected`.

Pengajuan dari layar ini langsung berstatus `submitted`. `under_review` tetap sah untuk diverifikasi bila sudah terisi.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Mengatur milestone dan dapat mengajukan laporan |
| `contract-owner` | Mengatur milestone dan mengajukan laporan pada kontrak yang menjadi tanggung jawabnya |
| `pengawas-teknis` | Melihat dan memverifikasi |
| `vendor` | Melihat dan mengajukan laporan kontrak sendiri |

Penyedia murni dibatasi `vendor_user` → `vendor_id` → `contract.vendor_id`. PIC murni (`contract-owner` tanpa grup staf luas) hanya melihat kontrak dengan `pic_user_id` dirinya. Staf luas (`developer`, `tim-pengadaan`, `pengawas-teknis`, `executive`) melihat seluruh tenant; `executive` belum diberi menu di skrip 281.

## Requirement yang Dicakup

- Requirement §6.1–§6.4 — milestone, laporan, verifikasi, dan status
- §6.3.1 — progres resmi = laporan terverifikasi
- §6.3.2 — bobot aktif = 100% untuk model berbobot
- §6.3.3 — kumulatif tidak melebihi 100%
- §6.3.4 — sunting laporan yang sudah disahkan lewat versi baru
- §6.3.6 — verifikasi progres tidak menerbitkan BAST

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `contract_milestone` | Tambah, ubah, susunan bobot, dan status mengikuti laporan |
| `progress_report` | Ajukan laporan atau versi baru |
| `progress_verification` | Putusan pengawas |
| `audit_log` | Jejak simpan milestone, ajukan, dan verifikasi |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `contract` | pelaksanaan | Pastikan kontrak ada, status berjalan, metode progres, PIC, penyedia |
| `vendor_user` | vendor | Batas data milik penyedia dan penerima revisi |
| `fw_group_has_users` | framework | Lingkup peran dan penerima notifikasi pengawas |
| `fw_notifikasi` | framework | Kabar pengajuan dan permintaan revisi |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `contract` | baca `contract`; dibuka dari tab Progres | Knex. UI hub hanya `openModule` |
| `contract-bast` | tidak saling memanggil | Verifikasi progres tidak membuat BAST |
| `contract-payment` | tidak saling memanggil | Termin membaca milestone nanti lewat tabel, bukan handler ini |

Tidak boleh: impor handler modul lain, `module('modul-lain')` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada action proxy. Modul lain membaca tabel lewat Knex bila perlu |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses modul | semua grup di atas | 0 |
| `milestone_list` | `milestone` | `list` | Daftar milestone + ringkasan | semua grup di atas | 0 |
| `milestone_upsert` | `milestone` | `upsert` | Tambah atau ubah satu milestone | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `milestone_reorder_weights` | `milestone` | `reorder_weights` | Simpan bobot; aktif harus 100% | `developer`, `tim-pengadaan`, `contract-owner` | 1 |
| `progress_list` | `progress` | `list` | Daftar laporan dan putusan terakhir | semua grup di atas | 0 |
| `progress_submit` | `progress` | `submit` | Ajukan laporan atau versi baru | `developer`, `tim-pengadaan`, `contract-owner`, `vendor` | 1 |
| `progress_verify` | `progress` | `verify` | Putuskan laporan | `developer`, `pengawas-teknis` | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Ajukan laporan | `eprocNotify` + `audit_log` | Anggota `pengawas-teknis` dan PIC kontrak, kecuali pengaju |
| Minta revisi | `eprocNotify` + `audit_log` | Pengaju dan akun penyedia pada kontrak itu |
| Terima / tolak | `audit_log` | Tidak dikirim sebagai notifikasi |

Kegagalan kirim notifikasi tidak membatalkan simpan.

## Dependensi Helper `_shared`

- `eprocContractProgressHelpers` — bobot, kumulatif, transisi status, versi laporan
- `eprocContractProgressService` — daftar, simpan, ajukan, verifikasi, lingkup
- `eprocContractHelpers.assertMilestoneWeightsSum100`
- `eprocNotify`, `eprocAudit`, `eprocTenant`, `eprocTahapContext.ownVendorId`
- `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Mengubah header kontrak, mengaktifkan kontrak, atau menerbitkan BAST
- Termin, tagihan, dan pembayaran
- Addendum perubahan baseline jadwal atau nilai
- Unggah berkas (bukti diisi sebagai tautan)
- Kolom kendala, isu, dan risiko terpisah — uraian laporan yang menampung narasi itu
