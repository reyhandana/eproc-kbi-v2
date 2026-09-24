# Functional Specification Document (FSD)
## Sistem E-Procurement

| Info Dokumen | Keterangan |
|---|---|
| Versi | 0.9 (Mesin Metode Evaluasi dinamis: Harga Terendah/Weighted Scoring/HEA-TKDN/MPV/FPPMKL) |
| Tanggal | September 2026 |
| Status | Draft — turunan dari PRD v0.3 |
| Referensi | 01-BRD... v0.8, 02-PRD... v0.9, "Dokumentasi & Pemetaan Sistem eProcurement" (matriks 102 fitur), dokumentasi FW-Integra 2026 (lihat 04-Technical-Specification.md v0.11 untuk pemetaan tiap bagian FSD ini ke `module_id` konkret) |

> Perubahan mendasar dari v0.2: proses pengadaan sekarang dispesifikasikan sebagai **mesin configurable** (plan type, prakondisi on/off, bentuk permintaan, method & stage engine, pola penutupan kontrak), bukan satu alur tetap. Setiap sub-bagian menandai **[Inti]**, **[Pluggable]**, atau **[Kandidat]** — seluruh kapabilitas diperlakukan sebagai modul yang setara dalam satu katalog produk, tidak ada yang diberi label "khusus organisasi tertentu".

---

## 1. Konvensi Dokumen

- **Aktor**: Admin Sistem, Unit Pemohon, Approver Prakondisi/Rencana, Tim Pengadaan, Anggota Tim Kontrol (KEU/Kepatuhan), Tim Pemeriksa, Legal, PIC Paket, Pemeriksa BAST, Vendor, Executive, Customer (opsional), Publik, System.
- **Kategori**: [Inti] wajib ada, minim switch · [Pluggable] modul resmi katalog produk, aktivasi/deaktivasi per tenant sesuai kebutuhan · [Kandidat] backlog, belum komitmen MVP.
- **Pre-condition / Main Flow / Alternate Flow / Business Rules / Status-State** — sama seperti v0.2.

---

## 2. Modul: Perencanaan & Prakondisi [Konfigurabel]

### FSD-2.1 Plan Abstraction (Rencana Anggaran)
- **Aktor**: Unit Pemohon, Admin Sistem
- **Konfigurasi tenant**: `plan_type` = `none` | `rup` | `rkat` | `rkap`
- **Main Flow (rkap)**: Master CAPEX/OPEX per unit, pagu, saldo, tahun; sinkron dari E-RKAP eksternal.
- **Main Flow (rkat)**: Inquiry/impor RKAT per divisi & tahun (dari unggahan/template); usulan dapat memilih satu atau beberapa baris RKAT + termin pembayaran.
- **Main Flow (rup)**: Unit menyusun RUP (paket, estimasi nilai, jadwal) → approval khusus RUP → menjadi acuan pilihan saat membuat permintaan pengadaan.
- **Business Rules**:
  - Bila `plan_type != none`, permintaan/usulan dapat (atau wajib, tergantung konfigurasi ketat/longgar) mengikat ke pagu/sisa rencana.
  - Mode ikatan: `strict` (HPS dibatasi ketat sisa pagu satu baris), `loose` (indikatif saja), atau `multiple` (gabungan beberapa baris rencana, total sisa jadi batas HPS).

### FSD-2.2 Izin Prinsip [Konfigurabel]
- **Aktor**: Unit Pemohon, Approver Prakondisi (Direksi/pejabat alur)
- **Field kunci**: unit, PIC, kegiatan rencana terkait (bila ada), nama/uraian kegiatan, lokasi, pagu, dokumen.
- **Status/State**: Draft → Koreksi (kembali ke pengusul) → Ditandatangani | Rejected
- **Business Rules**: Ini adalah prakondisi, bukan pengganti permintaan/usulan. Bila metode pengadaan terbatas dipilih di form ini, sistem dapat menampilkan opsi undang vendor lebih awal.

### FSD-2.3 Persetujuan Anggaran [Konfigurabel]
- **Aktor**: Unit Pemohon, Approver Prakondisi
- Pola serupa Izin Prinsip (FSD-2.2), dengan antrian approval terpisah. Kedua prakondisi ini dapat diaktifkan independen satu sama lain.

---

## 3. Modul: Procurement Requisition (Permintaan/Usulan) [Inti — bentuknya Konfigurabel]

### FSD-3.1 Bentuk Permintaan
- **Konfigurasi tenant**: `request_form` = `standalone_form` | `embedded_in_letter`
- **standalone_form**: Unit Pemohon mengisi form usulan mandiri.
- **embedded_in_letter**: Permintaan pengadaan dibawa sebagai data di dalam surat/nota dinas keluar — data usulan tetap sama, hanya wadah dokumennya berbeda; paket dapat terbentuk otomatis saat surat terkirim, atau manual.

### FSD-3.2 Pengisian Data Permintaan/Usulan
- **Aktor**: Unit Pemohon
- **Field kunci** (superset dari 3 sistem, tampilkan sesuai konfigurasi tenant):
  - Unit/divisi pemohon, PIC
  - Rencana terkait & termin (jika `plan_type != none`)
  - Nama kegiatan, uraian, latar belakang, ruang lingkup, lokasi, area
  - Metode & jenis pengadaan yang diusulkan
  - Tahun anggaran, pagu, HPS/OE
  - KBLI, TKDN (opsional), klasifikasi/bentuk usaha yang disyaratkan
  - Dokumen pendukung: jenis, nomor, tanggal, hak akses, flag publik/tidak
  - Daftar vendor diundang (khusus metode terbatas)
  - **Khusus metode Penunjukan Langsung** [Pluggable]: justifikasi wajib, nomor "penunjukan ke", potensi kenaikan harga + penyebab (bila ada)
  - **Susun Tim Pengadaan** [Pluggable]: minimal N peran wajib (contoh ilustratif: Pemohon, Unit Pelaksana, Keuangan, Kepatuhan — daftar peran wajib dikonfigurasi bebas per tenant); anggota bersyarat otomatis masuk berdasar ambang nilai (mis. peran kontrol tertentu otomatis masuk tim bila HPS ≥ nilai ambang yang dikonfigurasi)
- **Main Flow**:
  1. Unit Pemohon mengisi data & melampirkan dokumen.
  2. (Bila tim wajib aktif) Sistem menyusun/menyarankan komposisi tim berdasar aturan ambang.
  3. Submit → approval berjenjang (in-app dan/atau tautan publik + OTP, sesuai konfigurasi — lihat FSD-8.1).
  4. Approved → request siap dipakai Tim Pengadaan membentuk **paket** (boleh digabung dengan request lain, atau dipecah ke beberapa paket — lihat FSD-4.3). Request **bukan** wajib untuk setiap paket: paket juga boleh dari `plan_item` saja.
