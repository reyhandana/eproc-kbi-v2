# SPEC: request-edit

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/plans/08-request.md` |
| Requirement | FSD-3.1–3.2, PRD §5.3; Tech Spec §6.1 |

## Tujuan Modul

Form buat dan ubah **request pengadaan** (satu tab penuh, tampilan standar rule 25). Modul ini tidak tampil di menu (`onmenu=0`); dibuka sebagai **panel/tab** (`onview=panel`) dari `request` atau `request-view` lewat `openModule(..., asModal=false, payload, isMultiple=true)`.

Aturan bisnis (status draft/dikembalikan, justifikasi penunjukan, ikatan pagu, submit + approval) sama dengan `request` — logika Knex ada di `_shared/eprocRequestService.ts`.

## Flow

1. Daftar `request` memanggil `openRequestCreate` / `openRequestEdit` (`useRequestEdit`). Detail RUP (`plan`) juga memanggil `openRequestCreate({ plan_item_id })`: form baru langsung memilih paket RUP itu dan mengisi otomatis field yang cocok (paket berstatus `draft` atau `disetujui` agar ada di picklist).
2. Satu halaman berisi kartu bagian: Informasi Request (nomor, tanggal pengajuan, **Unit Pemohon** = picklist hierarki → `pengusul_organisasi_id`/`pengusul_organisasi_nama`; konteks login `user_jabatan_id` + `user_id` + `jabatan_*` + `organisasi_*` diisi otomatis dari penempatan aktif), Anggaran (**sumber anggaran** teks bebas selaras plan, mis. RKAP 2026 + pagu), **Daftar Kebutuhan** (tabel tampilan; tambah/ubah lewat dialog — pilih master item atau isi manual; spesifikasi, qty, satuan, estimasi harga), **Preferensi Pengadaan** (opsional: usulan metode; calon vendor terdaftar dari master atau vendor baru + estimasi/quotation/alasan — tidak mengikat tim pengadaan), Lampiran Pendukung. Panel kanan: Ringkasan Request + Kelengkapan Informasi (maks. 90%, aturan di `form-rules.ts`). Data kebutuhan disimpan sebagai satu `request_lingkup` implisit + `request_lingkup_item`; calon vendor di `request_vendor`.
3. Lampiran aktif setelah `request_id` ada (draft tersimpan).
4. Footer: **Simpan Draft** (`request_insert` / `request_update`, tetap di form) dan **Simpan & Lanjutkan** (validasi judul + kategori + tanggal dibutuhkan + justifikasi + lingkup lengkap + HPS > 0 → simpan → tutup tab → buka `request-view`). Pengajuan (`request_submit`) dilakukan dari detail lewat Proses Lanjutan.
   Nomor request boleh kosong → otomatis `PR-{tahun}-{urut}` di server.
5. Setelah simpan, event window `fw:request-saved` agar daftar/profil memuat ulang.
6. Picklist RUP menyelaraskan dulu paket `menunggu_approval` dengan instance approval terminal, lalu menampilkan paket berstatus **`draft` atau `disetujui`** (approval RUP tidak wajib). Action RBAC: `request_plan_item_picklist` (skrip `133`; bukan `request_rencana_item_picklist`).

### Status / state

`draft` / `dikembalikan` dapat diedit. Setelah `pending` ke atas, form terkunci.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `unit-pemohon` | CRUD draft, dokumen, submit, picklist |
| `approver` / `tim-pengadaan` | Baca get + picklist (tanpa mutasi) |

## Requirement yang Dicakup

- FSD-3.1 — Form mandiri (`standalone_form`)
- FSD-3.2 — Pengisian request, penunjukan, submit
- PRD §5.3 — Procurement requisition

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `request` | Header + identitas + login (`user_id`, `user_jabatan_id`, `jabatan_*`, `organisasi_*`) + Unit Pemohon (`pengusul_organisasi_*`) + `metode_id` usulan + `request_punya_calon_vendor` + status + HPS |
| `request_detail` | Justifikasi / alasan permintaan + penunjukan / pelaksanaan / kontrak |
| `request_lingkup` | Nama + uraian ruang lingkup |
| `request_lingkup_item` | Rincian kebutuhan (HPS) |
| `request_vendor` | Calon vendor usulan (terdaftar / baru + estimasi + quotation + alasan) |
| `request_dokumen` | Lampiran |
| `plan_item` | Reserve/release saldo saat submit (milik `plan`) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `md_metode` | `master-metode` | Picklist usulan metode (`request_metode_picklist`) |
| `vendor` | `vendor` | Picklist calon vendor terdaftar (`request_vendor_picklist`) |
| — | `_shared/eprocKategoriOptions` | Kategori Kebutuhan = opsi tetap sama paket (`request_kategori`) |
| `user_jabatan` / `jabatan` / `organisasi` | `master-organisasi` | Picklist Unit Pemohon (`user_jabatan_list`) + stempel snapshot |
| `plan` / `plan_item` | `plan` | Ikatan pagu |
| `tenant_config` | `config-engine` | Flags |
| `approval_*` | approval shared | `startApproval` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request` | dibuka dari daftar | composable `useRequestEdit` — **bukan** `module('request')` dari Vue |
| `request-view` | dibuka dari profil | composable yang sama |
| Tabel domain | baca/tulis | Knex di handler sendiri / `_shared/eprocRequestService` |

