# CHANGELOG: procurement-process

## 2026-11-10 — tombol kembali mengikuti modul asal

### Changed
- Tombol panah di header memakai nama modul yang membuka kertas kerja (`from_module_id`) dan kembali ke tab modul itu. Tanpa asal, tetap ke Paket Pengadaan.

## 2026-11-10 — kartu publikasi

### Changed
- Kartu Publikasi berlatar putih. Status menjadi pil; nomor, dilihat, judul, dan periode tayang tersusun dalam kisi.

## 2026-11-10 — kartu alur menempel

### Changed
- Kartu alur tahap tetap beradius dan tidak selebar penuh sebelum menempel. Saat menempel di atas, kartu melebar tanpa sudut, dengan transisi.

## 2026-11-10 — dialog periode pendaftaran

### Changed
- Tombol Atur periode di kartu Pendaftaran membuka dialog dua tanggal, bukan form pengumuman penuh.

## 2026-11-10 — penghitung dilihat publikasi

### Added
- Kartu Publikasi menampilkan jumlah Dilihat. Angka naik saat detail dibuka di portal publik atau oleh penyedia yang masuk.

## 2026-11-10 — tombol ubah pengumuman di kartu

### Changed
- Tombol Ubah Pengumuman di hero dihapus. Yang di kartu Publikasi tetap, dengan garis tepi.

## 2026-11-10 — ringkasan KPI pengumuman dihilangkan

### Changed
- Kartu ringkas Pendaftaran dan Tahap di tab Pengumuman dihapus. Periode pendaftaran tetap di kartu Pendaftaran.

## 2026-11-10 — kartu undangan dihilangkan

### Changed
- Kartu Undangan di tab Pengumuman dihapus. Tombol Kirim Undangan tetap di hero. Daftar penyedia tetap di kartu Pendaftaran.

## 2026-11-10 — kartu undangan kembali

### Changed
- Kartu Undangan ditampilkan lagi. Kartu Undangan dan Pendaftaran berlatar putih.

## 2026-11-10 — daftar undangan di pendaftaran

### Changed
- Blok Undangan di tab Pengumuman dihilangkan. Penyedia yang diundang tampil di tabel Pendaftaran dengan status Diundang sampai mereka daftar ulang.

## 2026-11-10 — publikasi, undangan, dan pendaftaran

### Changed
- Tab Pengumuman menampilkan tiga blok: publikasi (wajib tender, opsional metode lain), undangan (otomatis bila bukan tender), dan pendaftaran (selalu).
- Tutup tahap memakai periode pendaftaran, status terbit, dan undangan terkirim. Tidak mensyaratkan ada pendaftar.
- Action `pengumuman_pendaftar_dokumen` untuk pratinjau berkas. Persetujuan penyedia tetap di Kualifikasi.

### Changed
- Panel kualifikasi dan `stageModules` menaut ke **`stage-kualifikasi`** (bukan pra/pasca terpisah).

## 2026-10-23 — remap kode tahap katalog

### Changed
- Handler/registry memakai kode **`bidding`** (bekas `penawaran_harga` / `e_bidding`) dan **`kualifikasi`** (bekas pra/pasca); alias legacy tetap dilayani.
- `stageModules` + tautan modul proses selaras katalog 268.

## 2026-10-23 — cerminan vendor

### Changed
- SPEC: hubungan ke modul tetangga `procurement-process-vendor` (kertas kerja penyedia; lifecycle tetap di modul ini).

## 2026-10-23 — tahap Evaluasi (rename)

### Changed
- Kode tahap **evaluasi_teknis** → **evaluasi**; panel `EvaluasiStage`; modul kerja `stage-evaluasi`.
- Handler `stages/evaluasi.ts` + event `fw:evaluasi-saved`.

## 2026-10-23 — Ringkasan tahap selesai

### Added
- Tombol **Ringkasan** pada tahap yang sudah ditutup: checklist, catatan penutupan, waktu aktual buka/tutup (`TahapSummaryAction`).

## 2026-10-23 — Status Vendor Beauty Contest

### Changed
- Kartu **Sesi Aktif** hanya sesi yang masih dijadwalkan/berlangsung.
- Daftar penyedia dipindah ke kartu **Status Vendor** berupa tabel (Vendor · Status · Aksi).
- **Jadwalkan** tampil selama tahap belum ditutup bila penyedia tidak punya sesi aktif (belum, selesai, atau dibatalkan).