- **Status/State**: Draft → (Dikirim) → Pending Pemeriksa/Koreksi → Ditandatangani/Disetujui | Ditolak | Dikembalikan
- **Business Rules**:
  - Request tidak dapat diedit setelah submit kecuali dikembalikan untuk revisi.
  - Request boleh tanpa ikatan `plan_item` bila `plan_type=none` atau mode `loose` mengizinkan.
  - Aksi pada langkah approval yang sudah selesai tidak boleh diulang (no double-approval).
  - Seluruh perubahan status tercatat di audit trail.

### FSD-3.3 Monitoring & Notifikasi
- Sama seperti v0.2 (FSD-2.4/2.5 lama) — dipertahankan sebagai [Inti].

---

## 4. Modul: Procurement Management — Method & Stage Engine [Inti, isinya Pluggable]

### FSD-4.1 Master Metode Pengadaan
- **Aktor**: Admin Sistem
- **Fungsi**: Mendefinisikan daftar metode pengadaan per tenant, dengan label bebas dan set tahap masing-masing. Sistem tidak menetapkan jumlah atau nama metode baku — beberapa contoh kombinasi konfigurasi yang mungkin dipakai:
  - Kombinasi 3 metode klasik: Tender, Pemilihan Langsung, Penunjukan Langsung
  - Kombinasi 5 metode: Tender Terbatas, Pengadaan Langsung, Penunjukan Langsung, Penunjukan Mitra Bisnis, Kerjasama Langsung
  - Kombinasi 2 metode utama + opsi tambahan: Tender, Penunjukan Langsung, dengan Seleksi & Beauty Contest sebagai opsi master tambahan
- **Business Rules**: Metode "Mitra Bisnis/Kerjasama Langsung" secara bisnis dapat setara dengan tahap **FPPMKL** (penilaian mitra kerja langsung) pada metode Penunjukan Langsung — direpresentasikan sebagai **pilihan desain per tenant**: sebagai metode terpisah ATAU sebagai tahap/formulir di dalam metode Penunjukan Langsung.

### FSD-4.2 Master Tahap & Pemetaan Metode–Tahap
- **Aktor**: Admin Sistem
- **Katalog tahap yang tersedia** (diaktifkan/dinonaktifkan & diurutkan per metode):

| Tahap | Kategori | Catatan |
|---|---|---|
| Prakualifikasi | Pluggable | Skor + passing grade (nilai ambang dikonfigurasi per tenant, contoh ilustratif: 70) |
| Aanwijzing | Inti | Jadwal, presensi, berita acara |
| Evaluasi Teknis | Inti | Skoring berbobot, gugur bila tidak lolos |
| **e-Bidding** | Inti (isi ronde Pluggable) | Satu tahap yang di dalamnya berisi **rangkaian ronde dinamis** (bebas jumlah & jenis: dokumen/informasi/harga/final) — menggantikan pendekatan lama yang memisahkan SPH I/SPH II/RFI/RFP/RFQ/BAFO sebagai tahap terpisah. Lihat FSD-5.2 untuk detail lengkap |
| Beauty Contest | Konfigurabel | Presentasi/demo, MoM, presensi |
| Koreksi Aritmatik | Konfigurabel | Koreksi angka & ranking |
| Pascakualifikasi | Konfigurabel | Verifikasi kualifikasi setelah harga diketahui |
| Klarifikasi / Negosiasi | Inti | Dengan/tanpa approval Tim Pemeriksa (per tenant) |
| **Reverse Auction (Lelang)** | Pluggable | Kompetisi harga real-time menurun antar vendor yang lolos evaluasi teknis — lihat FSD-5.7 |
| MPV (Matriks Penilaian Vendor) | Pluggable | Scoring + approval, dasar penetapan pemenang jalur Tender |
| FPPMKL | Pluggable | Penilaian mitra kerja langsung, dasar penetapan pemenang jalur Penunjukan |
| Penetapan Pemenang | Inti | Berdasar profil metode evaluasi yang terpasang (Harga Terendah / Weighted Scoring termasuk preset QCBS / HEA-TKDN / MPV / FPPMKL / rekomendasi BA) — lihat FSD-5.4.1 |
| Masa Sanggah | Konfigurabel | Vendor mengajukan, panitia verifikasi & tindak lanjut |
| Assign PIC | Pluggable | Dengan/tanpa approval |
| PO/SPK + Terms of Payment | Konfigurabel | Hak ubah ToP dapat dibatasi ke role tertentu |
| Agreement | Pluggable | Dokumen perjanjian di ruang kerja paket |
| BAST | Inti | Serah terima, dengan approval Pemeriksa BAST |
| Kick Off Meeting | Pluggable | Pertemuan awal pelaksanaan |

- **Business Rules**:
  - Tahap berjalan berurutan sesuai `sequence` di konfigurasi metode; tahap berikutnya menunggu tahap aktif ditutup panitia.
  - Tahap dapat ditandai `required` atau `optional` per metode.
  - Vendor hanya melihat tahap yang ditandai `visible_to_vendor`.
  - Contoh ilustratif perbedaan tahap wajib antar metode: Penunjukan Langsung dapat memotong Prakualifikasi, Koreksi Aritmatik, dan Sanggah dibanding Tender penuh, serta biasanya mengonfigurasi e-Bidding dengan hanya 1 ronde harga — namun ini **contoh, bukan hardcode**; tenant bebas mendefinisikan ulang kombinasi tahap wajib maupun jumlah ronde e-Bidding untuk metode apa pun.

### FSD-4.3 Pembentukan Paket
- **Aktor**: Tim Pengadaan
- **Sumber paket** (salah satu atau kombinasi):
  1. Satu atau banyak **`request`** berstatus disetujui (konsolidasi N:M lewat `paket_request`); atau
  2. Langsung dari **`plan_item`** (plan-only, tanpa request); atau
  3. Kombinasi `plan_item_id` + daftar `request_ids`.
- **Main Flow**: Tim memilih sumber → kunci metode & profil evaluasi → materialisasi `paket_tahap` → lengkapi jadwal/PIC → publish.
- **Business Rules**:
  - Satu request boleh masuk ke **beberapa** paket (pecah).
  - Satu paket boleh merujuk **beberapa** request (gabung).
  - Tidak ada unik 1 request = 1 paket.
- **Status/State Paket**: Belum Dipublish → Berjalan (tahap aktif berjalan sesuai urutan) → Evaluasi → Selesai/Ditutup/Dibatalkan; cabang **Tender Ulang/Publish Ulang**.