Tidak boleh: impor handler `request.ts`, `module('request', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. Tetangga baca tabel `request` dari handler mereka. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka form + meta flag | semua grup di atas | 0 |
| `request_get` | `request` | `get` | Muat form | semua | 0 |
| `request_insert` | `request` | `insert` | Buat draft | `developer`, `unit-pemohon` | 1 |
| `request_update` | `request` | `update` | Ubah draft | `developer`, `unit-pemohon` | 1 |
| `request_submit` | `request` | `submit` | Ajukan | `developer`, `unit-pemohon` | 1 |
| `request_dokumen_list` | `request_dokumen` | `list` | Daftar lampiran | semua | 0 |
| `request_dokumen_insert` | `request_dokumen` | `insert` | Tambah lampiran | `developer`, `unit-pemohon` | 1 |
| `request_dokumen_delete` | `request_dokumen` | `delete` | Hapus lampiran | `developer`, `unit-pemohon` | 1 |
| `request_metode_picklist` | `request` | `metode_picklist` | Picklist metode | semua | 0 |
| `request_plan_item_picklist` | `request` | `plan_item_picklist` | Picklist paket RUP `draft`/`disetujui` (+ field autofill) | semua | 0 |
| `request_jenis_pengadaan_picklist` | `request` | `jenis_pengadaan_picklist` | Picklist jenis pengadaan | semua | 0 |
| `request_organisasi_picklist` | `request` | `organisasi_picklist` | Picklist organisasi (legacy / filter) | semua | 0 |
| `user_jabatan_list` | `user_jabatan` | `list` | Unit Pemohon — penempatan jabatan aktif (+ snapshot fields) | semua | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Mutasi (log=1) | `fw_log_activity` | Audit |
| Simpan / ajukan | `fw:request-saved` (window) | Daftar + profil |
| Submit | approval engine / `fw-notifikasi` | Approver |

## Dependensi Helper `_shared`

- `eprocRequestWorkContext` — resolve `user_jabatan_id` + picklist Unit Pemohon
- `eprocStruktur` — fallback struktur user
- `eprocRequestService.ts` — query/mutasi domain + stempel snapshot pengusul
- `eprocRequestHelpers.ts` — validasi pagu, penunjukan, pesan
- `eprocFlags` / `eprocTenant` / `eprocApproval` / `eprocAudit`

## Bukan Tanggung Jawab Modul Ini

- Daftar request — `request`
- Profil baca — `request-view`
- Membentuk paket — `paket`
- Menyusun tim pengadaan / undang penyedia

## Tambah master item dari form
Action `data_item_insert` (log=1) menambah baris `md_item` tenant sesi dan mengembalikan baris dalam bentuk picklist. Validasi: kode/nama/satuan wajib, harga ≥ 0; kode bentrok → pesan ramah. Modul lain tidak dipanggil (isolasi modul).

Pilihan master (`data_item_picklist`) menampilkan nomor dan jalur kelompok. Daftar disaring `jenis_pengadaan_id` bila teks kategori kebutuhan sama dengan nama jenis pengadaan. Dialog tambah item memuat kelompok (`item_tipe=kelompok`) sejenis; item baru mewarisi jenis kelompok, atau jenis kategori bila diletakkan di level atas.

## Input item lewat dialog
Tabel rincian kebutuhan di dialog ruang lingkup hanya tampilan: "Tambah baris" dan ikon Ubah membuka dialog rincian (`ItemRincianDialog`, AppFormDialog); baris masuk ke tabel setelah Simpan. Validasi `validateItemRincian` (nama wajib; jumlah dan harga angka ≥ 0 bila diisi, jumlah kosong boleh pada draf). Ruang lingkup baru tidak lagi diawali satu baris kosong. Mode Lumpsum tidak berubah. Hanya UI; payload simpan tidak berubah.