## 2026-10-23 — riwayat Beauty Contest ringkas

### Changed
- Kartu **Riwayat Beauty Contest** satu baris per sesi (penyedia, status, jadwal/kehadiran/skor atau alasan batal) + tombol Lihat / BA. Detail lengkap tetap di `stage-beauty-contest-view`.

## 2026-10-23 — pengaturan Bidding di dialog + default skema

### Changed
- Default **skema amplop** dari metode (Tender/Tender Terbatas → 2 amplop; lainnya → 1 amplop), sama seperti kerahasiaan.
- Form pengaturan Bidding disembunyikan di tombol **Ubah Pengaturan** + dialog (hero hanya ringkasan).
- Field **petunjuk** dihapus dari UI/simpan.

## 2026-10-23 — kerahasiaan + label amplop

### Added
- Kolom `bidding_pengaturan_kerahasiaan` (`tersegel` | `terbuka`) — skrip `264_bidding_pengaturan_kerahasiaan.sql`.
- Default kerahasiaan dari metode (Tender/Tender Terbatas → tersegel; Penunjukan/Pengadaan Langsung → terbuka) + override di panel Bidding.
- Mode **terbuka**: blok Finalisasi Pembukaan disembunyikan; checklist tutup tidak menuntut pembukaan; submit vendor tidak menyegel.

### Changed
- Label skema UI: **1 Amplop / 2 Amplop** (nilai DB tetap `satu_file` / `dua_file`).
- Skema 2 amplop: harga tetap terkunci setelah pembukaan teknis; unseal harga penuh direncanakan di gate tahap Evaluasi Harga (gelombang terpisah).

## 2026-10-23 — panel Bidding sesuai kertas kerja

### Added
- Panel tahap Bidding (`PenawaranStage`): pengaturan & jadwal (skema satu/dua file, mulai/batas akhir, petunjuk), monitoring vendor tersegel, **pembukaan sebagai subproses** (register, catatan, finalisasi), partisipasi vendor.
- Aksi `penawaran_ringkas` / `penawaran_simpan` / `penawaran_buka` + tabel `bidding_pengaturan` (skrip `263_procurement-process_penawaran_bidding.sql`).
- Skema dua file: finalisasi hanya membuka sisi teknis; harga tetap terkunci sampai evaluasi teknis.

### Changed
- `PenawaranStage` tidak lagi memakai `StagePanel` generik; syarat tutup “sampul” mengikuti status pembukaan (dua file: teknis cukup).

## 2026-10-23 — modul Bidding

### Changed
- Tautan tahap `penawaran_harga` ke modul **`stage-bidding`** (sebelumnya `stage-pemasukan-penawaran`).

## 2026-10-23 — kualifikasi satu slot

### Changed
- Tahap kualifikasi sementara hanya **satu** per paket: sebelum Bidding = Prakualifikasi, sesudah = Pascakualifikasi (sisip meremap kode). Katalog menyembunyikan pasangan pra/pasca bila salah satu sudah ada.

## 2026-10-23 — nama tahap Bidding

### Changed
- Label tahap `penawaran_harga` di kertas kerja menjadi **Bidding** (sebelumnya Pemasukan Penawaran).

## 2026-10-23 — tandai selesai sesi sebelum berita acara

### Added
- Tombol **Tandai Selesai** pada kartu Aanwijzing tatap muka/daring (action `aanwijzing_tandai_selesai`). Setelah ditandai, tombol Berita Acara muncul. E-Aanwijzing tetap memakai Tutup Sesi di ruang.
- Tombol **Buat/Ubah BA** pada riwayat sesi Beauty Contest yang sudah selesai.

### Changed
- Berita Acara Beauty Contest hanya setelah sesi ditandai selesai (kartu aktif + kebab daftar).
- Tutup tahap Aanwijzing: sesi harus ditandai selesai (bukan karena jadwal terlewat).

## 2026-10-23 — tutup tahap Aanwijzing butuh sesi selesai

### Changed
- Tombol **Tutup Tahap** Aanwijzing hanya aktif bila sesi sudah selesai (E-Aanwijzing: sesi ditutup; tatap muka/daring: status selesai atau jadwal terlewat). `validateClose` menolak di server dengan pesan ramah; hambatan juga tampil sebagai peringatan di kartu tahap.

## 2026-10-23 — buka kertas kerja langsung di tab tahap

