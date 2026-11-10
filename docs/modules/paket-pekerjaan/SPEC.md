# SPEC: paket-pekerjaan

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Requirement | FSD-5.1 (halaman vendor, apply terbuka filter KBLI); acuan eproc-pid `PenyediaPaket` + `BiddingAdd` |

## Tujuan Modul
Antarmuka **penyedia** untuk melihat paket yang boleh diikuti: **tender terbuka yang sedang diumumkan** (filter KBLI) **dan pengadaan lain yang mengundang** penyedia itu (`tender_undangan` sumber `undangan`). Undangan ditandai badge khusus. Sejak 2026-10-25: Apply dibuka di `paket-pekerjaan-edit`, detail di `paket-pekerjaan-view`, daftar yang diikuti di `paket-saya`, dan panel tahap di `procurement-process-vendor`. Handler modul ini masih melayani aksi lama (`pengumuman`, `apply`, `saya`, `tahap`) lewat layanan bersama `apps/mod/_shared/eprocPaketPekerjaan`. Modul ini tidak dipakai panitia.

## Flow
### Tab Pengumuman
1. Daftar paket status `published|berjalan` yang **salah satu** benar: (a) metode terbuka (`isMetodeTerbuka`) + KBLI cocok (`kbliIntersects` vs `vendor_detail.vendor_kbli`; `paket_detail.paket_kbli`); atau (b) penyedia diundang (`tender_undangan` sumber `undangan`) — KBLI tidak wajib. Bila paket punya tahap Pengumuman, status pengumuman harus **diterbitkan**. HPS dan dokumen rahasia tidak pernah dikirim.
2. Filter jenis (semua / tender / undangan), status (sedang dibuka / berakhir / semua), pencarian (highlight), urut batas akhir/mulai/judul (whitelist), paginasi server. Baris undangan memakai badge **Undangan**.
3. Detail pengumuman: judul, nomor, uraian, periode + sisa waktu, kontak, persyaratan terpilih, dokumen publik + lampiran. Penyedia yang diundang tetap melihat paket meski pengumuman belum diterbitkan. Tender tanpa undangan hanya tampil bila publikasi sudah terbit dan KBLI cocok.

### Apply (wizard)
Aturan boleh-daftar (`resolveApplyState`, dites): belum terdaftar, paket diumumkan, vendor `active`, tidak ada `vendor_blacklist` aktif. KBLI hanya untuk metode `tender`. Bila paket punya tahap Pengumuman, daftar hanya saat tahap `ongoing`, periode pendaftaran sedang berjalan, pengumuman sudah terbit bila publikasi dipakai, dan — bila bukan tender — undangan email sudah terkirim ke penyedia itu. Penyedia yang diundang tetap mendaftar ulang.
Langkah: Pengumuman → Persyaratan (tiap persyaratan terpilih: unggah berkas / pilih dokumen profil / pernyataan; yang wajib harus terpenuhi) → **Pakta Integritas** (PDF generate sistem `apply.pakta_pdf`, unduh, tandatangan basah, unggah `apply.pakta_basah_upload`) → Konfirmasi. Dokumen profil berstatus menunggu tinjauan atau sudah disetujui boleh dilampirkan. Dokumen yang ditolak atau diminta revisi tidak bisa dipakai sampai diperbaiki.
`apply.dokumen_upload` menyimpan berkas ke `vendor/{vendor_id}/` (`vendorFileStorage`). `apply.submit` memvalidasi ulang semuanya di server (berkas harus milik folder penyedia sendiri) lalu, dalam satu transaksi, menulis `tender_undangan` (sumber `apply`), `paket_apply`, `paket_apply_dokumen`, dan audit; notifikasi non-kritis ke PIC paket. Apply ganda ditolak (UNIQUE `(paket_id, vendor_id)`).

### Tab Paket Saya
Paket dari `tender_undangan` milik penyedia (undangan atau apply): sumber, tahap berjalan, status (`mengikuti|menang|tidak_lolos|selesai|dibatalkan` dari status paket + `penetapan`), ringkasan; detail: persyaratan terkirim, persetujuan pakta, progres tahapan. Tanpa HPS.

### Ikuti Tahapan (Paket Saya)
Tombol **Ikuti Tahapan** di `paket-saya` (dan **Kertas Kerja** di `paket-saya-view`) membuka tab `procurement-process-vendor`. Panel tahap tidak lagi ditampilkan di detail Paket Saya.

### Panel tahap inline (Paket Saya › detail)
Detail Paket Saya menampilkan **stepper tahapan** dan panel tahap terpilih. Backend memakai **Vendor Stage Registry** (struktur dok 05): `stages/{types,registry,bootstrap}.ts` + `stages/<kode>/{index,schema,service,helpers}.ts`; UI `components/stages/` (`TahapVendorPanel` memilih komponen menurut `ui_component`).
- Aksi: `tahap.list` `{paket_id}`, `tahap.get` `{paket_tahap_id}`, `tahap.act` `{paket_tahap_id, op, …}` (multipart didukung). RBAC dua lapis: gerbang dispatcher `tahap_get` / `tahap_act` (dicek sebelum handler, skrip 169) lalu granular `tahap_{kode}_get` / `tahap_{kode}_act` (+ `tahap_list`) di `tahap-service.ts`; op di luar `ops` ditolak.
- Own-data: penyedia harus ada di `tender_undangan` paket; tahap tampil bila `md_metode_tahap.metode_tahap_tampil_vendor` bukan false atau tahap interaktif. Tanpa HPS, tanpa data/pertanyaan/harga penyedia lain; berkas yang dikirim wajib berada di folder penyedia sendiri (`/storage/vendor/{vendor_id}/`).
- Tulis hanya saat tahap `ongoing`.

