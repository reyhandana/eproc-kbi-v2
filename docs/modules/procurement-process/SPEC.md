# SPEC: procurement-process

| Field | Nilai |
|-------|-------|
| Status | Draft (kerangka awal — form per tahap menyusul) |
| Plan | `docs/requirement/flow-pengadaan.md` |
| Requirement | Kertas kerja pengadaan: seluruh form tahapan procurement dalam satu tempat |

## Tujuan Modul

**Kertas kerja pengadaan** untuk satu paket. Semua form tahapan procurement (pengumuman, undangan, aanwijzing, penawaran, evaluasi, penetapan, dst.) akan dikerjakan di modul ini. Paling atas ada **tab tahapan model timeline**; memilih tahap membuka area kerja tahap tersebut. Dibuka sebagai tab multi-instance (`onmenu=0`, `onview=panel`) dari tombol **Proses Pengadaan** di `procurement-paket-view` lewat composable `useProcurementProcess()`.

Informasi baca-saja paket (item, vendor, dokumen, riwayat, summary) tetap di `procurement-paket-view`.

## Flow

1. `procurement-paket-view` (paket `published`/`berjalan`/`evaluasi`/`selesai`) → tombol **Proses Pengadaan** → `openProcurementProcess({ paket_id, … })`.
2. Vue memanggil `proses_get` → header paket + `tahap[]` (urut) + `tahap_aktif_id`.
3. Timeline horizontal: lingkaran status (Selesai ✓ / Berjalan ▶ berdenyut / Dilewati − / Menunggu nomor), garis penghubung hijau untuk tahap yang sudah dilalui, nama, rentang jadwal, status + penanda Wajib.
4. Tahap aktif default = yang `ongoing`; jika tidak ada → tahap `pending` pertama; jika semua selesai → tahap terakhir.
5. Area kerja menampilkan ringkasan tahap + slot form (placeholder) + tombol Tahap Sebelumnya / Berikutnya.

### Status / state

Status tahap dari `paket_tahap.paket_tahap_status`: `pending` | `ongoing` | `closed` | `skipped`. Modul ini belum mengubah status (baca saja).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Akses penuh (kertas kerja) |

## Tabel

| Tabel | Dibaca | Ditulis |
|-------|--------|---------|
| `paket` | ✅ | – |
| `paket_tahap` | ✅ | – |
| `md_tahap` | ✅ (nama/kode tahap) | – |
| `md_metode` | ✅ (nama metode) | – |

## Hubungan Modul

| Modul | Hubungan |
|-------|----------|
| `procurement-paket-view` | Pembuka (tombol Proses Pengadaan); tombol **Detail Paket** di modul ini membuka kembali view lewat composable shell |
| `procurement-request` | Daftar paket. Tombol kembali memakai nama modul ini bila kertas kerja dibuka tanpa `from_module_id` |
| `procurement-process-vendor` | Cerminan kertas kerja untuk penyedia (own-data); lifecycle buka/tutup tetap hanya di modul ini |
| `paket` | Stage registry lama (`paket/stages/*`) — logika tahap akan dipindah/dipakai ulang bertahap |

## Option / Action