### FSD-4.4 Dokumen Paket
- **Aktor**: Tim Pengadaan
- **Dokumen**: TOR/KAK, HPS/OE (rahasia, tidak terlihat vendor), undangan, berita acara per tahap, hasil evaluasi, dokumen penetapan.
- **Business Rules**: Dokumen dapat dikirim ke vendor sebagai arsip terlindungi (mis. ZIP berpassword) — [Pluggable].

### FSD-4.5 Monitoring Paket
- **Aktor**: Tim Pengadaan, PIC, Executive
- Ditampilkan di Dashboard Procurement (lihat Modul 9).

---

## 5. Modul: e-Tendering (Sisi Interaksi Vendor) [Inti kerangkanya, isi tahap Konfigurabel]

### FSD-5.1 Halaman Publik & Vendor Invitation
- Sama seperti v0.2, dipertahankan [Inti].
- **Business Rules tambahan**: Untuk apply terbuka, vendor hanya melihat paket yang KBLI-nya cocok dengan profil vendor. Untuk metode terbatas, vendor harus diundang dulu sebelum dapat Apply.

### FSD-5.2 e-Bidding — Ronde Dinamis [Inti, isi ronde Pluggable]

Modul ini menggantikan pendekatan lama yang memperlakukan SPH I, SPH II, RFI, RFP, RFQ, BAFO sebagai tahap-tahap terpisah dengan tipe tetap. Riset terhadap platform e-sourcing multinasional (mis. SAP Ariba Guided Sourcing) menunjukkan pola **"multi-round bidding"**: satu event pengadaan berisi sejumlah ronde yang jumlah, jenis, dan aturannya **dikonfigurasi bebas**, bukan dari daftar tetap — RFI/RFP/RFQ/BAFO hanyalah *label konvensi* yang dipakai organisasi untuk ronde-ronde yang mereka susun sendiri.

**Aktor**: Tim Pengadaan (konfigurasi ronde), Vendor (submit per ronde)

#### Konfigurasi Ronde (ditetapkan Tim Pengadaan per paket, dapat memakai preset dari metode)

| Atribut | Keterangan |
|---|---|
| Label ronde | Teks bebas — "RFI", "SPH I", "Ronde 1", apa saja. Bukan dari daftar tetap. |
| Tipe ronde | Referensi ke master `bidding_tipe_ronde` (bukan enum di kode): `informasi` (menjajaki kapabilitas, tidak mengikat harga — setara RFI), `dokumen` (submit proposal/dokumen teknis tanpa harga — setara RFP/SPH I), `harga` (wajib input harga — setara RFQ/SPH II), `final` (penawaran terakhir sebelum ditutup — setara BAFO). Admin Sistem dapat menambah tipe baru di master bila dibutuhkan. |
| Wajib dokumen | Boolean — independen dari tipe, satu ronde bisa wajib dokumen tanpa harga atau sebaliknya |
| Wajib harga | Boolean |
| Ceiling otomatis | Bila aktif, harga terendah ronde sebelumnya menjadi batas atas ronde ini (vendor tidak boleh submit harga di atas itu) |
| Wajib perbaikan harga | Bila aktif, harga baru wajib lebih rendah dari harga vendor sendiri di ronde sebelumnya |
| Filter peserta | Otomatis lanjutkan semua vendor dari ronde sebelumnya, atau kurasi manual (include/exclude) oleh Tim Pengadaan sebelum ronde dibuka |
| Jadwal | Waktu buka & tutup ronde |

#### Main Flow
1. Tim Pengadaan menyusun rangkaian ronde untuk paket ini — jumlahnya bebas (1 ronde untuk pengadaan sederhana, hingga 4+ ronde untuk pengadaan kompleks).
2. Ronde berjalan berurutan: ronde berikutnya baru terbuka setelah ronde sebelumnya ditutup Tim Pengadaan.
3. Sebelum ronde dibuka, Tim Pengadaan dapat menyaring peserta (exclude vendor yang gugur/tidak lanjut).
4. Vendor submit sesuai kebutuhan ronde (dokumen dan/atau harga) selama jendela waktu berjalan.
5. Sistem memvalidasi otomatis: ceiling (bila aktif) dan wajib-perbaikan-harga (bila aktif) sebelum submission diterima.
6. Siklus berulang hingga ronde terakhir ditutup — hasil ronde terakhir (atau agregasi seluruh ronde) menjadi input untuk Evaluasi (FSD-5.4) dan Penetapan Pemenang (FSD-6.1).

#### Contoh Konfigurasi (ilustratif, bukan daftar tetap)
- **Pengadaan sederhana**: 1 ronde, tipe `harga`, wajib harga — vendor submit sekali, setara "SPH langsung".
- **Pola dua amplop**: 2 ronde — Ronde 1 tipe `dokumen` (wajib dokumen, tanpa harga), Ronde 2 tipe `harga` (wajib harga, hanya dibuka untuk vendor yang lolos evaluasi Ronde 1).
- **Pola RFI–RFP–RFQ–BAFO**: 4 ronde — `informasi` → `dokumen` → `harga` (dengan ceiling otomatis) → `final` (wajib perbaikan harga dari ronde sebelumnya).

#### Business Rules
- Harga tersembunyi/tersegel (sealed) hingga waktu pembukaan ronde tersebut; sistem mencatat timestamp submission untuk pembuktian ketepatan waktu.
- Ronde bertipe `informasi` tidak mengikat vendor secara komersial — tidak masuk hitungan evaluasi harga.
- Menambah/mengubah rangkaian ronde di tengah proses (mis. Tim Pengadaan memutuskan perlu ronde tambahan setelah melihat hasil ronde sebelumnya) diperbolehkan selama ronde saat ini sudah ditutup dan ronde berikutnya belum dibuka — konsisten dengan pola "Create new round" yang lazim di platform sourcing multinasional.

### FSD-5.3 Aanwijzing, Beauty Contest, Prakualifikasi
- Sama seperti v0.2, disesuaikan status [Konfigurabel] kecuali Aanwijzing yang [Inti].

### FSD-5.4 Evaluasi

- **Aktor**: Tim Pengadaan, Tim Pemeriksa (opsional)
- **Jalur evaluasi (pilih sesuai konfigurasi tenant)**:
  - Evaluasi Administrasi → Teknis → Biaya (checklist + skoring berbobot + koreksi aritmatik), berbasis hasil ronde e-Bidding bertipe `dokumen`/`harga`
  - **MPV** (Matriks Penilaian Vendor) — untuk jalur Tender/Seleksi
  - **FPPMKL** — untuk jalur Penunjukan Langsung, menilai kelayakan mitra
