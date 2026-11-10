# SPEC: procurement-paket-edit

> **2026-10-22:** Modul diganti nama dari `procurement-request-edit`. SSOT data = tabel `paket*` (merge ProcReq). Lihat juga skrip `221`–`223`.


| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3–4) |
| Requirement | Alur pengadaan: PR → Paket Pengadaan (ProcReq) → Paket |

## Tujuan Modul

Form **Buat / Ubah Paket Pengadaan** sebagai tab penuh (rule 26), dibuka dari `procurement-request` lewat `useProcReqEdit`. Tidak tampil di menu (`onmenu=0`, `onview=panel`). UI wizard 6 langkah: **Konsolidasi Item PR → Informasi Paket → Jadwal & Persyaratan Dokumen → Tim Pengadaan → Vendor → Dokumen & Simpan**. Pola pembentukan (`pr_langsung` / `konsolidasi`) mengikuti mode sumber yang dipilih.

## Flow

1. Tombol **Buat Paket** membuka form; payload `{ mode }` (ubah: `proc_req_id`). Dari PR Masuk: `request_seed` (objek PR lengkap) + `request_ids` — Select langsung menampilkan dan memilih PR tersebut, pool item terisi, sisa dicentang.
2. **Langkah 1 — Konsolidasi:** pilih mode **satu PR** atau **konsolidasi beberapa PR**, pilih PR(-PR), lalu **centang** item (tanpa isi jumlah). Jumlah diatur di langkah Informasi (default = sisa agar PR tertutup; boleh lebih).
3. **Langkah 2 — Informasi Paket:** identitas paket (nama* dari PR pertama, prioritas*, metode* kartu, **struktur pengadaan** satu/multi ruang lingkup bila relevan, sumber dana*, …).
   - **Struktur pengadaan** hanya ditampilkan bila item terpilih punya **≥ 2 jenis pengadaan berbeda** (mis. Barang + Jasa). Jika semua item satu jenis (mis. hanya Barang), UI struktur disembunyikan dan paket otomatis **satu ruang lingkup**.
   - **Satu ruang lingkup:** jenis pengadaan* + jenis kontrak di header (seperti sebelumnya); `kategori` diselaraskan dari jenis; tabel **Item Kebutuhan** menampilkan item dari konsolidasi + **Tambah item** dari pengadaan (tanpa sumber PR; qty langsung).
   - **Multi ruang lingkup:** jenis pengadaan & jenis kontrak diheader disembunyikan; diganti kartu `paket_lingkup` (nama*, jenis pengadaan*, jenis kontrak, skema PO|SPK*, **tabel item kebutuhan** dari langkah konsolidasi — centang seperti tabel pool PR; eksklusif antar lingkup). Item yang sudah di lingkup lain: checkbox nonaktif + keterangan pemilik + tautan **Lihat** / **Pindahkan ke sini**. Header `jenis_pengadaan_id` / `jenis_kontrak` disinkron dari lingkup pertama agar list/detail lama tetap terisi. Jadwal/persyaratan/vendor tetap paket-level (fase berikutnya).
4. **Langkah 3 — Jadwal & Persyaratan Dokumen:** **jadwal tahapan**, **persyaratan**, **dokumen pengadaan** (dialog besar + pratinjau; hak akses: Internal Pengadaan / Unit Pengusul / Vendor / Dipublish).
   - **Pakai kualifikasi** + pilihan **Pra** / **Pasca**. Centang menyala bila pemetaan metode (`md_metode_tahap`, default = ya) memuat tahap kualifikasi. Pra meletakkan baris setelah Pengumuman; Pasca setelah Evaluasi. Metode tanpa pemetaan kualifikasi membuat centang nonaktif. Skrip `486` memasang kualifikasi pra pada pemetaan Tender dan Tender Terbatas. Skrip `487` menyisipkan baris yang sama ke jadwal paket kedua metode itu yang sudah tersimpan.
5. **Langkah 4 — Tim Pengadaan:** tabel anggota dengan jabatan **Ketua** (hanya satu) atau **Anggota**; tambah lewat dialog dari **user** atau **pembuat paket**.
6. **Langkah 5 — Vendor:** pilih penyedia lewat **dialog** (detail info di panel kanan). Aturan menurut `metode_kode`:
   - `tender` — filter calon (Semua / KBLI / syarat lain), multi;
   - `tender-terbatas` / `pengadaan-langsung` — multi;
   - `penunjukan-langsung` — tepat satu penyedia.
7. **Langkah 6 — Dokumen & Simpan:** pratinjau **dokumen paket pengadaan** (identitas, PR sumber, item, jadwal, persyaratan, dokumen, penyedia, tim + area tanda tangan). Tombol **Cetak** (`window.print`); unduh PDF menyusul.
6. **Simpan Draft** (tetap di form) / **Simpan & Lanjutkan** (tutup tab → buka detail via `fw:proc-req-saved`). Validasi `form-rules.ts`; server memvalidasi ulang.

### Hak ubah menurut status
| Status | Siapa | Action |
|--------|--------|--------|
| `draft`, `dikembalikan`, `disetujui` | Tim pengadaan / developer | `proc_req_update` |
| `published`, `berjalan`, `evaluasi`, `selesai`, `tender_ulang` | Superadmin saja | `proc_req_update_published` (+ otorisasi di service) |
| `pending`, `ditolak`, `dibatalkan` | Tidak dapat diubah | — |

## Daftar option/action

`data_list`, `proc_req_get`, `proc_req_insert`, `proc_req_update`, **`proc_req_update_published`**, `proc_req_available_items`, picklist: `proc_req_request_picklist`, `proc_req_request_items`, `proc_req_plan_item_picklist`, `proc_req_metode_picklist`, `proc_req_jenis_pengadaan_picklist`, `proc_req_jenis_kontrak_picklist`, `proc_req_kbli_picklist`, `proc_req_vendor_picklist`, `proc_req_user_picklist`, `proc_req_organisasi_picklist`, `proc_req_tahap_default`, `proc_req_persyaratan_default`, `proc_req_file_upload`, `proc_req_dokumen_*`, `data_item_*`. Grup form: `developer`, `tim-pengadaan`; action published: `developer`, `admin-sistem`.

`data_item_picklist` menyaring item menurut jenis pengadaan paket dan mengembalikan nomor serta jalur kelompok. `data_item_insert` menerima `parent_item_id` kelompok sejenis; tanpa kelompok, item baru tetap di level atas dengan jenis paket.

## Skema terkait

- Kolom opsional `proc_req.proc_req_prioritas` (`Rendah` | `Sedang` | `Tinggi`) — skrip `215_alter_proc_req_prioritas_available_items.sql`.
- `paket.paket_struktur_lingkup` (`satu` | `multi`) — skrip `280`.
- Tabel `paket_lingkup` + `paket_item.paket_lingkup_id` — skrip `281`.

## Event

`fw:proc-req-saved` setelah simpan.

## Dependensi Helper `_shared`

`eprocProcReqService.ts` (`procReqAvailableItems`, insert/update), `eprocProcReqHelpers.ts`, `eprocMdHelpers.ts` (`unwrapList`), `eprocKategoriOptions.ts`.

## Bukan Tanggung Jawab Modul Ini

Daftar, detail, pengajuan, hapus, pembatalan — modul `procurement-request`. Navigasi ke PR Masuk (`request-inbox`) hanya membuka tab, bukan proxy API.