### Added
- Payload `select_tahap_id`: kertas kerja membuka tab tahap tersebut saat pertama dimuat (sekali pakai, tidak menimpa navigasi user). `useProcurementProcess` mengisinya dari `paket_tahap_id` baris daftar, sehingga link/ikon play di daftar modul tahap (Pengumuman, Aanwijzing, Prakualifikasi, dll.) membuka tab tahap modul itu.

## 2026-10-23 — aksi tahap Aanwijzing menurut status sesi

### Changed
- **Ubah Setup** dan **Batalkan** hanya tampil sebelum sesi berlangsung (`aksi.can_ubah`, `aksi.can_batal`).
- Tombol **Berita Acara** diganti **Buat BA** (jadi **Ubah BA** bila sudah ada); hanya tampil setelah sesi selesai (`aksi.can_buat_ba`).

## 2026-10-23 — daftar penyedia di kartu Sesi Aktif (Beauty Contest)

### Changed
- Kartu **Sesi Aktif** langsung menampilkan semua penyedia peserta: yang sudah punya sesi tampil lengkap (Ruang Kerja / Ubah / Berita Acara / Batalkan), yang belum punya sesi aktif tampil dengan tombol **Jadwalkan Sesi** (penyedia terpilih otomatis di form). Tombol "Tambah Sesi Penyedia" di header dihapus.

## 2026-10-23 — tahap Beauty Contest per penyedia

### Added
- Aksi `beauty_contest_ringkas` (sesi aktif banyak, riwayat, penyedia belum bersesi, checklist, aksi) dan `beauty_contest_batal` (hanya sesi `dijadwalkan`, alasan wajib) pada kertas kerja.
- Panel `BeautyContestStage.vue` ditulis ulang: kartu **Sesi Aktif** per penyedia (Ruang Kerja / Ubah / Berita Acara / Batalkan), **Tambah Sesi Penyedia**, **Riwayat Beauty Contest** dengan tombol Lihat, checklist tutup tahap (sesi, verifikasi kehadiran, skor).
- Skrip RBAC `257_beauty_contest_modul_per_vendor.sql` (aksi baru procurement-process).

## 2026-10-23 — kembali ke tahap sebelumnya

### Added
- Aksi `tahap_kembali` + menu **Kembali ke tahap sebelumnya…** di titik tiga bersama Sisipkan tahap (hanya di tab tahap aktif): menghapus seluruh data tahap aktif, mengembalikannya ke *Belum dimulai*, dan membuka ulang tahap selesai terdekat sebelumnya. Dialog konfirmasi `TahapKembaliDialog.vue` (peringatan + centang persetujuan + alasan opsional).
- `stages/reset.ts` (daftar data yang dihapus per tahap / per kode tahap) dan jejak audit `paket_tahap.kembali`.
- Skrip RBAC `255_procurement-process_tahap_kembali_action.sql` (developer + tim-pengadaan).

## 2026-10-22 — riwayat Aanwijzing terlaksana tampil lengkap

### Fixed
- Tombol Lihat / Buka Detail (dan Berita Acara, Ubah) tidak muncul: `canModule` di `useRbac` hanya memeriksa daftar modul tingkat atas, padahal boot mengirim pohon menu; kini menelusuri `children`.

### Changed
- Kartu Riwayat Aanwijzing berstatus *Selesai* kini lengkap (jadwal, tautan/lokasi + peta, PIC, kehadiran, keterangan, catatan, bahan) dengan tombol **Lihat** di kanan atas kartu (sama seperti riwayat *Dibatalkan* yang tetap ringkas).
- `aanwijzing_ringkas`: item `riwayat` menambah `keterangan`, `pic_wa`, `catatan`, `kehadiran`, `berita_acara`, `bahan`.

## 2026-10-22 — tahap Aanwijzing ditutup → riwayat + detail sesi

### Changed
- Tab tahap Aanwijzing: setelah tahap ditutup kartu **Setup Aanwijzing** dan catatan setup disembunyikan; semua meeting masuk **Riwayat Aanwijzing** (status aktif ditampilkan *Selesai*); tombol "Buat Aanwijzing Baru" tidak muncul.

### Added
- Tombol **Lihat** pada item riwayat → modal `stage-aanwijzing-view` (detail sesi).

## 2026-10-22 — tombol Berita Acara di tahap Aanwijzing