| Action ID | Option | Action | Keterangan |
|-----------|--------|--------|------------|
| `data_list` | data | list | Pintu masuk modul (kosong; kertas kerja dibuka per paket) |
| `pengumuman_ringkas` | pengumuman | ringkas | Blok publikasi/undangan/pendaftaran, daftar pendaftar, syarat tutup |
| `pengumuman_pendaftar_dokumen` | pengumuman | pendaftar_dokumen | Berkas pendaftaran satu penyedia (pratinjau panitia) |
| `aanwijzing_ringkas` | aanwijzing | ringkas | Jadwal aktif, `riwayat[]`, kehadiran/BA + flag buka/tutup/batal/buat baru |
| `aanwijzing_batal` | aanwijzing | batal | Batalkan meeting aktif (alasan wajib) → status `dibatalkan` (riwayat); boleh buat baru |
| `beauty_contest_ringkas` | beauty_contest | ringkas | `aktif[]` (banyak sesi, 1 per penyedia), `riwayat[]`, `peserta_belum[]`, ringkasan, checklist tutup tahap, flag aksi |
| `beauty_contest_batal` | beauty_contest | batal | Batalkan satu sesi `dijadwalkan` (alasan wajib) → `dibatalkan` (riwayat); penyedia boleh dijadwalkan lagi selama tahap belum ditutup |
| `tahap_buka` | tahap | buka | Buka tahap (pending→ongoing); wajib `dibuka_pada`; **sequential** — tahap sebelumnya harus `closed`/`skipped`; tidak ada ongoing lain |
| `tahap_tutup` | tahap | tutup | Tutup tahap (ongoing→closed); wajib `ditutup_pada` (aktual); `catatan` opsional → `paket_tahap_keterangan`; syarat kelengkapan per kode (pengumuman: periode pendaftaran, terbit bila publikasi dipakai, undangan terkirim bila bukan tender) |
| `tahap_skip` | tahap | skip | Lewati tahap (`pending`→`skipped`); alasan wajib → `paket_tahap_keterangan`; tetap di timeline |
| `tahap_unskip` | tahap | unskip | Batalkan lewati (`skipped`→`pending`) |
| `tahap_kembali` | tahap | kembali | Kembali ke tahap sebelumnya: hapus **semua data tahap aktif** (transaksi), tahap aktif → `pending` (aktual dibersihkan), tahap `closed` terdekat sebelumnya → `ongoing` (data dipertahankan). Hanya dari tahap aktif (`ongoing`, atau `pending` pertama); ditolak bila tidak ada tahap selesai sebelumnya / ada tahap setelahnya yang sudah berjalan. `alasan` opsional → audit |
| `tahap_sisip` | tahap | sisip | Sisip tahap dari `md_tahap` setelah posisi tertentu; renumber urutan; jadwal null; tolak duplikat `tahap_id`. Kualifikasi hanya satu: sebelum Bidding = prakualifikasi, sesudah = pascakualifikasi (kode di-remap) |
| `tahap_katalog` | tahap | katalog | Picklist `md_tahap` + flag `sudah_dipakai`; pra dan pasca saling menandai terpakai |
| `tahap_ringkas` | tahap | ringkas | Ringkasan generik satu tahap: info tahap + paket, `kpi[]`, `tabel`, `checklist[]` (keras/saran), `aksi` (can_open/can_close, open_blockers, close_blockers, close_saran). Data dari `StageHandler.evaluate` |
| `penawaran_ringkas` | penawaran | ringkas | Pengaturan jadwal Bidding, register pembukaan (tersegel), partisipasi, checklist tutup |
| `penawaran_simpan` | penawaran | simpan | Simpan skema amplop, kerahasiaan, jadwal pemasukan (override default metode) |
| `penawaran_buka` | penawaran | buka | Finalisasi pembukaan (subproses tahap Bidding, bukan tahap timeline) |
| `proses_get` | proses | get | Paket + tahapan + tahap aktif default + `ringkasan` (panduan PIC: identitas, anggaran, lingkup, penyedia diundang/mendaftar, persyaratan, dokumen, tim, posisi tahapan) |

## Arsitektur per-tahap

- UI: `TahapWorkspace` memilih panel dari `STAGE_PANELS[tahap_kode]`, default `GenericStage`. Panel khusus memakai `TahapStageShell` + `useTahapLifecycle` + `TahapTutupDialog`.
- Server: `stages/registry.ts` memetakan kode tahap → `StageHandler { kode, evaluate?, validateClose?, afterOpen?, afterClose? }`. `evaluate(ctx)` mengembalikan `{ data, checklist }` — **sumber tunggal** untuk panel (`tahap_ringkas`) dan aturan tutup keras (`tahap_tutup` menolak bila ada butir `required` belum `done`). Hook `afterOpen`/`afterClose` tersedia tetapi belum dipakai (aturan status paket belum disepakati). Tahap tanpa entri hanya memakai aturan lifecycle (urutan sequential, paket aktif).
- Checklist tutup: item `required` (keras, dicek server di `validateClose`) vs saran (`required: false`, hanya informasi).

## Skip & sisip tahap

Aksi di header kertas kerja (`TahapWorkspace`, menu ⋮) — berlaku untuk **semua** tahap, bukan hanya panel khusus:

- **Lewati** — hanya status `pending` dan **bukan** tahap wajib (`paket_tahap_wajib`); alasan wajib; status `skipped` (sequential menganggap sudah dilalui).
- **Batalkan lewati** — `skipped` → `pending`.
- **Sisipkan** — pilih dari katalog `md_tahap` yang belum ada di paket; posisi setelah tahap terpilih (atau di awal); insert `pending`, `wajib=false`; renumber `paket_tahap_urutan`.

**Jadwal otomatis:** setelah skip / unskip / sisip, semua tahap `pending` disusun ulang berantai. Anchor = tanggal selesai tahap `closed`/`ongoing` terakhir; durasi per tahap = (selesai−mulai) lama bila ada, else `md_tahap.default_day` (min. 1). Tahap `ongoing`/`closed`/`skipped` tidak digeser. Skrip RBAC: `244_add_procurement-process_tahap_skip_sisip_actions.sql`.

## Kembali ke tahap sebelumnya

Menu **Kembali ke tahap sebelumnya…** (merah, di menu ⋮ Kelola tahap bersama Sisipkan/Lewati) hanya tampil di tab **tahap aktif** (berjalan / menunggu pertama), bila ada tahap selesai sebelumnya, paket aktif, dan hak `tahap_kembali`. Dialog konfirmasi mewajibkan centang persetujuan; alasan opsional.

- **Yang dihapus (tahap aktif):** generik per `paket_tahap_id` — `aanwijzing`, `beauty_contest(_sesi)`, `bidding_pengaturan`, `bidding_ronde`, `penawaran_pemeriksaan`, `kualifikasi`, `lelang`, `paket_pengumuman` (anak tabel ikut cascade). Per kode tahap (data per paket): `evaluasi` → penilaian, skor, hasil evaluasi; `klarifikasi_negosiasi` → `negosiasi`; `penetapan_pemenang` → `penetapan`; `masa_sanggah` → `sanggah`; `po_spk` → `po_spk`; `kontrak` → `kontrak` + turunan + `tte_dokumen`. Sumber: `stages/reset.ts`.
- **Tidak dihapus:** data tahap sebelumnya, undangan/penyedia paket (`tender_undangan`, `paket_vendor`), berkas fisik di penyimpanan (menjadi yatim), status paket.
- **Tahap dilewati** di antara tidak dibuka ulang; jadwal rencana tidak digeser.
- Jejak audit: entitas `paket_tahap`, aksi `kembali` (data dihapus per tabel + alasan). Skrip RBAC: `255_procurement-process_tahap_kembali_action.sql`.

## Ringkasan Pengadaan (dialog)

Tombol **Ringkasan** di header (di samping Detail Paket) membuka dialog panduan singkat untuk PIC: posisi tahap aktif + sisa waktu, tahap berikutnya, daftar "Perlu diperhatikan" (tahap terlambat, PIC utama/HPS/item/persyaratan belum ada, penyedia belum diundang), serta kartu Anggaran, Lingkup, Penyedia, Tim, Persyaratan, Dokumen. Data dari `ringkasan` pada `proses_get` (tabel `paket`, `paket_item`, `paket_persyaratan`, `paket_dokumen`, `paket_tim`, `paket_vendor`, `tender_undangan`, `bidding_submission`); tiap bagian dimuat aman — kegagalan satu bagian tidak menggagalkan kertas kerja.

## Tahap Pengumuman

Panel di kertas kerja (`PengumumanStage.vue`) memuat publikasi (bila dipakai) dan pendaftaran. Kualifikasi (lolos/tidak) tidak diubah di sini.

- **Publikasi** — tampil pada tender (selalu) dan pada metode lain bila saklar `paket.pakai_publikasi` dinyalakan di `procurement-paket-edit`. Kartu putih: pil status, lalu nomor, dilihat, judul, dan periode tayang. Angka **Dilihat** naik hanya saat detail dibuka di portal publik atau oleh penyedia yang masuk, bukan saat daftar atau kertas kerja panitia. Tombol **Ubah Pengumuman** di kartu ini membuka `stage-pengumuman-edit`.
- **Undangan** — tidak punya kartu sendiri. Bila metode bukan `tender`, tombol **Kirim Undangan** ada di hero. Penyedia yang diundang tampil di tabel Pendaftaran.
- **Pendaftaran** — selalu tampil, kartu putih. Periode diisi di form pengumuman. Tabel memuat penyedia yang diundang (status **Diundang**, meski belum daftar ulang) dan yang sudah mengajukan (status **Terdaftar**). Panitia hanya **Lihat profil** dan **Lihat dokumen** untuk yang sudah terdaftar. Tidak ada persetujuan.

