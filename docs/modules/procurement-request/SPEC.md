# SPEC: procurement-request

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3–4) |
| Requirement | Alur pengadaan: PR → Procurement Request → Paket |

## Tujuan Modul

Daftar **Paket Pengadaan (ProcReq)** — dokumen permintaan pengadaan yang dibentuk **tim pengadaan** dari Purchase Request (PR) yang sudah disetujui, sebelum menjadi Paket. Terletak di antara `request` (PR) dan `paket`.

**Detail** dibuka di modul terpisah `procurement-paket-view` (tab multi-instance) lewat `useProcReqView`. Form tambah/ubah di `procurement-request-edit`; inbox persetujuan di `procurement-request-approval` (`onmenu=0`). Logika di `_shared/eprocProcReqService.ts`.

**Menu:** section **Procurement** (`010;Procurement`), urutan sebelum Paket (skrip `204`).

## Flow

### Tiga pola pembentukan
| Pola | Aturan |
|------|--------|
| `pr_langsung` | Tepat satu PR disetujui; semua item dengan sisa jumlah dimuat otomatis ke satu ProcReq. |
| `konsolidasi` | Item dari ≥ 2 PR berbeda yang disetujui digabung dalam satu ProcReq. |
| `pemecahan` | Item dari tepat satu PR; sebagian jumlahnya dialokasikan ke ProcReq ini, sisanya ke ProcReq lain. |

Relasi ProcReq ↔ PR many-to-many di **level item** (`proc_req_item_source.qty_alokasi`). Alokasi dicek di server dalam transaksi dengan kunci baris sumber (`FOR UPDATE`): `qty_alokasi ≤ qty item PR − alokasi aktif ProcReq lain`.

### Status PR turunan
Alokasi aktif = jumlah alokasi pada ProcReq berstatus selain `ditolak`/`dibatalkan`. PR ditampilkan "diproses sebagian/penuh" dari hitungan ini (tabel `request` tidak diubah); `request_get` memuat `proc_req[]` + `alokasi_status`.

### Status / state
`draft` → `pending` (ajukan) → `disetujui` / `ditolak` / `dikembalikan` (→ `pending` lagi) ; `disetujui` → `published` (umumkan) atau `dibatalkan` (alasan wajib). Setiap transisi dicatat di `paket_status_history`. Edit user: `draft` / `dikembalikan` / `disetujui`; ajukan hanya `draft`/`dikembalikan`; hapus `draft`/`dikembalikan`/`ditolak`. Status **published+** hanya diubah superadmin (`proc_req_update_published` di modul form).

### Pengumuman (`proc_req_publish`)
Dari status **Disetujui**, tim pengadaan memilih:
1. **Langsung** — status → `published`, `paket_tanggal_publish` = sekarang; paket masuk katalog tender.
2. **Terjadwal** — status tetap `disetujui`; simpan `paket_tanggal_publish` masa depan. Saat `list`/`get` setelah waktu tiba, status dinaikkan otomatis ke `published` (lazy, tanpa job terpisah).

### Pengajuan & approval
`proc_req_submit` memeriksa kelengkapan (judul, metode, ≥1 item, HPS > 0, jadwal bila ada penyedia diundang), memvalidasi ulang alokasi, lalu `startApproval` (tipe dokumen `procurement_request`, nilai = HPS → alur master dipilih menurut instansi dan rentang nilai). Status disinkronkan lazy dari instance approval.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Buat, ubah, ajukan, hapus, batalkan |
| `approver`, `executive` | Baca daftar dan detail |

## Tabel DB

Ditulis: `paket`, `paket_item`, `paket_item_source`, `paket_tahap`, `paket_persyaratan`, `paket_dokumen`, `paket_tim`, `paket_vendor`, `paket_status_history`, `paket_lingkup` (mode multi). Dibaca: `request*`, `plan_item`, `md_metode`, `md_tahap`, `organisasi`, `vendor`, `approval_*`. API UI tetap memakai alias `proc_req_*`.

## Daftar option/action

| action_id | Deskripsi | log |
|-----------|-----------|-----|
| `data_list` | Buka modul | 0 |
| `proc_req_list` | Daftar (filter tahun/pola/metode/status/kata kunci, urut server, `summary`) | 0 |
| `proc_req_get` | Detail + item/sumber + anak + timeline + aktivitas | 0 |
| `proc_req_submit` | Ajukan persetujuan | 1 |
| `proc_req_publish` | Umumkan paket (mode `langsung` / `terjadwal` + `tgl_publish`) | 1 |
| `proc_req_delete` | Hapus | 1 |
| `proc_req_cancel` | Batalkan ProcReq disetujui | 1 |

## Event

Window event `fw:proc-req-saved` (dari form) memuat ulang daftar; bila `open_detail` → buka `procurement-paket-view`.

## Dependensi Helper `_shared`

`eprocProcReqService.ts`, `eprocProcReqHelpers.ts`, `eprocProcReqApproval.ts`, `eprocApproval.ts`, `eprocApprovalView.ts`, `eprocRequestService.ts` (picklist), `eprocVendorService.ts` (KBLI).

## Bukan Tanggung Jawab Modul Ini

Profil detail UI — `procurement-paket-view`. Pembentukan Paket dari ProcReq (`paket_proc_req`), tahap 6–10, unggah berkas nyata, notifikasi email.

## Catatan: menjadi paket (2026-10-01)

ProcReq `disetujui` dapat dibentuk menjadi paket lewat modul `paket` (`paket_insert` dengan `proc_req_ids`): status → `menjadi_paket`. Bila paket dibatalkan/ditender ulang, ProcReq dilepas kembali ke `disetujui` (transisi `menjadi_paket → disetujui`).