### Changed
- Tahap Aanwijzing: tombol **Buka Modul** dihapus; **Batalkan** hanya tampil/berlaku selama aanwijzing belum dimulai (sesi belum dibuka, status belum berlangsung) — dijaga juga di server (`aanwijzing_batal`).

### Added
- Kartu Setup Aanwijzing: tombol **Berita Acara** (semua metode) membuka dialog penyusunan berita acara (modul `stage-aanwijzing-ba`).

## 2026-10-22 — kertas kerja semua tahap

### Added
- Aksi `tahap_ringkas` (generik) + kontrak server `StageHandler.evaluate` (`{ data, checklist }`) + hook opsional `afterOpen`/`afterClose` (belum dipakai).
- `StagePanel.vue`, `useTahapRingkas.js` (muat ulang otomatis), dan panel per tahap: `BeautyContestStage`, `PenawaranStage`, `EvaluasiStage`, `NegosiasiStage`, `ReverseAuctionStage`, `KualifikasiStage` (pra & pasca), `PenetapanStage`, `MasaSanggahStage`, `KontrakStage` (PO/SPK & Kontrak).
- Handler server `stages/{beauty_contest,penawaran_harga,evaluasi,klarifikasi_negosiasi,reverse_auction,kualifikasi,penetapan_pemenang,masa_sanggah,po_spk_kontrak}.ts` + tes aturan tutup (`stages/*.test.ts`; glob ditambahkan ke `apps/api` `npm test`).
- Aksi kebab "Buka kertas kerja" di daftar `stage-aanwijzing`, `stage-beauty-contest`, `stage-pemasukan-penawaran`, `stage-evaluasi`, `stage-negosiasi`, `stage-reverse-auction`, `stage-prakualifikasi`, `stage-pascakualifikasi`, `stage-masa-sanggah`.
- Skrip `246_add_procurement-process_tahap_ringkas_action.sql`.

### Changed
- `tahap_tutup` mengevaluasi checklist `evaluate` tahap (butir keras memblokir) sebelum menutup.
- `stageModules.js`: kode reverse auction diluruskan ke `reverse_auction`; ditambah `po_spk`/`agreement`/`bast`/`kick_off`/`penetapan_pemenang`.

## 2026-10-22 — fondasi kertas kerja semua tahap

### Added
- Panel generik `GenericStage.vue` untuk tahap tanpa kertas kerja khusus: status, jadwal rencana vs aktual, Buka/Tutup Tahap, jalan pintas ke modul daftar tahap lama (`stageModules.js`).
- `TahapStageShell.vue` (hero + aksi + peringatan hambatan), `TahapTutupDialog.vue` (checklist item **wajib** vs **disarankan**), composable `useTahapLifecycle.js` (buka/tutup + buka otomatis tahap berikutnya).
- Registry panel di `TahapWorkspace` (`STAGE_PANELS`); registry server `stages/registry.ts` dengan kontrak `StageHandler.validateClose`.
- `proses_get`: setiap tahap membawa `open_blockers`; `paket.paket_aktif`.
- Tes `_shared/eprocStageConfig.test.ts`.

### Changed
- `process-service.ts` dipecah: `stage-common.ts` (pesan, helper, `fetchTahap`, `collectOpenBlockers`), `stages/pengumuman.ts`, `stages/aanwijzing.ts`; `tahapTutup` memakai registry (bukan cabang hardcode).
- Aanwijzing: presensi, berita acara, dan "peserta diinformasikan" kini **saran** (tidak memblokir tutup); jadwal + lokasi/tautan tetap wajib. `aanwijzing_ringkas` memisahkan `close_blockers` (keras) dan `close_saran` (lunak).
- Tipe `Ctx` handler memakai `EprocCtx['user']`.

### Removed
- `PengumumanTutupDialog.vue` dan `AanwijzingTutupDialog.vue` (diganti `TahapTutupDialog.vue`); logika buka/tutup duplikat di `PengumumanStage` / `AanwijzingStage`.

## 2026-10-22 — tahap wajib tidak bisa di-skip

### Changed
- `tahap_skip` menolak tahap `paket_tahap_wajib`; menu Lewati disembunyikan di UI.

## 2026-10-22 — jadwal otomatis setelah skip/sisip

### Changed
- Setelah `tahap_skip` / `tahap_unskip` / `tahap_sisip`, jadwal semua tahap `pending` disusun ulang berantai (`reschedulePendingTahapJadwal`).

## 2026-10-22 — skip & sisip tahap