Saklar publikasi tidak bisa dimatikan setelah pengumuman pernah diterbitkan. Menyalakan saklar ditolak bila tahap sudah `closed` atau `skipped`.

Tutup tahap menolak bila periode pendaftaran belum lengkap, publikasi belum terbit (bila blok publikasi aktif), atau belum ada undangan terkirim (bila bukan tender). Tutup tidak mensyaratkan periode sudah berakhir atau ada pendaftar.

- **Tutup** → form penyelesaian (`TahapTutupDialog`): checklist periode / terbit / undangan sesuai blok, catatan opsional, badge «BA tidak diperlukan».
- **Buka** → `TahapAktualDialog` (tanggal aktual wajib).
- **Ringkasan** (tahap `closed`) → dialog baca checklist dan waktu aktual.

## Panel tahap berbasis ringkasan (`StagePanel.vue`)

Tahap selain Pengumuman, Aanwijzing, Beauty Contest, dan Bidding memakai `StagePanel` (hero + KPI + tabel peserta + "Syarat menutup tahap" + jalan pintas ke modul kerja). Setiap tahap hanya menyuplai teks hero + daftar aksi (`components/stages/{X}Stage.vue`); data & aturan datang dari server (`stages/{kode}.ts`, fungsi murni `…Checklist` + `evaluate…` dites di `stages/*.test.ts`). Ringkasan dimuat ulang otomatis (`useTahapRingkas.js`): saat tahap berganti, saat event `fw:*-saved` / `fw:tahap-saved`, dan saat pengguna kembali ke tab kertas kerja. Modul kerja dibuka sebagai tab dengan payload `{ paket_id, paket_tahap_id }`.

| Kode tahap | Panel | Modul kerja | Syarat tutup keras | Saran |
|------------|-------|-------------|--------------------|-------|
| `beauty_contest` | `BeautyContestStage` | `stage-beauty-contest` | sesi terjadwal; kehadiran terkirim sudah diverifikasi; sesi selesai; semua penyedia hadir sudah diskor | berita acara sesi |
| `penawaran_harga` | `PenawaranStage` (panel khusus) | `stage-bidding` | ada penawaran; tidak ada ronde berjalan; pembukaan sudah dilakukan; semua penawaran diputuskan (lengkap/tidak lengkap) | ada penawaran lengkap |
| `evaluasi` | `EvaluasiStage` | `stage-evaluasi` | parameter (bobot 100%); ada penyedia dinilai; semua nilai terisi; penilaian final | — |
| `klarifikasi_negosiasi` | `NegosiasiStage` | `stage-negosiasi` | ada peserta; semua berstatus hadir/tidak hadir; BA diajukan untuk yang lanjut | ada yang lanjut; semua BA disetujui |
| `reverse_auction` | `ReverseAuctionStage` | `stage-reverse-auction` | lelang dikonfigurasi; lelang selesai (closed / waktu habis) | ada penawaran |
| `kualifikasi` (legacy `prakualifikasi` / `pascakualifikasi`) | `KualifikasiStage` | `stage-kualifikasi` | Satu slot kualifikasi. Penilaian dimulai (bukan draf); ada peserta; semua diputuskan | ada yang lolos; status selesai |
| `penetapan_pemenang` | `PenetapanStage` | `penetapan` | ada hasil evaluasi; pemenang direkomendasikan; penetapan disetujui | — |
| `masa_sanggah` | `MasaSanggahStage` | `stage-masa-sanggah` | tidak ada sanggahan `diajukan`/`diproses` | tidak ada sanggahan diterima |
| `po_spk` | `KontrakStage` | `kontrak` | kontrak dibuat; PO/SPK terbit (issued/aktif/selesai) | nominal terisi |
| `kontrak` | `KontrakStage` | `kontrak` | kontrak dibuat; sudah TTE, atau pola `simple_spk` sudah ditutup | nomor+nilai; dokumen diunggah |