- **Business Rules**: Vendor gugur administrasi tidak lanjut ke tahap berikutnya. Bila Tim Pemeriksa diaktifkan, hasil evaluasi/BA negosiasi memerlukan approval Tim Pemeriksa sebelum dianggap final.

#### FSD-5.4.1 Mesin Metode Evaluasi (Dynamic Evaluation Formula Engine) [Inti, isi metode Pluggable]

Sama seperti mesin e-Bidding menggantikan tahap tetap dengan ronde dinamis, **penentuan pemenang juga tidak boleh terikat satu rumus atau satu bobot tetap**. Riset praktik evaluasi procurement menunjukkan minimal 5 pendekatan berbeda (Harga Terendah, Weighted Scoring, QCBS, Two Envelope, HEA-TKDN), masing-masing cocok untuk karakteristik pengadaan berbeda — dan bahkan di dalam satu pendekatan, **bobot antar komponen harus bebas diatur**: mis. standar Teknis 30% : Biaya 70%, tapi untuk pengadaan jasa bisa jadi 40% : 60%, atau kombinasi lain sesuai kebijakan organisasi/kategori pengadaan. **Tidak ada nilai bobot yang dihardcode di sistem** — semua angka bobot adalah data yang diinput Admin Sistem/Tim Pengadaan, bukan konstanta di kode.

**Insight desain penting**: dari kelima pendekatan itu, hanya 2 yang benar-benar rumus perhitungan berbeda:
- **Harga Terendah**, **Weighted Scoring**, dan **QCBS** secara matematis **satu rumus yang sama**: `Nilai Akhir = Σ(skor komponen × bobot komponen)`. "Harga Terendah" adalah kasus khusus bobot 100% pada komponen Harga dan 0% pada komponen lain. "QCBS" adalah kasus khusus bobot kualitas besar (mis. 70:30 atau 60:40). Ketiganya **cukup satu formula `weighted_scoring`** — perbedaannya murni angka bobot yang diinput, bukan kode berbeda. Formula `lowest_price` tetap disediakan sebagai *pintasan* di UI (Tim Pengadaan tidak perlu menyusun komponen bila memang hanya ingin harga terendah), tapi secara matematis hasilnya identik dengan `weighted_scoring` berbobot 100% harga.
- **Two Envelope** (dua amplop) **bukan rumus perhitungan**, melainkan **pola pengaturan ronde** (teknis dibuka & dievaluasi dulu, harga baru dibuka setelah lolos) — ini **sudah tercakup** oleh mesin e-Bidding (FSD-5.2): konfigurasi ronde `dokumen` diikuti ronde `harga` dengan filter peserta otomatis dari hasil evaluasi ronde sebelumnya. Tenant yang ingin pola dua amplop cukup mengatur ronde e-Bidding-nya seperti itu, lalu memilih formula perhitungan pemenang (Harga Terendah atau Weighted Scoring dengan bobot bebas) sebagai langkah terakhir.

Sehingga katalog formula perhitungan yang benar-benar berbeda secara matematis: **Weighted Scoring** (mencakup Harga Terendah dan QCBS sebagai kasus khusus bobot), **HEA-TKDN**, ditambah **MPV**, **FPPMKL**, **Reverse Auction (harga terendah lelang)**, dan **rekomendasi BA Pemeriksa** yang sudah ada di katalog sebelumnya.

**Struktur konfigurasi:**

| Entitas | Fungsi |
|---|---|
| **Katalog Formula** | Daftar algoritma perhitungan yang tersedia di sistem (kode: `lowest_price`, `weighted_scoring`, `hea_tkdn`, `mpv`, `fppmkl`, `ba_pemeriksa`, `reverse_auction_lowest`). Menambah algoritma benar-benar baru butuh kode baru (mirip Stage Module), karena masing-masing formula punya logika hitung berbeda. |
| **Profil Metode Evaluasi** | Instance konkret yang dikonfigurasi Admin Sistem/Tim Pengadaan dari satu formula — mis. "Standar — Teknis 30 Biaya 70" (formula `weighted_scoring`, komponen Teknis bobot 30% + Harga bobot 70%), "Jasa — Teknis 40 Biaya 60" (formula sama, bobot 40:60), atau "QCBS — Konsultan" (bobot Kualitas 70% + Harga 30%). Satu formula dapat punya berapa pun profil dengan kombinasi bobot berbeda — **angka bobotnya murni data, diketik bebas oleh Admin Sistem, bukan pilihan dari daftar preset**. |
| **Komponen Evaluasi** | Untuk profil berformula `weighted_scoring`: daftar komponen penilaian (nama, tipe pass/fail atau skor, **sumber skor**, bobot, urutan) — bebas ditambah/diubah per profil, tidak dihardcode "Teknis/Harga/Vendor" saja. |
| **Sumber Skor Komponen** | Setiap komponen bertipe skor punya sumber: **manual** (dientri evaluator, mis. skor Teknis/Kualitas/Pengalaman) atau **harga_otomatis** (dihitung sistem dari harga penawaran sesungguhnya — lihat rumus di bawah, **tidak boleh dientri manual** agar tidak subjektif). |
| **Ambang Skor Teknis Minimum** | Nilai passing grade yang harus dilampaui sebelum vendor masuk perhitungan akhir (berlaku untuk formula yang mensyaratkannya). |
| **Parameter Preferensi TKDN** | Khusus formula `hea_tkdn`: nilai Preferensi Maksimal (mis. 25% untuk barang) yang dipakai menghitung Koefisien Preferensi. |

**Default & Override:**
- Setiap **metode pengadaan** (mis. "Tender") dapat memiliki **profil metode evaluasi default**.
- Setiap **jenis pengadaan** (Barang/Jasa/Konstruksi/Konsultan, dst.) juga dapat memiliki default-nya sendiri, sebagai *fallback* bila metode pengadaan tidak menentukan default — mis. jenis pengadaan "Jasa" default ke profil "Teknis 40 : Biaya 60", sementara jenis pengadaan "Barang Standar" default ke profil "Harga Terendah".
- Saat Tim Pengadaan membentuk paket dari usulan yang disetujui, sistem **otomatis mengisi** profil metode evaluasi berdasarkan urutan resolusi: default metode pengadaan → (bila kosong) default jenis pengadaan → (bila keduanya kosong) kosong, wajib dipilih manual.
- **Tim Pengadaan tetap dapat mengganti** profil metode evaluasi yang terisi otomatis tersebut, selama paket belum memasuki tahap evaluasi (perubahan setelah evaluasi berjalan memerlukan justifikasi & dicatat di audit trail).

