# SPEC: procurement-request-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3–4) |
| Requirement | Alur pengadaan: RUP/PR → Procurement Request → Paket |

## Tujuan Modul

Form tambah/ubah Procurement Request sebagai **tab penuh** (rule 26), dibuka dari modul `procurement-request` lewat `useProcReqEdit` (`openProcReqCreate({ pola })`, `openProcReqEdit(row)`). Tidak tampil di menu (`onmenu=0`, `onview=panel`). Konsep isian mengikuti `KegiatanAdd` eproc-pid (kegiatan, dokumen, jadwal tahapan, persyaratan, undang vendor, rincian HPS), ditambah pola A/B/C dan alokasi dari RUP/PR.

## Flow

1. Tombol "Buat Procurement Request" memilih pola; payload `{ mode, pola }` (ubah: `proc_req_id`).
2. Tab: **Informasi** (judul, unit, tahun) → **Sumber & Item** (A: pilih paket RUP; B/C: dialog "Tambah dari Purchase Request" dengan kolom total/sisa/alokasi real-time; harga satuan dan spesifikasi dapat diubah, qty = jumlah alokasi) → **Klasifikasi** (metode, jenis, kategori, jenis kontrak, lokasi, KBLI, klasifikasi usaha, TKDN) → **Anggaran** (pagu, sumber/kode; HPS otomatis) → **Jadwal Tahapan** (dimuat dari metode, atur urutan/tanggal) → **Persyaratan & Dokumen** → **Tim & Penyedia**.
3. **Simpan Draft** (tetap di form) memerlukan judul + ≥ 1 item dengan alokasi valid. **Simpan & Lanjutkan** + metode dan HPS > 0 → tutup tab → buka detail (`fw:proc-req-saved`).
4. Seluruh isi disimpan sekaligus dalam satu transaksi (anak diganti utuh). Aturan kelengkapan/validasi di `form-rules.ts` (dites); server memvalidasi ulang.

## Daftar option/action

`data_list`, `proc_req_get`, `proc_req_insert`, `proc_req_update`, picklist: `proc_req_request_picklist`, `proc_req_request_items`, `proc_req_plan_item_picklist`, `proc_req_metode_picklist`, `proc_req_jenis_pengadaan_picklist`, `proc_req_jenis_kontrak_picklist`, `proc_req_kbli_picklist`, `proc_req_vendor_picklist`, `proc_req_user_picklist`, `proc_req_organisasi_picklist`, `proc_req_tahap_default`, `proc_req_persyaratan_default`. Grup: `developer`, `tim-pengadaan`.

## Event

`fw:proc-req-saved` setelah simpan.

## Dependensi Helper `_shared`

`eprocProcReqService.ts`, `eprocProcReqHelpers.ts`, `eprocMdHelpers.ts` (`unwrapList`).

## Bukan Tanggung Jawab Modul Ini

Daftar, detail, pengajuan, hapus, pembatalan — modul `procurement-request`. Unggah berkas nyata (dokumen berupa tautan/path).

## Tambah master item dari form
Action `data_item_insert` (log=1) menambah baris `md_item` tenant sesi dan mengembalikan baris dalam bentuk picklist. Validasi: kode/nama/satuan wajib, harga ≥ 0; kode bentrok → pesan ramah. Modul lain tidak dipanggil (isolasi modul).

## Input item lewat dialog
Tabel item hanya tampilan: ikon Ubah membuka dialog item (`ItemPrDialog`, AppFormDialog) untuk nama, spesifikasi, satuan, harga, dan jumlah per sumber (maks. sisa). Validasi `validateItemPr`. Item tetap berasal dari PR/RUP (tidak ditambah manual). Hanya UI; payload simpan tidak berubah.