Daftar tiap modul `stage-*` memiliki aksi kebab **Buka kertas kerja** (`useProcurementProcess`). Perubahan status paket otomatis (mis. `evaluasi`, `selesai`) **belum** diterapkan.

## Tahap Bidding

Panel khusus (`PenawaranStage.vue`), isi sama dengan modul `stage-bidding` (bekas pemasukan penawaran). Bukan mesin ronde e-Bidding lama.

1. **Pengaturan** — default skema amplop & kerahasiaan dari metode paket (Tender/Tender Terbatas → 2 amplop + tersegel; Penunjukan/Pengadaan Langsung → 1 amplop + terbuka). Hero menampilkan ringkasan; ubah lewat tombol **Ubah Pengaturan** (dialog: skema, kerahasiaan, jadwal). Tanpa field petunjuk.
2. **Monitoring** — status kirim tanpa membuka isi (mode tersegel). **Pembukaan Penawaran** adalah subproses di dalam tahap (bukan tahap timeline); disembunyikan bila mode terbuka. Register: vendor, waktu submit, status, nilai (terkunci bila tersegel). Satu amplop: finalisasi membuka harga. Dua amplop: finalisasi hanya teknis; harga terkunci sampai evaluasi teknis / gate Evaluasi Harga.
3. **Partisipasi** — persen kirim + tabel status / revisi / pengiriman terakhir. **Lihat Status** membuka `stage-bidding`.

Tabel `bidding_pengaturan` (skema, kerahasiaan, pembukaan, jadwal) + aksi `penawaran_*`: skrip `263` + `264_bidding_pengaturan_kerahasiaan.sql`.

## Tahap Aanwijzing

Panel (`AanwijzingStage.vue`) **informatif**: status jadwal aktif, metode (Onsite / Online / E-Aanwijzing), KPI kehadiran & berkas, kartu **Riwayat**, tombol **Buka/Tutup Tahap**, **Setup / Buat Baru**, **Batalkan**, **Buka Modul**.

- **Tutup** → `AanwijzingTutupDialog`: checklist tahap (evaluasi dari ringkas), catatan opsional, **Selesaikan Tahap**.
- **Buka** → `TahapAktualDialog` (tanggal aktual wajib).

| Modul | Peran |
|-------|--------|
| `stage-aanwijzing-edit` | Setup jadwal & metode (**modal**, bukan tab); setelah batal → insert baris baru |
| `aanwijzing` | Daftar / operasi lengkap (presensi, forum, BA) |
| `stage-aanwijzing-kehadiran` / `-room` / `-berita-acara` | Opsional nanti |

**Batal + riwayat:** satu tahap boleh banyak baris `aanwijzing`; hanya satu aktif (`dijadwalkan`/`berlangsung`). **Batalkan** (alasan wajib) → `dibatalkan` + jejak waktu/alasan; riwayat tetap tampil; **Buat Aanwijzing Baru** memanggil setup lagi (insert). Skrip: `236_aanwijzing_batal_riwayat.sql`.

Kode DB metode: `offline` → Onsite, `online` → Online, `hybrid` → E-Aanwijzing. Config: `_shared/eprocAanwijzingStageConfig.js`.

## Notifikasi

Belum ada.

## Batas Tanggung Jawab

- Tidak membuat/mengubah paket (form: `procurement-paket-edit`) dan tidak menampilkan detail baca-saja (`procurement-paket-view`).
- Form setup tahap di modul `stage-*-edit`; daftar operasional aanwijzing di modul `aanwijzing`.

## SQL

- `docs/database/script/228_insert_procurement-process_module.sql`
- `docs/database/script/246_add_procurement-process_tahap_ringkas_action.sql` (aksi `tahap_ringkas`)
- `docs/database/script/232_add_procurement-process_pengumuman_actions.sql`
- `docs/database/script/235_add_procurement-process_aanwijzing_actions.sql`
- `docs/database/script/236_aanwijzing_batal_riwayat.sql`
- `docs/database/script/256_beauty_contest_sesi_per_vendor.sql`, `257_beauty_contest_modul_per_vendor.sql` — tahap Beauty Contest per penyedia
- `docs/database/script/239_reset_paket_tahap_status_sequential.sql`
