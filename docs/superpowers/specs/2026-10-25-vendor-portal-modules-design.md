# Design: Portal Vendor — peta modul

| Field | Nilai |
|-------|-------|
| Tanggal | 2026-10-25 |
| Status | Draf — menunggu tinjauan |
| Pola UI | Rule 28: daftar `{id}`, detail kompleks `{id}-view`, form kompleks `{id}-edit`, isian pendek = dialog |
| Acuan visual | `request` / `request-view` / `request-edit` dan cluster `contract*` |
| Section menu | `015;Vendor` (sudah dipakai `paket-pekerjaan`) |
| Bukan | Section `013;Vendor Management` (staf) |

## 1. Keputusan

| Topik | Keputusan |
|-------|-----------|
| Dua dunia | **Vendor Management** (staf, section 013) tetap. **Portal Vendor** (grup `vendor`, section 015) adalah cermin own-data, bukan salinan layar staf |
| `paket-pekerjaan` | Tinggal **pengumuman + apply**. Tab Paket Saya keluar |
| `paket-saya` | Modul daftar baru untuk paket yang diikuti atau diundang |
| `procurement-process-vendor` | Tetap kertas kerja satu paket (`onmenu=0`). Host panel tahap pindah ke sini; mesin tahap tidak ditulis ulang |
| `vendor-profile` | Data perusahaan sendiri: identitas, PIC, alamat, pembayaran, pengalaman, plus ajukan verifikasi |
| `vendor-kualifikasi` | Dokumen kualifikasi sendiri: NIB & KBLI, izin, akta, manajerial. Cermin bagian dokumen `vendor` / `vendor-edit` |
| `penyedia-data` | Diganti `vendor-profile` + `vendor-kualifikasi`. Menu dicabut setelah keduanya hidup |
| `vendor-edit` | Tetap form **staf**. Grup `vendor` berhenti memakainya setelah portal baru hidup |
| `vendor-contract` | Hanya digambar di dokumen ini. Implementasi = plan terpisah |
| `dashboard-vendor` | Tetap dashboard **pengadaan** (statistik penyedia terdaftar). Tidak pindah ke section Vendor dan bukan beranda akun penyedia |
| `vendor-dashboard` | Beranda akun grup `vendor` (own-data). `onmenu=1` di `015;Vendor`, `onview=tab-no-close`, `first_load_module` grup `vendor` |
| Data | Tidak ada tabel baru untuk profil/kualifikasi. Service tetap `_shared/eprocVendorService.ts` |
| RBAC portal baru | `developer` (penuh) + `vendor`. Own-data: `vendor_id` dari `vendor_user`, abaikan `vendor_id` klien |

## 2. Dua section

```text
013 Vendor Management          015 Vendor
(staf, tidak diubah)           (portal penyedia)
─────────────────────          ─────────────────────────────
vendor                         vendor-dashboard
vendor-edit                    vendor-profile
vendor-usulan                  vendor-profile-edit          (off menu)
vendor-usulan-edit             vendor-kualifikasi
vendor-approval                vendor-kualifikasi-view      (off menu)
vendor-user                    vendor-kualifikasi-edit      (off menu)
                               paket-pekerjaan
                               paket-pekerjaan-view         (off menu)
                               paket-pekerjaan-edit         (off menu)
                               paket-saya
                               paket-saya-view              (off menu)
                               procurement-process-vendor   (off menu)
                               vendor-contract              (nanti)
```

Staf mengisi penyedia lewat `vendor` + `vendor-edit`. Penyedia mengisi data yang sama lewat portal, dengan kebijakan edit yang sudah ada (`classifyActiveEdit`: data kritis mengembalikan status ke Draft).

## 3. Peta modul

### 3.1 Yang sudah ada — disesuaikan

| `module_id` | Peran setelah rencana ini | Menu |
|-------------|---------------------------|------|
| `vendor-dashboard` | Beranda penyedia, own-data. Tautan cepat ke profil, kualifikasi, paket pekerjaan, dan paket saya | `015;Vendor`, `onmenu=1`, `onview=tab-no-close` |
| `paket-pekerjaan` | Daftar pengumuman tender terbuka (filter, cari, highlight) | `015;Vendor`, `onmenu=1` |
| `procurement-process-vendor` | Timeline + panel tahap satu paket. Pintasan Bidding dan Masa Sanggah tidak lagi membuka `paket-pekerjaan` | `onmenu=0` |
| `vendor-bidding-edit` | Form kirim/revisi penawaran. Tetap dibuka dari kertas kerja | `onmenu=0` |

### 3.2 Baru — gelombang ini