| Tahap | `get` | `ops` |
|---|---|---|
| `aanwijzing` | jadwal, BA/lampiran, kehadiran saya, forum (pertanyaan saya + butir final) | `presensi`, `bukti_upload`, `tanya` (terkunci saat aanwijzing `selesai`) |
| `beauty_contest` | sesi, jadwal & kehadiran saya, berkas (tanpa skor) | `presensi`, `bukti_upload` |
| `penawaran_harga` | ronde, penawaran saya (tersegel), status pemeriksaan + verifikasi dokumen | `dokumen_upload`, `submit` (kirim ulang selama jendela buka; validasi peserta/jendela/wajib/ceiling/perbaikan) |
| `masa_sanggah` | status masa, sanggah saya + dokumen + keputusan | `ajukan` (peserta, satu aktif), `dokumen_upload`, `dokumen_hapus` |
| lihat-saja | status + keterangan; penetapan: hasil (tanpa nilai); po_spk/kontrak/agreement/bast: kontrak milik pemenang | — |

Tabel ditulis modul ini (selain `paket_apply*`): `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `beauty_contest`, `bidding_submission(+_dokumen)`, `sanggah(+_dokumen)`, `penawaran_pemeriksaan` (reset ke menunggu saat kirim ulang) — tabel ini juga ditulis tahap terkait di modul `paket`/`bidding`. Aturan harga/jendela ronde memakai `_shared/eprocBiddingRules.ts` (dipakai juga `bidding`). RBAC: skrip `166_register_paket_pekerjaan_tahap.sql`.

## Aktor
| `group_id` | Peran |
|------------|-------|
| `vendor` | Own-data: `vendor_id` selalu dari `vendor_user`, `vendor_id` klien diabaikan |
| `developer` | Uji: boleh memberi `vendor_id` |
| `tim-pengadaan`, `executive` | Tidak diberi akses (melihat Apply lewat modul tender/paket) |

## Tabel DB
### Ditulis (milik modul ini)
| Tabel | Fungsi |
|-------|--------|
| `paket_apply` | Satu apply per `(paket_id, vendor_id)`: versi + waktu pakta, URL PDF draft + scan basah, status |
| `paket_apply_dokumen` | Jejak pemenuhan tiap persyaratan (jenis upload/profil/pernyataan, nama, url, nomor) |

### Ditulis (milik modul lain — dualitas)
| Tabel | Catatan |
|-------|---------|
| `tender_undangan` | Dimiliki `tender`; modul ini menambah baris `sumber='apply'` agar tahap Aanwijzing/Bidding mengenali peserta. `tender` juga menulisnya lewat `apply_paket` lama — jangan asumsikan hanya satu penulis. |
| `paket_pengumuman.pengumuman_dilihat` | `pengumuman_get` (dan modul `paket-pekerjaan-view` yang memakai service yang sama) menambah 1 tiap detail dibuka. `pengumuman_list` dan `apply_get` tidak menambah. |

### Dibaca
`paket`, `paket_detail` (+`paket_kbli`), `paket_tahap`, `paket_pengumuman` (ditulis tahap Pengumuman `paket`), `paket_persyaratan`, `paket_dokumen`, `penetapan`, `md_metode`, `md_tahap`, `vendor`, `vendor_detail`, `vendor_dokumen`, `vendor_blacklist`, `vendor_user`.

## Daftar option/action
`data_list`, `pengumuman_list`, `pengumuman_get`, `apply_get`, `apply_dokumen_upload`, `apply_submit` (log), `saya_list`, `saya_get`. Registrasi + RBAC (developer, vendor): skrip `165_create_paket_pekerjaan.sql`.

## Event / Notifikasi
Apply baru → `eprocNotify` ke PIC paket (non-kritis). Audit `paket_apply` (`apply`).

## Dependensi Helper `_shared`
`eprocTenderEligibility` (dipakai juga `tender`), `eprocVendorHelpers`, `fwModuleHelpers`, `eprocAudit`, `eprocNotify`, `eprocTenant`, `fwUserFacingErrors`, `vendorFileStorage`.

## Bukan Tanggung Jawab Modul Ini
Ronde e-Bidding/Lelang (modul `bidding`), balasan negosiasi, penerimaan penetapan/SPK, **mengirim** undangan terbatas (modul `tender`), pengelolaan pengumuman (tahap Pengumuman di `paket`), verifikasi persyaratan oleh panitia, pembatalan apply, email.