**Business Rules per Formula:**
- **Weighted Scoring** (mencakup Harga Terendah & QCBS sebagai kasus khusus bobot): `Nilai Akhir = Σ(skor komponen × bobot komponen)`.
  - Total bobot seluruh komponen skor dalam satu profil **wajib berjumlah 100%** — sistem menolak simpan profil bila tidak genap 100%.
  - Komponen bertipe pass/fail tidak masuk perhitungan bobot (gugur bila tidak lolos, tidak ikut dijumlah).
  - Komponen bersumber **manual** (mis. Teknis, Kualitas, Pengalaman Vendor): evaluator mengisi skor 0–100 langsung.
  - Komponen bersumber **harga_otomatis** (mis. Harga/Biaya): skor **dihitung sistem**, bukan dientri manual, memakai rumus normalisasi standar: `Skor Harga = (Harga Terendah di antara vendor / Harga Penawaran Vendor Ini) × 100`. Dengan rumus ini, vendor dengan harga terendah otomatis mendapat skor 100, vendor lain mendapat skor proporsional lebih rendah — sehingga bobot besar pada komponen harga tetap membuat vendor termurah unggul, tanpa perlu formula terpisah.
  - Contoh konkret sesuai kebutuhan Anda: profil "Standar" (Teknis 30% manual + Harga 70% harga_otomatis), profil "Jasa" (Teknis 40% manual + Harga 60% harga_otomatis), profil "Harga Terendah" (Harga 100% harga_otomatis saja, tanpa komponen Teknis) — ketiganya memakai formula & kode yang sama persis, hanya beda baris konfigurasi bobot.
- **HEA-TKDN**: `KP = TKDN × Preferensi Maksimal`; `HEA = (1 − KP) × Harga Penawaran`. Pemenang = HEA terendah. Nilai TKDN diambil dari `bidding_submission_tkdn` pada ronde harga terkait.
- **MPV/FPPMKL**: mengikuti mekanisme scoring masing-masing yang sudah ada (FSD-5.4 MPV/FPPMKL di atas).
- Seluruh hasil perhitungan (nilai akhir, ranking, rincian per komponen termasuk skor harga otomatis) disimpan sebagai **snapshot** agar dapat diaudit ulang meski konfigurasi profil metode evaluasi diubah di kemudian hari.

### FSD-5.5 Negosiasi / Klarifikasi
- **Aktor**: Tim Pengadaan, Vendor, Tim Pemeriksa (opsional)
- **Main Flow**: Verifikasi kehadiran, catat harga perolehan vs penawaran awal, hasil didokumentasikan sebagai Berita Acara.
- **Business Rules**: Bila `require_ba_approval = true`, BA harus disetujui Tim Pemeriksa sebelum status negosiasi final.

### FSD-5.6 Masa Sanggah [Konfigurabel]
- **Aktor**: Vendor, Tim Pengadaan
- **Main Flow**: Setelah pengumuman calon pemenang, vendor dapat mengajukan sanggah dengan dokumen pendukung dalam batas waktu; Tim Pengadaan memverifikasi & menindaklanjuti.
- **Business Rules**: Tidak berlaku untuk metode yang tidak mengaktifkan tahap ini (mis. banyak konfigurasi Penunjukan Langsung tidak memerlukan tahap sanggah).

### FSD-5.7 Reverse Auction (Lelang) [Pluggable]
- **Aktor**: Tim Pengadaan, Vendor, System
- **Prasyarat**: Hanya vendor yang **lolos evaluasi administrasi & teknis** (FSD-5.4) yang dapat diundang mengikuti lelang — reverse auction adalah kompetisi harga murni antar vendor yang sudah dinyatakan setara secara kualifikasi, bukan pengganti evaluasi teknis.

#### Konfigurasi Lelang (ditetapkan Tim Pengadaan sebelum lelang dibuka)
| Parameter | Pilihan | Keterangan |
|---|---|---|
| Format lelang | English Reverse Auction (default) / Japanese / Sealed-bid / Vickrey | MVP fokus ke English Reverse Auction — vendor menurunkan harga bertahap secara live; format lain dicatat sebagai perluasan masa depan |
| Harga pembuka | HPS, harga penawaran terendah hasil evaluasi sebelumnya, atau nilai manual | Menjadi batas atas (ceiling) — bid pertama harus di bawah nilai ini |
| Harga reserve (opsional) | Nilai manual | Batas bawah wajar yang ingin dicapai Tim Pengadaan; tidak diberitahukan ke vendor |
| Tipe penurunan minimal | Nominal tetap / persentase | Setiap bid baru wajib lebih rendah dari bid terendah saat ini dikurangi minimal penurunan ini |
| Nilai penurunan minimal | Angka | Mencegah bid remeh/manipulatif (mis. hanya turun Rp1) |
| Jadwal mulai & selesai | Tanggal & jam | Durasi umum 60–90 menit untuk kategori standar |
| Jendela perpanjangan otomatis (anti-sniping) | Menit | Bila ada bid baru masuk dalam N menit terakhir, waktu lelang otomatis diperpanjang M menit agar vendor lain sempat merespons |
| Mode visibilitas | Harga penuh / Rank saja / Anonim | **Harga penuh**: vendor melihat harga terendah saat ini. **Rank saja**: vendor hanya melihat peringkatnya, bukan harga vendor lain. **Anonim**: identitas vendor lain disembunyikan sepenuhnya, hanya rank yang tampil — mode ini mencegah kolusi/saling kenal antar peserta |

#### Main Flow
1. Tim Pengadaan menetapkan konfigurasi lelang (tabel di atas) dan mengundang vendor yang lolos evaluasi teknis.
2. Sistem mengaktifkan tahap lelang sesuai jadwal — vendor menerima notifikasi H-1 dan saat lelang dibuka.
3. Selama jendela waktu berjalan, vendor mengajukan bid harga secara berulang; setiap bid divalidasi otomatis (harus lebih rendah dari bid terendah saat ini dikurangi minimal penurunan).
4. Dashboard real-time menampilkan status sesuai mode visibilitas yang dikonfigurasi.
5. Bid yang masuk dalam jendela anti-sniping memicu perpanjangan otomatis; siklus ini berulang hingga tidak ada bid baru dalam jendela tersebut.
6. Lelang ditutup otomatis oleh sistem saat waktu habis tanpa perpanjangan lebih lanjut.
7. Tim Pengadaan meninjau hasil (harga terendah + faktor non-harga bila relevan) sebelum melanjutkan ke Penetapan Pemenang (FSD-6.1) — **penetapan pemenang tidak otomatis murni dari harga terendah lelang**, tetap melalui keputusan & approval berjenjang seperti tahap lain.

#### Status/State
`Scheduled → Ongoing → (Diperpanjang berulang) → Closed`