| `module_id` | Layar | Membuka dari |
|-------------|-------|----------------|
| `paket-pekerjaan-view` | Detail pengumuman: judul, periode, kontak, persyaratan, dokumen publik. Tanpa HPS | Klik judul / mata di daftar |
| `paket-pekerjaan-edit` | Wizard Apply: pengumuman → persyaratan → pakta → konfirmasi. Simpan draft tidak berlaku; yang ada adalah kirim apply | Tombol Apply di view, bila `resolveApplyState` mengizinkan |
| `paket-saya` | Daftar paket `tender_undangan` milik penyedia: sumber, tahap berjalan, status | Menu |
| `paket-saya-view` | Detail partisipasi: sumber, status, persyaratan terkirim, pakta, ringkasan progres. Tombol **Ikuti Tahapan** membuka kertas kerja. Tanpa panel tahap inline | Klik judul / mata |
| `vendor-profile` | Satu penyedia = satu layar baca (bukan tabel banyak baris). Hero status, kelengkapan data non-dokumen, ajukan / ajukan kembali | Menu |
| `vendor-profile-edit` | Form tab: Identitas, PIC, Alamat, Pembayaran, Pengalaman. Footer Batal · Simpan Draft · Simpan & Lanjutkan | Ubah / Lengkapi di profil |
| `vendor-kualifikasi` | Daftar bagian + berkas kualifikasi sendiri (NIB & KBLI, Izin, Akta, Manajerial). Perorangan menyembunyikan NIB, Akta, Manajerial | Menu |
| `vendor-kualifikasi-view` | Satu berkas: metadata + preview PDF/gambar; tipe lain unduh | Klik berkas |
| `vendor-kualifikasi-edit` | Lengkapi satu kategori (beberapa kartu / beberapa baris). Baris tunggal di dalam tab tetap dialog `AppFormDialog` | Lengkapi / ubah kategori |

Pengecualian rule 28 yang dicatat di SPEC: `vendor-profile` tidak punya daftar dan tidak punya `vendor-profile-view`, karena hanya ada satu record milik login.

### 3.3 Nanti — `vendor-contract` (plan terpisah, tidak dibangun sekarang)

Menggantikan pintu penyedia `kontrak_saya_*` yang sekarang hidup di `contract-closure`. Tabel tetap milik cluster `contract*`. Tidak ada skema cabang.

| `module_id` | Peran |
|-------------|--------|
| `vendor-contract` | Daftar kontrak milik penyedia |
| `vendor-contract-view` | Detail + preview dokumen kontrak |
| Modul tahap (menyusul, satu plan per tahap) | Hanya aksi yang memang dilakukan penyedia, cermin sibling staf: laporan progres, termin/tagihan, BAST, klaim garansi. Bukan salinan `contract-progress` / `contract-payment` / `contract-bast` / `contract-warranty` |

## 4. Alur

### Pengumuman → paket saya → kertas kerja

1. Penyedia membuka `paket-pekerjaan`, lalu `paket-pekerjaan-view`.
2. Apply lewat `paket-pekerjaan-edit` menulis `paket_apply`, `paket_apply_dokumen`, dan `tender_undangan` (`sumber=apply`) — aturan yang sama dengan sekarang (`resolveApplyState`, KBLI, blacklist, pakta).
3. Undangan terbatas tetap ditulis modul `tender` (staf). Penyedia hanya melihatnya di `paket-saya`.
4. `paket-saya-view` → **Ikuti Tahapan** → `procurement-process-vendor`.
5. Aksi tahap (presensi, tanya, penawaran, sanggah) jalan di panel kertas kerja atau modul kerja yang sudah ada (`stage-aanwijzing-process`, `stage-beauty-contest-process`, `vendor-bidding-edit`). Komponen tahap yang sekarang di `paket-pekerjaan/components/stages` dipindah host-nya ke kertas kerja; service tahap tetap dipakai, tidak diduplikasi.

### Profil dan kualifikasi

1. `vendor-dashboard` menghitung kelengkapan dari SSOT `eprocVendorFormRules.evaluateForm` yang sama.
2. Data non-dokumen dilengkapi di `vendor-profile-edit`.
3. Dokumen dilengkapi di `vendor-kualifikasi` / `-edit` / `-view`.
4. **Ajukan verifikasi** hanya di `vendor-profile` (status badan usaha). Perubahan data kritis di kedua modul tetap mengembalikan penyedia Aktif ke Draft lewat service bersama, lalu penyedia mengajukan kembali dari profil.
5. Setelah keduanya terdaftar, menu `penyedia-data` dicabut dari grup `vendor`. Grant `vendor` pada `vendor-edit` dicabut. Staf tidak terpengaruh.

## 5. Data dan service

Tidak ada DDL tabel baru pada gelombang profil, kualifikasi, dan pecahan paket.