### Added
- Aksi `tahap_skip`, `tahap_unskip`, `tahap_sisip`, `tahap_katalog` (+ skrip `244_…sql`).
- Dialog `TahapSkipDialog` / `TahapSisipDialog`; menu kelola tahap di `TahapWorkspace` (⋮).

## 2026-10-22 — checklist hanya saat penutupan tahap

### Changed
- Hapus blok «Yang perlu disiapkan» dan checklist dari badan panel `AanwijzingStage`.
- Tutup Aanwijzing memakai `AanwijzingTutupDialog` (checklist tahap + catatan), selaras Pengumuman.
- Label checklist di dialog tutup: **Checklist tahap** (Pengumuman & Aanwijzing).

### Added
- `evaluateCloseChecklist` di `eprocAanwijzingStageConfig.js`.

## 2026-10-22 — UI pengumuman per metode

### Changed
- **Tender umum:** tampilkan pengumuman + **Ubah Pengumuman** (tanpa list vendor / kirim email).
- **Terbatas / penunjukan:** tampilkan **Kirim Undangan** + daftar vendor; tutup tahap mensyaratkan email terkirim (bukan terbitkan pengumuman).

## 2026-10-22 — kirim undangan email

### Added
- Tombol **Kirim Undangan** di `PengumumanStage` → modal `stage-pengumuman-email`.

## 2026-10-22 — form tutup tahap Pengumuman

### Added
- Dialog **Selesaikan Tahap** (`PengumumanTutupDialog`): checklist penyelesaian, catatan opsional, badge «BA tidak diperlukan».
- `tahap_tutup` menerima `catatan` → disimpan ke `paket_tahap_keterangan`.
- Helper checklist tutup di `eprocPengumumanStageConfig.js`.

### Changed
- Tutup tahap Pengumuman memakai form mockup (bukan `TahapAktualDialog`); buka tahap tetap dialog tanggal aktual.

## 2026-10-22 — pengumuman pada penunjukan langsung

### Fixed
- Template `penunjukan-langsung` (dan mitra/kerjasama) tidak punya tahap Pengumuman — tampak “hilang” di timeline.
- Skrip `240_tambah_pengumuman_ke_penunjukan_langsung.sql` (+ update seed 145).

## 2026-10-22 — tahap sequential ketat

### Changed
- `tahap_buka` tidak lagi menutup tahap ongoing lain otomatis.
- Buka tahap hanya jika semua tahap urutan sebelumnya `closed`/`skipped` dan tidak ada ongoing lain.
- Ringkas: `aksi.open_blockers` + `can_open` mengikuti aturan sequential.
- Skrip `239_reset_paket_tahap_status_sequential.sql` (reset status/aktual tahap).

## 2026-10-22 — metode link/map + E-Aanwijzing

### Added
- Ringkasan setup: tautan meet / lokasi+Maps / tombol **Buka E-Aanwijzing**; daftar bahan.
- `aanwijzing_ringkas` expose `link`, `map_url`, `bahan[]`, `aksi.can_buka_process`.

## 2026-10-22 — batal aanwijzing + riwayat

### Added
- Tombol **Batalkan** (alasan wajib) dan **Buat Aanwijzing Baru** di `AanwijzingStage`; kartu **Riwayat Aanwijzing**.
- Action `aanwijzing_batal`; `aanwijzing_ringkas` mengembalikan `riwayat[]` + `aksi.can_batal` / `can_buat_baru`.
- Skrip `236_aanwijzing_batal_riwayat.sql` (unique parsial aktif, kolom batal, RBAC).

## 2026-10-22 — konfirmasi dampak tahap tetangga

### Changed
- Dialog buka/tutup selalu menjelaskan dampak: buka menutup tahap ongoing lain; tutup membuka tahap pending berikutnya (otomatis).

## 2026-10-22 — tanggal aktual wajib saat buka/tutup tahap

### Changed
- `tahap_buka` / `tahap_tutup` wajib `dibuka_pada` / `ditutup_pada` (terpisah dari jadwal `paket_tahap_mulai`/`selesai`).
- Dialog `TahapAktualDialog` sebelum buka/tutup; timeline menampilkan aktual bila ada.

## 2026-10-22 — buka tahap menutup tahap ongoing sebelumnya

### Changed
- `tahap_buka`: otomatis menutup tahap lain yang masih `ongoing` (mis. Pengumuman ditutup saat Aanwijzing dibuka).

## 2026-10-22 — tahap Aanwijzing informatif + setup terpisah