#### Business Rules
- Bid baru **ditolak sistem** bila tidak memenuhi minimal penurunan dari bid terendah saat ini.
- Harga reserve (bila diisi) tidak pernah ditampilkan ke vendor dalam mode visibilitas apa pun.
- Seluruh riwayat bid (siapa, kapan, berapa) tercatat lengkap di audit trail — termasuk pada mode anonim, di mana identitas hanya disembunyikan dari sesama vendor, bukan dari Tim Pengadaan/Admin.
- Rumus ranking `reverse_auction_lowest` menjadi salah satu opsi `RankingFormula` (lihat FSD-4.2 & Technical Spec §6) yang dapat dipilih sebagai dasar Penetapan Pemenang untuk metode yang mengaktifkan tahap ini.
- Bila tidak ada vendor yang submit bid apa pun sebelum waktu habis, lelang berakhir tanpa hasil dan Tim Pengadaan dapat memilih melanjutkan ke Penetapan Pemenang berdasarkan harga hasil evaluasi SPH/RFQ sebelumnya, atau membuka ulang lelang.

---

## 6. Modul: Penetapan Pemenang & Assign PIC

### FSD-6.1 Penetapan Pemenang [Inti]
- **Aktor**: Tim Pengadaan (rekomendasi), Approver (approval)
- **Main Flow**: Sistem menghitung nilai akhir & ranking seluruh vendor sesuai **profil metode evaluasi** yang terpasang di paket (FSD-5.4.1) → Tim Pengadaan meninjau hasil (termasuk rincian per komponen untuk transparansi) → mengajukan rekomendasi pemenang → approval berjenjang → status "Ditetapkan".
- **Business Rules**: Pemenang tunggal ditandai di penawaran; harga perolehan hasil negosiasi bisa lebih rendah dari harga penawaran awal; hasil perhitungan formula tersimpan sebagai snapshot (tidak berubah meski profil metode evaluasi diedit setelahnya).

### FSD-6.2 Assign PIC [Pluggable]
- **Aktor**: Tim Pengadaan, Approver (opsional)
- **Main Flow**: Menugaskan PIC pelaksana paket, dengan opsi approval sebelum penugasan efektif.

---

## 7. Modul: Kontrak & Penutupan Pengadaan

Objek **Kontrak** dirancang sebagai abstraksi tunggal yang mendukung 3 pola penutupan (dipilih per tenant via konfigurasi `contract_closure_pattern`):

### FSD-7.1 Pola A — Handoff ke Legal [Pluggable]
- **Aktor**: Tim Pengadaan, Legal
- **Main Flow**: Setelah penetapan pemenang & SPK diterbitkan, paket diserahkan (handoff) ke Legal untuk proses kontrak final; Legal dapat **mengembalikan paket ke Tim Pengadaan** bila ada kekurangan (`return-legal`).
- **Status/State**: Berjalan → Legal → Closed (dengan cabang return-legal)

### FSD-7.2 Pola B — PO/SPK + Agreement + BAST + Kick Off [Pluggable]
- **Aktor**: Tim Pengadaan, PIC, Pemeriksa BAST
- **Main Flow**:
  1. **PO/SPK**: nominal per ruang lingkup & termin (Terms of Payment) → approval. Hak ubah ToP dibatasi ke role tertentu (mis. hanya unit pelaksana).
  2. **Agreement**: dokumen perjanjian disusun di ruang kerja paket.
  3. **BAST**: pekerjaan diserahterimakan → Pemeriksa BAST (role sepenuhnya dikonfigurasi per tenant, mis. dibatasi ke unit pelaksana tertentu) menyetujui/menolak.
  4. **Kick Off Meeting**: jadwal pertemuan awal pelaksanaan (dapat dilakukan sebelum/sesudah BAST tergantung jenis pekerjaan).
- **Status/State BAST**: Disampaikan → Approved | Rejected

### FSD-7.3 Pola C — SPK Sederhana [Pluggable]
- **Aktor**: Tim Pengadaan
- **Main Flow**: Upload dokumen SPK/SKPPK dengan nilai, jangka waktu, dan termin pembayaran (persentase, nominal, PPN) langsung di ruang kerja paket, tanpa handoff ke unit lain maupun tahap Agreement/BAST terpisah.

### FSD-7.4 Kapabilitas Bersama (berlaku di semua pola)
- Repository kontrak dengan versioning (draft, revisi, addendum) — [Inti]
- Reminder jatuh tempo, termin, milestone, perpanjangan — [Inti]
- TTE opsional pada dokumen kontrak/BAST/Agreement — [Konfigurabel]
- Daftar kontrak (lintas paket) dengan filter unit/periode — [Inti]

---

## 8. Kapabilitas Lintas Modul (Cross-Cutting)

### FSD-8.1 Approval Engine [Inti — mode Konfigurabel]
- **Aktor**: System, Approver (berbagai peran)
- **Mode approval**:
  - **In-app** — approver login, melihat antrian "Pending Approval", approve/reject/kembalikan dengan catatan.
  - **Tautan publik + OTP** [Pluggable] — approver menerima tautan (email/WA), memverifikasi identitas via OTP, approve/reject tanpa login penuh ke shell aplikasi. Dokumen mana saja yang mendukung mode ini (mis. usulan, RFP, PIC, PO/SPK, penunjukan vendor) dikonfigurasi per tenant, tidak dibatasi daftar tetap.
- **Business Rules**:
  - Approval matrix berbasis jabatan/alur, bukan hardcode nama user.
  - Approval bersifat versioned (snapshot saat dokumen disubmit).
  - Aksi pada langkah yang sudah final tidak dapat diulang.
  - Mendukung delegasi & eskalasi (bila diaktifkan).

### FSD-8.2 Master Data & Konfigurasi [Inti]
- **Aktor**: Admin Sistem
- Metode, tahap, kriteria/syarat per tahap, dokumen per metode, jenis pengadaan (+ kaitan rumus ranking), KBLI, kegiatan usaha, kualifikasi & bentuk usaha, workflow approval, template notifikasi, master penilaian kinerja (indikator & bobot).

### FSD-8.3 Manajemen User & Akses [Inti]
- Struktur organisasi berhierarki, user/grup/jabatan, hak akses granular, tahun kerja. **SSO Active Directory & sinkron HRIS tidak dibangun** (dihapus dari scope produk general — lihat BRD v0.3 §3.6 dan Technical Spec v0.11 §12.1); autentikasi seluruh tenant seragam via `fw_users`/JWT.

### FSD-8.4 Notifikasi [Inti — kanal Konfigurabel]
- Email (wajib), in-app (wajib), WhatsApp/push (opsional). Template per peristiwa dapat dikustomisasi Admin Sistem.