| Modul portal | Menulis | Membaca |
|--------------|---------|---------|
| `paket-pekerjaan*` | `paket_apply`, `paket_apply_dokumen`, `tender_undangan` (baris apply) | `paket`, `paket_detail`, `paket_tahap`, `paket_pengumuman`, `paket_persyaratan`, `paket_dokumen`, `md_metode`, `vendor_detail`, `vendor_dokumen`, `vendor_blacklist` |
| `paket-saya*` | tidak (baca) | `tender_undangan`, `paket*`, `penetapan`, `paket_apply*` |
| `procurement-process-vendor` | tabel tahap yang sudah ditulis service tahap sekarang (aanwijzing, beauty contest, bidding, sanggah) — lewat service yang sama, bukan query baru yang menyalin aturan | `paket_tahap`, `md_tahap`, `md_metode_tahap`, `tender_undangan` |
| `vendor-profile*` | `vendor`, `vendor_detail`, `vendor_alamat`, `vendor_user` (+ akun PIC bila kebijakan sekarang mengizinkan), `vendor_bank`, `vendor_pengalaman`, `vendor_riwayat` | `vendor*` milik sendiri |
| `vendor-kualifikasi*` | `vendor_dokumen`, `vendor_detail.vendor_kbli`, `vendor_pengurus`, `vendor_riwayat` | `vendor_dokumen`, `md_kbli` |

Handler tiap `module_id` tipis + `authorize`. Logika di `_shared` (`eprocVendorService`, `eprocTenderEligibility`, service tahap yang sudah ada). Vue hanya `module(module_id_sendiri)`. Pindah tab lewat composable `openModule`, bukan `module('modul-lain')`.

Own-data dan kunci paket berjalan/`evaluasi` tetap di server.

## 6. Menu `015;Vendor`

Urutan:

| Urutan | Modul | Nama menu |
|--------|--------|-----------|
| 1 | `vendor-dashboard` | Dashboard |
| 2 | `vendor-profile` | Profil |
| 3 | `vendor-kualifikasi` | Kualifikasi |
| 4 | `paket-pekerjaan` | Paket Pekerjaan |
| 5 | `paket-saya` | Paket Saya |

`vendor-contract` menyusul di urutan 6 pada plan kontrak, tidak didaftarkan sekarang.

Ikon memakai subset Tabler yang sudah ada di `fwIcons.js` (dipilih saat implementasi, bukan ikon baru).

`vendor-dashboard` menjadi `first_load_module` grup `vendor`. `dashboard-vendor` tidak dipindah.

## 7. Gelombang

| Gelombang | Isi | Selesai bila |
|-----------|-----|----------------|
| **0** | Modul `vendor-dashboard` di section Vendor, `first_load` grup `vendor`. `dashboard-vendor` tetap dashboard pengadaan | Menu Vendor menampilkan Dashboard penyedia di atas Paket Pekerjaan |
| **1** | `paket-saya` + `paket-saya-view`. `paket-pekerjaan` tinggal daftar. `paket-pekerjaan-view` + `paket-pekerjaan-edit` (apply). Panel tahap pindah host ke `procurement-process-vendor`. Pintasan `penawaran_harga` / `masa_sanggah` tidak lagi `module_id: paket-pekerjaan` | Daftar pengumuman tidak memuat tab Paket Saya; Ikuti Tahapan membuka kertas kerja yang bisa menjalankan aksi tahap |
| **2** | `vendor-profile` + `vendor-profile-edit`. Ajukan verifikasi pindah ke sini | Penyedia melengkapi identitas tanpa membuka `vendor-edit` |
| **3** | `vendor-kualifikasi` + `-view` + `-edit`. Cabut menu `penyedia-data` dan grant `vendor` pada `vendor-edit` | Dokumen punya preview; satu pintu profil+kualifikasi |
| **4** | Plan terpisah `vendor-contract` | Tidak bagian dokumen ini |

Tiap gelombang: SPEC + CHANGELOG, skrip SQL di `docs/database/script/` mulai **297**, grant `developer` + `vendor`, eksekusi SQL hanya setelah konfirmasi.

## 8. Bukan cakupan

- Mengubah layar staf `vendor`, `vendor-edit`, `vendor-usulan`, `vendor-approval`, `vendor-user`.
- Menulis ulang mesin tahap (aanwijzing, beauty contest, bidding, sanggah) atau lifecycle `procurement-process`.
- Modul tahap kontrak penyedia.
- Tabel baru, verifikasi model baru, atau antrian perubahan berversi.
- Memindahkan atau memecah `dashboard-vendor` (dashboard pengadaan).
- Memecah `vendor-dashboard` menjadi view/edit.

## 9. Risiko yang dijaga

- Panel tahap tidak boleh hilang di tengah jalan: gelombang 1 selesai hanya jika aksi yang sekarang ada di detail Paket Saya tetap bisa dijalankan dari `procurement-process-vendor`.
- Dua editor (`vendor-edit` staf dan `vendor-profile-edit` / `vendor-kualifikasi-edit`) memakai service yang sama supaya kebijakan data kritis tidak bercabang.
- HPS dan data penyedia lain tidak pernah dikirim ke portal.