### Added
- Panel `AanwijzingStage.vue`: ringkasan jadwal/metode/kehadiran/BA, buka-tutup tahap, Setup & Buka Modul.
- Action `aanwijzing_ringkas`; `tahap_buka`/`tahap_tutup` mendukung kode tahap `aanwijzing`.
- Config `_shared/eprocAanwijzingStageConfig.js` (Onsite / Online / E-Aanwijzing).
- Skrip `235_add_procurement-process_aanwijzing_actions.sql` (+ modul form `234_insert_stage-aanwijzing-edit_module.sql`).

## 2026-10-22 — ringkasan operasional Pengumuman + buka/tutup

### Added
- `pengumuman_ringkas`: status tayang pengumuman, periode, undangan/email vendor (proxy dari catatan undangan).
- `tahap_buka` / `tahap_tutup` untuk tahap Pengumuman; tutup mensyaratkan pengumuman sudah diterbitkan.
- Panel informatif menampilkan KPI + daftar vendor + tombol Buka/Tutup/Ubah.
- Skrip `232_add_procurement-process_pengumuman_actions.sql`.

## 2026-10-22 — tahap Pengumuman informatif + form di modul edit

### Changed
- Panel tahap Pengumuman di kertas kerja menjadi ringkasan panduan + tombol **Ubah Pengumuman** (bukan form inline).

### Removed
- Form pengumuman inline (dipindah ke `stage-pengumuman-edit`).

## 2026-10-22 — draft UI tahap Pengumuman (per metode)

### Added
- Panel `PengumumanStage.vue` di kertas kerja saat tahap Pengumuman: informasi pengumuman, dokumen (placeholder), catatan, checklist.
- Variasi **Tender Terbatas** / **Penunjukan Langsung**: blok Undangan Vendor (tambah, kirim simulasi, RSVP) + checklist undangan (`pengumumanConfig.js`).
- `proses_get.paket` menambah `metode_kode` dan `metode_id`.

## 2026-10-22 — tata letak dialog Ringkasan

### Changed
- Dialog Ringkasan dirapikan: hero tahap + progress bar, strip 4 KPI, daftar perhatian ringkas, fakta dalam definisi list 2 kolom (tanpa tumpukan kartu berbatasan), tim dengan avatar inisial.

## 2026-10-22 — Ringkasan Pengadaan (panduan PIC)

### Added
- Tombol **Ringkasan** di header + dialog `RingkasanDialog.vue`: posisi tahap & sisa waktu, "Perlu diperhatikan", anggaran, lingkup, penyedia, tim, persyaratan, dokumen.
- `proses_get` mengembalikan `ringkasan` (`loadRingkasan` di `process-service.ts`).

## 2026-10-22 — header lebih ringkas

### Changed
- Bulatan nomor di timeline tahap diganti pil **tanggal mulai** (mis. "31 Okt", "—" bila belum dijadwalkan); warna tetap menurut status, lebar pil menyesuaikan teks.

### Removed
- Badge status paket (mis. "Diumumkan") di header kertas kerja; status tetap terlihat di detail paket.

## 2026-10-22 — kerangka awal

### Added
- Modul **Proses Pengadaan** (kertas kerja pengadaan): header paket, ringkasan (metode, HPS, progres tahapan), **tab tahapan model timeline** horizontal, area kerja per tahap (placeholder form) + navigasi tahap sebelumnya/berikutnya.
- Handler `proses_get` + `data_list`; service lokal `process-service.ts`.
- Composable `useProcurementProcess()` untuk membuka modul dari modul lain.
- Skrip registrasi `228_insert_procurement-process_module.sql`.

### Changed
- Tampilan dipadatkan: kartu ringkasan Metode/Nilai dihapus (metode ke baris kode, progres jadi pil di judul), judul "Tahapan Pengadaan" dihapus, status "Menunggu" tidak ditampilkan di timeline, jarak/ukuran lebih rapat.
- Timeline yang memanjang bisa digulir ke kanan; tahap aktif/terpilih otomatis berada di tengah (halus saat berpindah tahap, langsung saat pertama dimuat).
- Tanggal dihapus dari langkah timeline (nama + status saja).
- Penanda/keterangan "Wajib" dihapus dari timeline dan area kerja tahap.
- Nama tahap di timeline maksimal 2 baris (elipsis + tooltip nama penuh); lebar langkah diperlebar ke 11rem.