### FSD-8.5 Audit Trail [Inti]
- Immutable, mencatat siapa/kapan/aksi/nilai sebelum-sesudah untuk seluruh entitas transaksional.

### FSD-8.6 Multi-Tenant Administration [Inti]
- Isolasi data & konfigurasi mesin metode/tahap per tenant; onboarding tenant baru sebagai aktivitas konfigurasi.

---

## 9. Modul: Vendor Management

### FSD-9.1 Registrasi & Profil Kualifikasi [Inti]
- Sama seperti v0.2, ditambah: manajerial/pengurus, rekening bank sebagai field eksplisit.
- **Business Rules**: Data administrasi terkunci saat paket berjalan (tidak dapat diubah vendor di tengah proses).

### FSD-9.2 Model Verifikasi [Konfigurabel]
- **Konfigurasi tenant**: `verification_model` = `drt_simple` | `compliance_review` | `staged_onboarding`
- **drt_simple**: Admin verifikasi → Active (terverifikasi) atau Ditolak beralasan.
- **compliance_review**: Draft → verifikasi formulir kepatuhan (lolos/tidak) → Vendor Approval (approval berjenjang) → Active | Blacklisted | Deactivated.
- **staged_onboarding**: Onboarding → Pending → antrian koreksi/approval → Terverifikasi | Ditolak.

### FSD-9.3 Blacklist [Konfigurabel]
- **Mode**: langsung, vs ber-approval dengan alasan, periode, dan langkah "Send for Approval" — dipilih per tenant.

### FSD-9.4 Penilaian Kinerja Vendor [Inti]
- **Aktor**: Unit Pemohon/Pemeriksa, System
- **Main Flow**: Master indikator & bobot per jenis penilaian → penilai mengisi form skor setelah pekerjaan/kontrak selesai → predikat agregat (skala & ambang predikat dikonfigurasi per tenant; contoh ilustratif: kurang baik ≤60, cukup 61–70, baik 71–80, sangat baik 81–100).
- **Output**: Rapor vendor, rekap per vendor/per kegiatan, dapat dipakai sebagai kriteria seleksi paket berikutnya.

### FSD-9.5 Helpdesk Vendor [Inti]
- **Aktor**: Vendor, Admin Sistem/Tim terkait
- **Main Flow**: Vendor mengajukan tiket (kategori masalah, deskripsi, tingkat urgensi) → tim internal menindaklanjuti → rekap helpdesk untuk monitoring SLA respons.
- **Status/State**: Open → In Progress → Resolved → Closed

### FSD-9.6 Blast Vendor [Konfigurabel]
- Pemberitahuan massal (email) ke vendor terpilih/semua vendor terdaftar.

### FSD-9.7 Dashboard & Portal Vendor [Inti]
- Beranda vendor: status verifikasi, agenda terdekat, ringkasan paket diikuti, riwayat partisipasi.

---

## 10. Modul: Dashboard & Report

### FSD-10.1 s.d. FSD-10.8
Detail identik dengan FSD v0.2 Modul 6 (Dashboard Procurement, User, Vendor, Executive, Laporan PR/Procurement/Evaluasi Vendor/Kontrak — lihat draft sebelumnya untuk komponen mockup), dengan tambahan:

### FSD-10.9 Pending Approval (Kotak Masuk Lintas Dokumen) [Inti]
- **Aktor**: Semua approver
- **Main Flow**: Satu tampilan terpusat menampilkan seluruh dokumen (usulan, RFP, PIC, PO/SPK, penunjukan, BAST, evaluasi, blacklist) yang menunggu approval dari user yang login, lintas modul.

### FSD-10.10 Rekap Operasional Tambahan [Inti/Konfigurabel campuran]
- Rekap usulan, pengadaan, pengadaan selesai, vendor, metode×jenis pengadaan (matriks jumlah & nilai), jadwal/PIC, nilai kontrak, kinerja paket (target vs realisasi waktu & anggaran), penilaian/rapor vendor, prakualifikasi, approval direksi, helpdesk.

---

## 11. Modul Tambahan (Pluggable, Independen dari Alur Pengadaan Utama)

### FSD-11.1 Manajemen Inventory
- **Aktor**: Unit Pemohon, Admin Gudang/Unit terkait
- **Main Flow**: Permintaan barang → cek stok → approval → status hingga ditandatangani; manajemen stok (tambah/kurang/opname); master barang & tipe; dashboard & rekap terpisah.
- **Business Rules**: Ini adalah jalur pengadaan operasional stok internal, **bukan pengganti** alur usulan → paket pengadaan formal. Modul ini diaktifkan untuk tenant yang membutuhkan pengelolaan stok/perlengkapan internal di luar proses tender formal.

### FSD-11.2 Manajemen Mitra/Customer
- **Aktor**: Admin Sistem
- Mengelola data mitra/pelanggan (customer), terpisah dari database vendor tender. Diaktifkan untuk tenant yang membutuhkan pengelolaan relasi non-vendor secara terpisah dari manajemen penyedia.

### FSD-11.3 Jenis Pengadaan Tambahan
- Jenis pengadaan di luar 4 jenis klasik (barang/jasa/konstruksi/konsultan) — daftar jenis sepenuhnya dikonfigurasi di master jenis pengadaan; tenant dapat menambah kategori apa pun sesuai kebutuhan (contoh: kategori Investasi).

---

## 12. Ringkasan Status/State Lintas Entitas

```
Vendor: (Draft/Onboarding) → Active | Blacklisted | Deactivated/Ditolak
         [+ sub-status verifikasi Kepatuhan bila diaktifkan]
Rencana (RUP/RKAT/RKAP): Draft → (Approval bila RUP) → Aktif → Terpakai/Sisa
Prakondisi (Prinsip/Anggaran): Draft → Koreksi → Ditandatangani | Rejected
Permintaan/Usulan: Draft → (Dikirim) → Pending Pemeriksa/Koreksi → Disetujui | Ditolak | Dikembalikan
Paket: Belum Dipublish → Berjalan (tahap sesuai urutan konfigurasi) → Evaluasi → Selesai/Ditutup/Dibatalkan
   [cabang: Tender Ulang]
Approval Publik+OTP: Pending → Approved | Rejected | Returned (+ opsional langkah TTE setelah approve)
e-Bidding Ronde: Draft → Scheduled → Ongoing → Closed [berulang per ronde, jumlah bebas]
Reverse Auction (Lelang): Scheduled → Ongoing → (Diperpanjang berulang) → Closed
Evaluasi Hasil (nilai akhir & ranking per formula): Draft → Dihitung → Snapshot (tetap meski profil metode diedit)
BAST: Disampaikan → Approved | Rejected
Blacklist/Evaluasi/FPPMKL/MPV: Draft → Dikirim Approval → Disetujui
Helpdesk Ticket: Open → In Progress → Resolved → Closed
Penilaian Kinerja: Belum Dinilai → Dinilai (per formulir/penilai) → Predikat Agregat
Inventory Permintaan/Stok [Pluggable]: Draft → Dikirim → Signed
```

---

## 13. Open Items untuk Klarifikasi

1. Apakah real-time chat dari framing PDF Integra benar dibutuhkan sebagai kanal terpisah — belum ditemukan bukti kebutuhan riil dari riset pembanding (yang ada: Comments/forum paket sebagai diskusi terhitung, bukan chat real-time). *(Reverse Auction/Lelang sudah dipindah dari status "belum tervalidasi" menjadi modul Pluggable resmi — lihat FSD-5.7.)*
2. Ambang nilai (mis. HPS) yang memicu anggota tim kontrol tambahan otomatis masuk tim — nilai ini sepenuhnya dikonfigurasi per tenant tanpa default universal; perlu ditentukan mekanisme UI untuk mengatur ambang ini di panel Admin Sistem.
3. Kombinasi modul mana yang dijadikan **contoh konfigurasi default** untuk MVP (mis. apakah pola PO/SPK+Agreement+BAST dan tim wajib berperan-banyak dijadikan skenario uji utama), tanpa mengikat sistem ke satu profil organisasi tertentu.
4. Rumus & bobot detail untuk skor matriks penilaian vendor dan skor penilaian mitra (kriteria spesifik, bukan hanya nama formulir).
5. Ketersediaan detail teknis lanjutan dari hasil riset pembanding, bila diperlukan untuk validasi desain lebih lanjut.
6. Apakah Manajemen Mitra/Customer dan Manajemen Inventory perlu masuk arsitektur data inti (sebagai modul opsional yang bisa dimatikan) atau benar-benar terpisah sebagai modul mandiri independen.
7. Nilai default **Preferensi Maksimal TKDN** per kategori pengadaan (dokumen sumber menyebut 25% untuk barang sebagai contoh) — perlu dikonfirmasi apakah nilai ini universal atau perlu tabel referensi terpisah per kategori/regulasi yang berlaku, mengingat sistem ditujukan general (bukan hanya konteks Indonesia).
8. Apakah dibutuhkan simulasi/pratinjau hasil perhitungan formula evaluasi sebelum ronde harga resmi ditutup (mis. Tim Pengadaan ingin melihat ranking sementara), atau perhitungan hanya final setelah semua data lengkap.

---

### Log Revisi

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | Sept 2026 | Draft awal berbasis pengetahuan umum |
| 0.2 | Sept 2026 | Restrukturisasi mengikuti 6 modul PDF Integra Indonesia |
| 0.3 | Sept 2026 | Revisi menyeluruh berdasarkan pemetaan 3 sistem eksisting: seluruh modul ditandai Inti/Konfigurabel/Klien/Kandidat; ditambahkan Plan Abstraction (RUP/RKAT/RKAP), Method & Stage Engine dengan katalog tahap lengkap (RFI/RFP/RFQ/BAFO/MPV/FPPMKL), 3 pola penutupan kontrak (Legal/PO-SPK+Agreement+BAST/SPK sederhana), Approval Engine dengan mode publik+OTP, Penilaian Kinerja & Helpdesk naik status jadi Inti, add-on klien-spesifik (Inventory Kantor, Customer Management); open item PO/GRN/Invoice dari v0.2 terjawab (bukan 3-way matching finance, melainkan PO/SPK sebagai tahap ber-approval + ToP, ditutup BAST) |
| 0.4 | Sept 2026 | Ditambahkan referensi ke dokumentasi teknis FW-Integra 2026 |
| 0.5 | Sept 2026 | SSO Active Directory + HRIS dihapus dari FSD-8.3 — tidak dibangun, sistem ditegaskan general |
| 0.6 | Sept 2026 | Dihapus seluruh tag "[Klien]" dan penyebutan "pola KBN/PID/KSEI" dari badan dokumen — semua kapabilitas ditandai [Inti] atau [Pluggable] setara; bagian 11 direname jadi "Modul Tambahan (Pluggable)"; nilai ambang/contoh yang sebelumnya dikaitkan ke satu organisasi riset ditulis ulang sebagai contoh ilustratif generik |
| 0.7 | Sept 2026 | Reverse Auction (Lelang) naik status dari "belum tervalidasi/backlog" menjadi modul Pluggable resmi (FSD-5.7), berdasarkan riset mekanisme reverse auction e-procurement: konfigurasi lengkap (format, harga pembuka/reserve, minimal penurunan, jadwal & anti-sniping, mode visibilitas rank-only/anonim/harga penuh), alur, status/state, dan business rules; ditambahkan ke katalog tahap FSD-4.2 dan ringkasan status §12 |
| 0.8 | Sept 2026 | Direstrukturisasi total: SPH I/SPH II/RFI/RFP/RFQ/BAFO dari 6 tahap terpisah dengan tipe tetap diganti menjadi **satu tahap "e-Bidding" (FSD-5.2) dengan ronde dinamis** — berdasarkan riset pola "multi-round bidding" platform sourcing multinasional (SAP Ariba Guided Sourcing). Jumlah ronde, label, tipe (informasi/dokumen/harga/final), ceiling otomatis, wajib-perbaikan-harga, dan filter peserta seluruhnya dikonfigurasi per paket, bukan enum tetap di kode. Katalog tahap FSD-4.2 diperbarui dari 6 entri jadi 1 entri "e-Bidding" |
| 0.9 | Sept 2026 | Ditambahkan **Mesin Metode Evaluasi dinamis** (FSD-5.4.1), berdasarkan riset 5 pendekatan evaluasi umum (Harga Terendah, Weighted Scoring, QCBS, Two Envelope, HEA-TKDN). Insight kunci: QCBS dilebur jadi preset bobot dari formula Weighted Scoring (rumus matematis sama), dan Two Envelope dilebur ke pola konfigurasi ronde e-Bidding (bukan formula perhitungan terpisah) — sehingga katalog formula sesungguhnya hanya Harga Terendah/Weighted Scoring/HEA-TKDN/MPV/FPPMKL/Reverse Auction/BA Pemeriksa. Default profil metode evaluasi terkait metode & jenis pengadaan, tetap dapat diubah Tim Pengadaan per paket sebelum evaluasi berjalan. FSD-6.1 & katalog tahap FSD-4.2 diperbarui merujuk mesin baru ini |
