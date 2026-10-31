# Spesifikasi Audit & Redesain Kelengkapan Vendor e-Procurement

**Versi:** 1.0 — dokumen pembanding implementasi (*as-is vs to-be*)  
**Tanggal penyusunan:** 31 Oktober 2026  
**Konteks:** e-Procurement BUMN/swasta — onboarding, verifikasi kelengkapan, dan pemakaian dokumen pada tender  
**Status:** Rancangan fungsional dan teknis untuk review, **bukan** penetapan kewajiban hukum universal.

> **Implementasi 31 Oktober 2026.** Bagian 3 (as-is) disusun sebelum dicocokkan ke kode dan sebagiannya keliru: draf tidak menuntut NPWP terisi, dan form menghitung slot tab alih-alih flag `is_onboarding_required`. Yang dibangun memakai katalog yang sudah ada (`md_jenis_dokumen`, `vendor_requirement_type`, `tender_requirement_type`), bukan skema usulan bagian 9. Kode usulan bagian 9.7 bukan kode katalog. Keputusan DEC-01–DEC-12 tetap terbuka dan tidak di-hardcode. Ambang aktivasi tetap flag `vendor_activation_min_percent`.

> **Cara membaca dokumen**  
> **[DISEPAKATI]** = aturan bisnis yang telah dikonfirmasi pemilik sistem.  
> **[REKOMENDASI]** = perubahan desain yang disarankan; perlu disahkan sebelum implementasi.  
> **[KEPUTUSAN TERBUKA]** = parameter yang belum final dan **tidak boleh diasumsikan otomatis** oleh developer.  
> Setiap kewajiban yang disebut di sini adalah **kebijakan onboarding aplikasi**, kecuali jika secara eksplisit dikaitkan dengan ketentuan hukum yang sudah diverifikasi terpisah.

---

## 1. Tujuan dokumen

Dokumen ini dapat dipakai untuk:

1. Membandingkan perilaku formulir vendor yang sekarang dengan rancangan target.
2. Memetakan **field**, **kelengkapan**, **dokumen**, **aturan wajib**, dan **verifikasi** menurut kategori vendor.
3. Menghindari penggunaan satu aturan untuk perseorangan dan badan usaha yang memiliki kebutuhan berbeda.
4. Mendefinisikan hubungan **Master Kelengkapan**, **Master Jenis Dokumen**, **Dokumen Vendor**, dan **Persyaratan Tender**.
5. Menetapkan dasar perhitungan persentase agar tidak bergantung pada jumlah tab/baris secara mentah.
6. Menjadi masukan untuk refactor formulir, skema database, API, migrasi data, dan acceptance test.

**Di luar cakupan:** detail regulasi perizinan industri per KBLI, peraturan perpajakan tiap jenis pajak, dan kebijakan internal perusahaan yang belum diputuskan. Untuk ketiganya, sistem harus mendukung konfigurasi, bukan *hard-code*.

---

## 2. Ringkasan keputusan bisnis

| No. | Keputusan | Status | Implikasi |
|---|---|---|---|
| 1 | Jenis utama vendor adalah **Perseorangan** dan **Badan Usaha** | [DISEPAKATI] | Dua profil aturan onboarding |
| 2 | Vendor **perseorangan tidak memakai NIB** dalam model aplikasi ini | [DISEPAKATI] | NIB/KBLI tidak berlaku dan tidak masuk denominator perseorangan |
| 3 | **KTP wajib untuk perseorangan** | [DISEPAKATI] | KTP wajib dan kritis pada onboarding perseorangan |
| 4 | **NIB wajib untuk badan usaha** | [DISEPAKATI] | NIB wajib dan kritis |
| 5 | **Akta wajib untuk badan usaha** | [DISEPAKATI] | Akta wajib dan kritis; jenis/bukti legalitas terkait mengikuti bentuk hukum |
| 6 | **Izin lainnya, sertifikasi, dsb. bersifat opsional** untuk onboarding dasar | [DISEPAKATI] | Tidak menghalangi aktivasi dasar; bisa menjadi wajib pada tender tertentu |
| 7 | **Pajak dan Keuangan wajib untuk badan usaha**, masing-masing untuk **3 bulan terakhir** | [DISEPAKATI] | Berbasis **3 periode bulanan berbeda**, bukan 3 file sembarang |
| 8 | Pajak dan Keuangan **opsional untuk perseorangan** pada onboarding dasar | [DISEPAKATI] | Tidak masuk denominator wajib perseorangan; dapat diwajibkan pada tender |
| 9 | Sebagian persyaratan/dokumen berelasi ke **Master Jenis Dokumen** | [DISEPAKATI] | Master kelengkapan dan master jenis dokumen dipisah |
| 10 | PIC minimum 1; alamat utama diperlukan | [REKOMENDASI mempertahankan aturan berjalan] | Perlu validasi isi, bukan semata jumlah baris |
| 11 | Rekening dan pengalaman tidak wajib dalam onboarding dasar | [REKOMENDASI] | Rekening bisa diwajibkan menjelang pembayaran; pengalaman ketika tender |
| 12 | Aktivasi tidak cukup berdasarkan persentase: item kritis harus lolos verifikasi | [REKOMENDASI] | Persentase terpisah dari status kelayakan vendor |

**Catatan klasifikasi:** Kebijakan aplikasi menempatkan *Perseorangan* sebagai penyedia individu non-NIB. Ini merupakan pilihan desain sistem, **bukan klaim bahwa setiap pelaku usaha perseorangan secara hukum tidak dapat memiliki NIB**. Bila kelak ada kebutuhan vendor usaha perseorangan ber-NIB, definisikan subkategori/versi aturan baru, jangan mengubah perilaku kategori lama secara diam-diam.

---

## 3. Inventaris implementasi saat ini (*as-is*)

Bagian ini ditulis berdasarkan uraian sistem yang diberikan, **belum berdasarkan audit source code/database langsung**.

### 3.1 Pola formulir saat ini

- Form perseorangan dan badan usaha menggunakan isian yang sama.
- Untuk perseorangan hanya tiga tab disembunyikan: **NIB**, **Akta**, dan **Manajerial**.
- Persentase kelengkapan dihitung dari slot tab yang tampil.
- Identitas bernilai **0/1** sampai seluruh field yang dihitung terisi; lalu **1/1**.
- Tab data berulang umumnya dianggap terisi bila ada minimal satu baris, tanpa menjamin setiap kolom/dokumen memenuhi persyaratan.
- **Pajak** dan **Keuangan** masing-masing memiliki tiga slot.

### 3.2 Tiga lapis validasi yang saat ini berbeda

| Proses saat ini | Pemeriksaan as-is | Masalah/potensi konflik |
|---|---|---|
| Simpan Draft | Nama, NPWP format minimum 14 digit, email, telepon | Terlalu ketat untuk *draft* pertama; validasi NPWP perlu revisi |
| Simpan & Lanjutkan | Tab aktif harus lengkap; Identitas juga menuntut kategori | Memaksa opsional seolah wajib dan menghalangi navigasi |
| Selesai | Seluruh slot dari tab yang tampil harus terisi | Tidak sejalan dengan persyaratan aktivasi dan sifat opsional |
| Ajukan Verifikasi (profil) | Nama, NPWP, email, telepon, minimal 1 PIC; khusus badan minimal 1 NIB | Tidak memeriksa KTP perseorangan, Akta badan usaha, 3 periode Pajak/Keuangan badan usaha |

### 3.3 Ringkasan slot as-is

| Tab | Perseorangan saat ini | Badan usaha saat ini | Slot saat ini |
|---|---:|---:|---|
| Identitas | Tampil | Tampil | 1 |
| NIB | Tersembunyi | Tampil | 2 (NIB + KBLI) |
| Akta | Tersembunyi | Tampil | 1 (atau 2 bila AHU wajib) |
| Izin lainnya | Tampil | Tampil | 1 |
| Manajerial | Tersembunyi | Tampil | 1 |
| Pajak | Tampil | Tampil | 3 |
| Keuangan | Tampil | Tampil | 3 |
| PIC | Tampil | Tampil | 1 |
| Alamat | Tampil | Tampil | 1 (jalan kantor) |
| Pembayaran | Tampil | Tampil | 1 |
| Pengalaman | Tampil | Tampil | 1 |
| **Total** | **12** | **16** | **17 badan usaha jika AHU wajib** |

### 3.4 Kesenjangan utama

| ID | Temuan | Dampak | Prioritas |
|---|---|---|---|
| GAP-01 | KTP perseorangan belum menjadi item kelengkapan wajib yang jelas | Profil individu dapat dianggap siap tanpa KTP | P0 |
| GAP-02 | Akta wajib badan usaha tidak diperiksa saat Ajukan Verifikasi | Badan usaha berpotensi lolos tanpa akta | P0 |
| GAP-03 | Pajak/Keuangan tetap 3 slot pada perseorangan | Vendor perseorangan dipaksa memenuhi yang semestinya opsional | P0 |
| GAP-04 | Izin lainnya, rekening, pengalaman wajib secara tidak langsung karena tab harus lengkap | Onboarding terhambat oleh item opsional | P0 |
| GAP-05 | Tiga laporan dinilai dari jumlah data tanpa kunci periode yang kuat | Tiga unggahan periode sama bisa keliru dihitung 3/3 | P0 |
| GAP-06 | Keberadaan satu baris mewakili kelengkapan seluruh tab | Data kosong/tidak valid dapat terhitung penuh | P0 |
| GAP-07 | Aturan Simpan/Selesai/Ajukan saling bertentangan | UX tidak konsisten | P0 |
| GAP-08 | Dokumen belum terhubung secara konsisten dengan Master Jenis Dokumen | Sulit digunakan ulang oleh tender | P1 |
| GAP-09 | Persentase tidak menunjukkan status peninjauan | “Lengkap” dapat disalahartikan “Disetujui” | P1 |
| GAP-10 | Perubahan dokumen belum jelas versi/riwayat/statusnya | Potensi dokumen aktif tertimpa unggahan baru | P1 |
| GAP-11 | NPWP hanya divalidasi `minimal 14 digit` | Validasi identitas pajak lemah | P1 |
| GAP-12 | Alamat terhitung lengkap dengan jalan saja | Mutu data domisili rendah | P1 |

---

## 4. Model target (*to-be*)

### 4.1 Prinsip inti

1. **Satu modul formulir** dengan aturan yang dipilih berdasarkan tipe vendor, bukan dua source code form terpisah.
2. Setiap kewajiban memiliki **fase berlaku**: `onboarding`, `tender`, `pre_contract`, `pre_payment`, atau `periodic_refresh`.
3. Wajib/opsional/tidak berlaku ditentukan oleh **rule engine persyaratan**, tidak oleh apakah tab muncul di UI.
4. Persyaratan dapat dipenuhi melalui `field_group`, `identity_document`, `document`, `record_set`, `periodic_document`, atau `declaration`.
5. **Isi lengkap** berbeda dari **telah diverifikasi**, dan keduanya berbeda dari **vendor aktif/layak ikut tender**.
6. Dokumen mempunyai **versi**, **status**, **periode berlaku** (jika ada), serta **riwayat peninjauan**.
7. Dokumen profil dan dokumen tender boleh menggunakan sumber yang sama; **hasil penilaian kualifikasi tender tetap terpisah** dari verifikasi autentisitas/kelengkapan dokumen.
8. Dokumen opsional dapat ditampilkan dan disimpan tanpa menurunkan persentase **kelengkapan wajib onboarding**.

### 4.2 Matriks final tingkat tab

| Tab / kelompok | Perseorangan | Badan usaha | Masuk % wajib onboarding? | Catatan |
|---|---|---|---|---|
| Identitas | **Wajib** | **Wajib** | Ya | Nama legal, identitas pajak, email, telepon, kategori/bidang usaha sesuai aturan |
| KTP | **Wajib** | Tidak berlaku | Hanya perseorangan | Dapat tampil di dalam Identitas; tetap satu requirement tersendiri |
| NIB | Tidak berlaku | **Wajib** | Hanya badan usaha | Dokumen/nomor NIB valid |
| KBLI | Tidak berlaku | **Wajib** | Hanya badan usaha | Minimal satu KBLI yang terkait NIB sesuai model |
| Akta | Tidak berlaku | **Wajib** | Hanya badan usaha | Minimal akta pendirian; dokumen pendukung bisa kondisional |
| Pengesahan/pendaftaran badan | Tidak berlaku | Kondisional | Jika berlaku | Sesuaikan bentuk hukum dan persyaratan yang ditetapkan |
| Izin lainnya / Sertifikasi | Opsional | Opsional | Tidak | Dapat diwajibkan di tahap tender |
| Manajerial | Tidak berlaku | **Wajib** | Hanya badan usaha | Struktur minimal sesuai bentuk hukum; kewenangan signatory |
| Pajak 3 bulan | Opsional | **Wajib** | Hanya badan usaha | Tiga periode eligible yang berbeda |
| Keuangan 3 bulan | Opsional | **Wajib** | Hanya badan usaha | Tiga periode eligible yang berbeda |
| PIC | **Wajib** | **Wajib** | Ya | Minimal satu PIC utama yang valid |
| Alamat utama | **Wajib** | **Wajib** | Ya | Alamat lengkap sesuai kebijakan validasi |
| Pembayaran/rekening | Opsional onboarding | Opsional onboarding | Tidak | Bisa wajib pada `pre_payment` |
| Pengalaman | Opsional onboarding | Opsional onboarding | Tidak | Bisa wajib pada tender |
| Deklarasi kepatuhan | Kondisional | Kondisional | Bila diaktifkan kebijakan | Usulan penambahan |

> **Perhatikan:** `KTP` dapat berada secara visual di tab Identitas, tetapi **jangan disatukan menjadi satu slot identitas** sampai dokumen wajibnya kehilangan visibilitas. Struktur UI dan unit perhitungan boleh berbeda.

### 4.3 Pengelompokan requirement

- `REQUIRED`: wajib pada fase yang ditentukan dan masuk denominator.
- `OPTIONAL`: boleh diisi, tetapi tidak masuk denominator wajib fase tersebut.
- `CONDITIONAL`: rule dievaluasi. Hasil akhirnya harus `REQUIRED`, `OPTIONAL`, atau `NOT_APPLICABLE` untuk vendor dan fase tertentu.
- `NOT_APPLICABLE`: tidak berlaku, tidak mengurangi kelengkapan, tidak masuk denominator.
- `CRITICAL`: atribut tambahan atas `REQUIRED`, menandakan wajib **lolos verifikasi** sebelum aktivasi, terlepas dari persentase minimum.

Contoh: `NIB` badan usaha = `REQUIRED + CRITICAL` di onboarding. `Sertifikat ISO` = `OPTIONAL` di onboarding, namun bisa `REQUIRED` pada tender tertentu.

---

## 5. Spesifikasi field dan validasi per tab

### 5.1 Identitas

**Tujuan:** menyimpan identitas hukum/administratif vendor, bukan seluruh data legal dan keuangan sekaligus.

| Field | Perseorangan | Badan usaha | Aturan data |
|---|---|---|---|
| Tipe penyedia | Ditentukan `individual` | Ditentukan `business` | Wajib; jangan bebas diubah setelah diverifikasi |
| Kode vendor | Otomatis | Otomatis | Read-only; unik; jangan menjadi kriteria kelengkapan |
| Nama legal | **Wajib** | **Wajib** | Individu: nama sesuai KTP; badan: nama sesuai legalitas |
| Nama dagang/alias | Opsional | Opsional | Jangan menggantikan nama legal |
| Bentuk hukum | N/A | **Wajib** | Mis. PT, PT Perorangan, CV, Firma, Koperasi, Yayasan, lain-lain sesuai cakupan |
| Identitas pajak / NPWP | **Wajib kebijakan aplikasi** | **Wajib** | Simpan sebagai string; validasi format menurut tipe dan format yang didukung |
| Nama terdaftar pajak | Opsional/validasi | Opsional/validasi | Bila tersedia untuk pencocokan |
| Kategori vendor | **Wajib** | **Wajib** | Bisa multi-kategori jika desain mengizinkan |
| Bidang usaha/keahlian | **Wajib** | **Wajib** | Referensi taksonomi kategori |
| Klasifikasi/skala usaha | Kondisional | Kondisional | Jangan dicampur dengan kategori barang/jasa |
| Wilayah layanan | Opsional | Opsional | Multi-wilayah jika perlu |
| Email utama | **Wajib** | **Wajib** | Format, unik sesuai kebijakan; verifikasi email jika diterapkan |
| Telepon utama | **Wajib** | **Wajib** | Normalisasi kode negara/nomor |
| WhatsApp | Opsional | Opsional | Boleh sama dengan telepon |
| Website | Opsional | Opsional | Validasi URL bila diisi |
| Faksimile | Hapus dari form utama / opsional legacy | Sama | Data lama tetap dapat dipertahankan |
| Status PKP | Kondisional | Kondisional | Nilai `PKP`, `NON_PKP`, `UNKNOWN`, bukan boolean tanpa konteks |
| Logo/foto profil | Opsional | Opsional | Tidak menghambat onboarding |
| Mata uang | Preferensi | Preferensi | Lebih cocok sebagai preferensi transaksi |
| Kantor pusat | Pindah ke Alamat | Pindah ke Alamat | Hindari field alamat rangkap |

**Validasi:**

- Jangan gunakan satu syarat `NPWP minimal 14 digit` untuk semua tipe; bedakan format yang saat ini didukung sistem, normalisasi tanda baca, simpan nilai sebagai string agar awalan nol aman.
- Cek konsistensi nama legal dengan KTP/akta secara proses review; tidak semua bisa divalidasi otomatis.
- Jika `individual`, field badan usaha tidak dibuat wajib sekalipun datanya masih tersisa dari migrasi.
- Jika `business`, `legal_form` memicu aturan manajerial dan legalitas pendukung.
- Perubahan nama legal/identitas pajak setelah approval perlu versi data dan peninjauan ulang.

### 5.2 KTP — khusus perseorangan

**[DISEPAKATI] Wajib dan kritis.** Tidak berlaku untuk badan usaha sebagai dokumen identitas vendor, meskipun data KTP pengurus/penerima kuasa badan mungkin diperlukan pada tahap lain.

| Field | Aturan yang disarankan |
|---|---|
| Jenis dokumen | Dari `document_type = KTP` |
| NIK | Wajib, validasi format dan panjang sesuai kebijakan |
| Nama di KTP | Wajib; cocokkan dengan nama legal |
| Dokumen/foto KTP | Wajib; format file yang diizinkan |
| Berlaku hingga | Tidak dipaksakan sebagai tanggal kedaluwarsa default |
| Status review | Wajib ditinjau sebelum aktivasi |
| Sensitivitas | Tinggi: akses berbasis peran, enkripsi, audit unduhan |

**Aturan:** satu dokumen KTP aktif untuk identitas vendor. Jika diunggah ulang, buat versi baru; jangan menimpa file yang disetujui.

### 5.3 NIB dan KBLI — khusus badan usaha

**[DISEPAKATI] NIB wajib dan kritis.** KBLI dipertahankan sebagai bagian kelengkapan badan usaha berdasarkan struktur awal.

| Komponen | Minimal valid |
|---|---|
| NIB | Nomor NIB + berkas/bukti NIB sesuai master dokumen |
| KBLI | Minimal 1 kode KBLI valid dan terkait vendor/NIB |
| Tanggal terbit | Diisi jika master jenis dokumen mensyaratkan |
| Perubahan NIB/KBLI | Versi/snapshot data dan review ulang sesuai perubahan |

**Pemetaan:**

- Satu vendor dapat mempunyai satu record NIB aktif sesuai kebijakan awal.
- Satu record NIB bisa berhubungan dengan banyak kode KBLI.
- Jangan menyimpan hanya daftar KBLI tanpa referensi NIB yang benar.
- `NIB` dan `KBLI` dapat dihitung sebagai **dua requirement unit** seperti sistem as-is.
- Tender bisa mencocokkan KBLI dengan kategori pekerjaan; **kecocokan KBLI bukan satu-satunya indikator kelulusan**.

### 5.4 Akta dan legalitas — khusus badan usaha

**[DISEPAKATI] Akta wajib dan kritis** pada onboarding badan usaha.

| Dokumen | Kewajiban onboarding | Catatan |
|---|---|---|
| Akta Pendirian | **Wajib** | Requirement inti `LEGAL_ESTABLISHMENT` |
| Akta Perubahan | Kondisional: bila pernah berubah dan relevan | Jangan wajib bagi perusahaan tanpa perubahan |
| Bukti pengesahan/pendaftaran AHU | Kondisional menurut bentuk hukum | Tidak disamakan untuk semua bentuk hukum |
| Dokumen legal lain | Kondisional sesuai bentuk hukum | Didefinisikan melalui master |

**Desain master dan UX:**

- Minta `jenis_akta`: pendirian/perubahan/lainnya dari Master Jenis Dokumen.
- Setiap dokumen menyimpan nomor, tanggal, notaris/instansi bila relevan, berkas, serta versi.
- Hubungkan dokumen perubahan dengan data yang diubah bila diperlukan (`perubahan nama`, `direksi`, `alamat`, dll.).
- Minimal satu akta **tidak cukup** bila yang diunggah adalah akta perubahan tetapi akta pendirian belum ada.
- Untuk `legal_form` tertentu, tambahkan syarat bukti legalitas/pendaftaran yang tepat melalui rule; jangan menggunakan checkbox AHU generik.

**Contoh logika:**

```text
Business vendor:
  wajib: Akta Pendirian
  bila riwayat perubahan ada: Akta Perubahan terakhir yang relevan
  bila jenis bentuk hukum mensyaratkan bukti pengesahan/pendaftaran:
      wajib: dokumen pengesahan/pendaftaran yang dipetakan
```

### 5.5 Izin lainnya dan sertifikasi

**[DISEPAKATI] Opsional untuk onboarding dasar, untuk kedua tipe vendor.**

| Tipe data | Contoh | Onboarding | Tender |
|---|---|---|---|
| Izin sektoral | Izin kegiatan usaha spesifik | Opsional secara default | Bisa diwajibkan |
| Sertifikasi perusahaan | ISO, standar industri | Opsional | Bisa diwajibkan |
| Sertifikasi individu | Kompetensi/profesi | Opsional | Bisa diwajibkan |
| Lisensi/keanggotaan | Asosiasi/profesi | Opsional | Bisa diwajibkan |

**Perubahan wajib:** hapus logika “minimal 1 izin” dari perhitungan wajib onboarding. Gunakan `document_type_id`; minta nomor/penerbit/tanggal kedaluwarsa hanya apabila konfigurasi jenis dokumen mensyaratkan.

### 5.6 Manajerial — khusus badan usaha

**[REKOMENDASI mempertahankan tab wajib]** Validasi jangan hanya `minimal satu baris` untuk seluruh bentuk hukum.

| Data | Minimal yang disarankan |
|---|---|
| Nama pengurus | Wajib pada tiap record |
| Jabatan/peran | Wajib; dari master peran pengurus |
| Mulai/akhir masa jabatan | Jika relevan |
| Dokumen kewenangan | Kondisional |
| Status aktif | Wajib |
| Penandatangan kontrak | Tautkan ke pengurus atau penerima kuasa |

**Per bentuk hukum (contoh konfigurasi):**

- PT: data pengurus yang sesuai, misalnya direksi dan komisaris sesuai kebijakan verifikasi.
- PT perorangan: struktur sesuai dokumen pendirian/pendaftaran.
- CV/Firma: sekutu/pengurus yang berwenang.
- Koperasi/Yayasan: peran sesuai struktur masing-masing.

**[KEPUTUSAN TERBUKA]** apakah cukup minimal satu pengurus yang sah atau harus seluruh struktur; tetapkan per `legal_form`. Jangan *hard-code* semua badan usaha sama.

### 5.7 Pajak — dokumen 3 bulan terakhir

**[DISEPAKATI]**

- **Badan usaha:** wajib; tiga periode bulanan terbaru yang ditetapkan kebijakan.
- **Perseorangan:** opsional saat onboarding.
- **Tiga laporan** berarti **tiga bulan berbeda**, bukan tiga jenis dokumen ataupun tiga file dalam bulan yang sama.

**Metadata minimum setiap entri pajak:**

| Field | Deskripsi |
|---|---|
| `document_type_id` | Jenis bukti pajak dari master, mis. dokumen masa/bukti pelaporan sesuai kebijakan |
| `period_year`, `period_month` | Tahun dan bulan masa pajak yang dilaporkan |
| `period_key` | Nilai normalisasi `YYYY-MM` |
| `issue_date` | Jika ada |
| `reference_number` | Jika tersedia/disyaratkan |
| `file_version_id` | Berkas spesifik yang ditinjau |
| `review_status` | Draft/submitted/approved/rejected, dll. |
| `remarks` | Catatan peninjau |

**Perlu dibedakan:** `SPT Tahunan` dan dokumen masa/bulanan; keduanya tidak boleh dianggap jenis dokumen yang sama. Dokumen SPT Tahunan mempunyai periode tahunan dan **tidak otomatis** dapat mengisi slot 3 bulan.

**[KEPUTUSAN TERBUKA]** Pilih jenis bukti pajak bulanan yang benar-benar diterima aplikasi, termasuk apakah vendor tanpa aktivitas perpajakan pada suatu masa dapat mengirim pernyataan nihil/bukti alternatif. Ini penting karena tidak setiap jenis pajak memiliki kewajiban pelaporan bulanan yang sama.

### 5.8 Keuangan — dokumen 3 bulan terakhir

**[DISEPAKATI]**

- **Badan usaha:** wajib tiga periode bulanan.
- **Perseorangan:** opsional saat onboarding.
- Tidak boleh dihitung berdasarkan jumlah berkas mentah.

**Metadata minimum:** `document_type_id`, `period_year`, `period_month`, `fiscal_year` bila perlu, `file_version_id`, dan `review_status`.

**[KEPUTUSAN TERBUKA]** Tetapkan bentuk laporan per bulan yang memenuhi satu slot: misalnya laporan keuangan bulanan dengan komponen tertentu, bukan otomatis menganggap semua jenis file memenuhi syarat. Definisikan dari Master Kelengkapan + Master Jenis Dokumen, agar kebijakan bisa berubah tanpa mengubah struktur data.

### 5.9 PIC (Person In Charge)

| Field | Aturan |
|---|---|
| Nama PIC | Wajib |
| Email atau kanal komunikasi utama | Wajib sesuai kebijakan |
| Nomor telepon | Wajib sesuai kebijakan |
| Peran PIC | `primary`, `procurement`, `finance`, `technical`, dll. |
| PIC utama | Tepat satu PIC utama aktif per vendor |
| Status aktif | Wajib |

- **Perseorangan:** boleh centang **“Saya sebagai PIC utama”** dan isi otomatis dari Identitas.
- **Badan usaha:** PIC administrasi dapat berbeda dari pengurus/penandatangan sah.
- Minimal satu PIC valid; duplikasi nomor atau email tidak otomatis membuat semua PIC tidak sah kecuali melanggar kebijakan.

### 5.10 Alamat

**Rekomendasi minimal alamat utama:**

- Jenis alamat: domisili/utama, korespondensi, kantor, gudang, lokasi operasional.
- Jalan/alamat detail.
- Provinsi, kabupaten/kota, kecamatan, kelurahan/desa jika berlaku dalam wilayah Indonesia dan data tersedia.
- Kode pos jika berlaku dan dapat diverifikasi.
- Negara (untuk mendukung kemungkinan vendor asing di masa depan).

**Aturan:** minimal satu alamat `primary` yang valid. Alamat gudang/operasional lain opsional. Jangan menganggap “jalan kantor tidak kosong” otomatis memadai jika informasi wilayah yang dibutuhkan tidak terisi.

### 5.11 Pembayaran / rekening bank

**[REKOMENDASI] Opsional saat onboarding**, tetapi dapat **wajib pada fase pre-payment**.

| Field | Aturan |
|---|---|
| Bank | Wajib bila entri rekening dibuat |
| Nomor rekening | Wajib bila entri dibuat |
| Nama pemilik rekening | Wajib bila entri dibuat |
| Mata uang | Kondisional |
| Negara bank / SWIFT | Kondisional bila lintas negara |
| Bukti rekening | Kondisional |
| Status verifikasi rekening | Wajib sebelum digunakan untuk pembayaran bila kebijakan mensyaratkan |

**Keamanan:** perubahan rekening yang telah disetujui tidak boleh langsung menimpa rekening aktif. Gunakan versi baru dan tinjauan ulang khusus.

### 5.12 Pengalaman

**[REKOMENDASI] Opsional saat onboarding**, baik perseorangan maupun badan usaha.

| Field | Aturan jika entri dibuat |
|---|---|
| Nama proyek/pekerjaan | Wajib |
| Klien/pemberi pekerjaan | Wajib |
| Uraian pekerjaan | Wajib |
| Periode mulai/selesai | Wajib bila relevan |
| Nilai pekerjaan | Opsional/kondisional |
| Bukti pengalaman | Kondisional; dapat diwajibkan pada tender |

Vendor tanpa pengalaman diberi opsi **“Belum memiliki pengalaman”**; opsi ini jangan diperlakukan sebagai kegagalan onboarding dasar.

### 5.13 Deklarasi & Kepatuhan (tambahan yang disarankan)

Bisa berupa subbagian di akhir form, tidak wajib menjadi tab baru. Contoh: kebenaran informasi, persetujuan kebijakan vendor, integritas, benturan kepentingan, dan izin penggunaan data sesuai kebijakan. Persetujuan harus memiliki versi teks, waktu, aktor, dan jejak audit. Status wajibnya **belum diputuskan** dan tidak boleh otomatis dimasukkan denominator sebelum ada keputusan.

---

## 6. Kebijakan tiga periode bulanan (Pajak dan Keuangan)

### 6.1 Definisi yang direkomendasikan

Gunakan **tiga periode kalender bulanan yang sudah selesai dan telah memenuhi aturan ketersediaan/tenggat** menurut jenis dokumen, bukan selalu sekadar menghitung tiga bulan mundur dari hari ini.

Contoh awal pada **31 Oktober 2026**, bila tidak ada penundaan khusus per jenis dokumen:

| Slot | Periode | Pajak badan | Keuangan badan |
|---|---|---|---|
| 1 | Juli 2026 (`2026-07`) | 1 dokumen/hasil pemenuhan valid | 1 dokumen/hasil pemenuhan valid |
| 2 | Agustus 2026 (`2026-08`) | 1 dokumen/hasil pemenuhan valid | 1 dokumen/hasil pemenuhan valid |
| 3 | September 2026 (`2026-09`) | 1 dokumen/hasil pemenuhan valid | 1 dokumen/hasil pemenuhan valid |

Oktober 2026 belum otomatis masuk karena bulan berjalan belum selesai pada tanggal acuan contoh.

### 6.2 Aturan *rolling period*

| Aturan | Spesifikasi |
|---|---|
| Basis penentuan | `reference_date` + `month_close_policy` + `reporting_lag_months` |
| Jumlah periode | Default 3 (`required_period_count=3`) |
| Format periode | `YYYY-MM`, bukan tanggal unggah |
| Keunikan | Satu periode dihitung maksimal satu slot per requirement |
| Dokumen tambahan periode sama | Disimpan sebagai versi/alternatif, tidak menambah slot |
| Periode di luar jendela | Disimpan sebagai histori, tidak mengisi slot wajib terkini |
| Dokumen ditolak | Tidak memenuhi syarat persentase kelengkapan yang valid |
| Dokumen pending review | Bisa memenuhi **kelengkapan data**, belum **kelengkapan terverifikasi** |
| Periode tanpa kewajiban dokumen tertentu | Menggunakan jenis bukti alternatif atau pengecualian formal yang dikonfigurasi; **bukan** otomatis kosong |
| Pergantian bulan | Window bergeser sesuai aturan; jangan hilangkan dokumen historis |
| Tender berjalan | Simpan snapshot window saat vendor mengajukan dokumen untuk tender |

### 6.3 Validasi saat membuat baris

```text
1. Pilih jenis dokumen sesuai master.
2. Pilih bulan & tahun periode.
3. Validasi bahwa jenis dokumen sesuai requirement Pajak/Keuangan.
4. Validasi metadata wajib menurut jenis dokumen.
5. Unggah file bila jenis dokumen mensyaratkan berkas.
6. Simpan versi baru (jangan overwrite versi yang sudah direview).
7. Hitung kelengkapan berdasarkan distinct(period_key) yang valid.
8. Bila dikirim untuk verifikasi, buat tugas review sesuai aturan.
```

### 6.4 Contoh perhitungan

Vendor badan usaha mengunggah:

- Pajak Juli 2026: dua file.
- Pajak Agustus 2026: satu file.
- Pajak September 2026: tidak ada.

Maka `pajak = 2/3`, **bukan 3/3**.

Jika tiga periode sudah ada namun September masih menunggu verifikasi:

- **Kelengkapan data valid:** `3/3` bila metadata lengkap dan file lolos pemeriksaan dasar.
- **Kelengkapan terverifikasi:** misalnya `2/3` jika Juli/Agustus disetujui.

### 6.5 Hindari perubahan histori yang keliru

Ketika periode bergeser dari Juli–September menjadi Agustus–Oktober:

- Data Juli **tetap tersimpan**.
- Persentase *current* dapat berubah karena window baru.
- Persentase pada pengajuan/verifikasi historis tetap sesuai snapshot lama.
- Sistem dapat memberi notifikasi dokumen periode terbaru yang diperlukan, tanpa mengubah keputusan tender masa lalu.

---

## 7. Kelengkapan, verifikasi, dan kelayakan

### 7.1 Tiga konsep berbeda

| Indikator | Pertanyaan | Digunakan untuk |
|---|---|---|
| **Kelengkapan data wajib** | Apakah item wajib yang berlaku telah diisi dengan data/file valid secara dasar? | Progress bar profil |
| **Kelengkapan terverifikasi** | Apakah item wajib yang berlaku sudah disetujui peninjau? | Penilaian readiness/approval |
| **Kelayakan/Status vendor** | Bolehkah vendor aktif atau mengikuti proses tertentu? | Policy engine onboarding/tender |

Jangan menjadikan ketiganya satu kolom `completion_percentage`.

### 7.2 Unit hitung

Satu `requirement_instance` memiliki satu atau lebih `completion_unit`. Contoh:

- Identitas: 1 unit `field_group` (berisi sekumpulan field wajib yang benar-benar diperiksa).
- KTP perseorangan: 1 unit.
- NIB badan usaha: 1 unit.
- KBLI badan usaha: 1 unit.
- Akta pendirian badan usaha: 1 unit.
- Pajak 3 bulan: **3 unit per periode**.
- Keuangan 3 bulan: **3 unit per periode**.
- PIC utama: 1 unit.
- Alamat utama: 1 unit.
- AHU/pengesahan: 1 unit tambahan **hanya jika rule mewajibkannya**.

### 7.3 Rumus dasar

Untuk fase `onboarding` dan vendor tertentu:

```text
applicable_required_units = seluruh unit wajib yang berlaku
completed_units = unit yang punya data valid dasar dan bukan ditolak
approved_units = unit yang telah diverifikasi/disetujui

completion_pct = round(100 * completed_units / applicable_required_units)
verified_pct   = round(100 * approved_units  / applicable_required_units)
```

**Ketentuan penting:**

- `OPTIONAL` dan `NOT_APPLICABLE` **tidak masuk pembagi persentase wajib**.
- Dokumen *pending* dapat terhitung dalam `completion_pct`, tetapi **tidak** dalam `verified_pct`.
- Dokumen ditolak atau kedaluwarsa **tidak** dihitung sebagai valid untuk requirement yang berlaku.
- Jika denominator `0`, tampilkan **“Belum dikonfigurasi”** / `N/A`, **bukan 100%**.
- Identitas hanya 1 slot bila seluruh field yang diwajibkan oleh rule saat itu valid. Detail field hilang tetap ditampilkan di panel.
- Requirement dengan 3 periode menyumbang 3 unit, walaupun ditampilkan hanya satu tab.
- Bila item kritis baru direvisi, status aktif harus mengacu pada versi approved yang masih valid hingga versi pengganti disetujui, kecuali versi lama telah dicabut/kedaluwarsa.

### 7.4 Contoh denominator baru (ilustratif)

**Asumsi ilustrasi:** Identitas 1; PIC 1; Alamat 1; KTP 1 (perorangan); NIB 1 + KBLI 1 + Akta 1 + Manajerial 1 + Pajak 3 + Keuangan 3 (badan usaha). Tidak menghitung dokumen AHU tambahan, deklarasi, serta izin/pembayaran/pengalaman opsional.

| Jenis | Komposisi unit wajib | Total ilustratif |
|---|---|---:|
| Perseorangan | Identitas 1 + KTP 1 + PIC 1 + Alamat 1 | **4** |
| Badan usaha | Identitas 1 + NIB 1 + KBLI 1 + Akta 1 + Manajerial 1 + Pajak 3 + Keuangan 3 + PIC 1 + Alamat 1 | **13** |
| Badan usaha dengan dokumen pengesahan/pendaftaran tambahan wajib | 13 + 1 | **14** |

Angka tersebut **bukan konstanta yang perlu di-hard-code**. Jumlah aktual berasal dari evaluasi rule, bentuk hukum, tipe dokumen, dan versi konfigurasi. Angka as-is 12/16/17 tidak lagi digunakan sebagai penyebut universal.

### 7.5 Aktivasi vendor

Contoh kebijakan yang direkomendasikan:

```text
can_submit_for_review:
    semua requirement critical punya data/file valid dasar
    AND completion_pct >= min_submission_pct (configurable)

can_activate:
    semua requirement critical APPROVED dan tidak expired/revoked
    AND verified_pct >= min_activation_pct (configurable)
    AND approval_workflow selesai
    AND tidak sedang terkena blokir/sanksi yang relevan
```

**Contoh:** ambang 90% dapat ditetapkan perusahaan, tetapi hanyalah **contoh parameter konfigurasi**. Tidak boleh diasumsikan sudah final. Jika 90% dipilih, dokumen kritis tetap wajib disetujui. Alternatif kebijakan lebih ketat: 100% semua unit wajib harus disetujui untuk aktivasi.

### 7.6 Ringkasan item kritis

| Jenis | Kritikal minimum yang telah disepakati / direkomendasikan |
|---|---|
| Perseorangan | **KTP**; identitas inti sesuai rule |
| Badan usaha | **NIB**, **Akta Pendirian**; dokumen legalitas tambahan bila berlaku |

**[KEPUTUSAN TERBUKA]** Apakah laporan pajak dan keuangan badan usaha juga harus berstatus `APPROVED` sebelum aktivasi atau cukup `SUBMITTED` dengan verifikasi susulan? Jika diputuskan wajib sepenuhnya, tandai `critical=true` pada persyaratan yang dimaksud. Jika tidak, tetap `REQUIRED` dan ikuti kebijakan ambang persentase yang berlaku.

---

## 8. Alur pengisian dan verifikasi

### 8.1 Tombol dan validasi yang direkomendasikan

| Aksi | Target perilaku | Validasi minimum |
|---|---|---|
| **Simpan Draft** | Selalu bisa menyimpan parsial, termasuk tab belum lengkap | Tipe data/format field **yang telah diisi**; hindari kehilangan input |
| **Simpan & Lanjutkan** | Menyimpan dan pindah tab; tandai field kurang | Pemeriksaan teknis dan validasi baris yang sedang disimpan; tidak mewajibkan seluruh tab opsional |
| **Selesai Pengisian** | Kembali ke ringkasan profil | Boleh belum lengkap; tampilkan daftar kekurangan |
| **Ajukan Verifikasi** | Membuat pengajuan review | Jalankan rule *onboarding*: critical valid, ambang pengajuan tercapai |
| **Perbaiki Data** | Unggah/perbarui yang ditolak | Tidak menghapus histori approved; buat versi baru |
| **Aktivasi** | Vendor berubah aktif | Kebijakan approval, dokumen kritis, kelengkapan terverifikasi |

**Jangan samakan “Selesai Pengisian” dengan “Aktif”.**

### 8.2 Status vendor (disarankan)

```text
DRAFT
  -> INCOMPLETE
  -> READY_TO_SUBMIT
  -> SUBMITTED
  -> UNDER_REVIEW
      -> REVISION_REQUIRED -> SUBMITTED / UNDER_REVIEW
      -> APPROVED -> ACTIVE
      -> REJECTED (jika kebijakan menolak vendor keseluruhan)
ACTIVE -> SUSPENDED / INACTIVE (keputusan admin/policy)
```

Status pengajuan/review dan status akun vendor sebaiknya menjadi entitas/kolom berbeda. Vendor bisa `ACTIVE` sementara satu dokumen opsional baru `UNDER_REVIEW`.

### 8.3 Status dokumen versi

| Status | Makna | Hitung data lengkap? | Hitung terverifikasi? |
|---|---|---:|---:|
| `DRAFT` | Belum dikirim untuk review | Jika valid dasar dan aturan mengizinkan, ya | Tidak |
| `SUBMITTED` | Sudah diajukan | Ya jika valid dasar | Tidak |
| `UNDER_REVIEW` | Ditinjau | Ya jika valid dasar | Tidak |
| `APPROVED` | Disetujui | Ya | Ya |
| `REVISION_REQUIRED` | Perlu perbaikan | Tidak untuk versi yang dikembalikan | Tidak |
| `REJECTED` | Ditolak | Tidak | Tidak |
| `EXPIRED` | Tidak lagi berlaku | Tidak untuk requirement aktif | Tidak |
| `SUPERSEDED` | Versi lama diganti | Tidak sebagai versi terbaru; bisa menjadi histori | Bergantung snapshot masa lalu |
| `REVOKED` | Persetujuan dicabut | Tidak | Tidak |

**Khusus dokumen yang sudah approved lalu diperbarui:** simpan `approved_version_id` yang masih berlaku dan `pending_version_id` secara terpisah. Jangan mengubah versi approved menjadi pending hanya karena unggahan revisi masuk, kecuali ada alasan untuk mencabut persetujuan lama.

### 8.4 Workflow verifikasi

- Peninjau berdasarkan kategori dokumen atau unit kerja (misalnya Pengadaan/Kepatuhan/Keuangan), dikonfigurasi di master workflow.
- Satu keputusan review melekat pada **versi dokumen**, bukan hanya `vendor_id` atau tab.
- Hasil review wajib memuat siapa, kapan, keputusan, komentar/perbaikan.
- Bila dokumen digunakan di lebih dari satu konteks, tinjauan keaslian dokumen tidak perlu diulang jika versi dan aturan validasinya sama.
- Review dokumen dan **evaluasi kualifikasi tender** adalah dua keputusan berbeda.

---

## 9. Master Kelengkapan dan Master Jenis Dokumen

### 9.1 Mengapa harus dipisah

**Master Kelengkapan** menjawab: *apa yang wajib dipenuhi, untuk siapa, kapan, berapa jumlah/periode, dan bagaimana menilainya?*  
**Master Jenis Dokumen** menjawab: *jenis file/bukti apa yang dapat diunggah dan metadata apa yang dibutuhkan?*

Contoh:

- Requirement `TAX_LAST_3_MONTHS`: tiga periode bulanan untuk badan usaha; menerima satu atau lebih jenis dokumen pajak yang dipilih administrator.
- Jenis dokumen `SPT_TAHUNAN`: dokumen tahunan; **tidak** otomatis memetakan ke `TAX_LAST_3_MONTHS`.
- Jenis dokumen `KTP`: dipakai oleh `IDENTITY_KTP_INDIVIDUAL` saat onboarding; mungkin juga oleh persyaratan khusus lainnya dengan aturan terpisah.
- Jenis dokumen `SERTIFIKAT_PROFESI`: opsional di onboarding, tetapi dapat diwajibkan untuk tender jasa tertentu.

### 9.2 Skema master kelengkapan (`requirement_master`)

| Field | Tipe konsep | Penjelasan |
|---|---|---|
| `id`, `code`, `name` | Identifier | Kode stabil dan unik |
| `category` | Enum/reference | Identitas, Legalitas, Pajak, Keuangan, dsb. |
| `completion_mode` | Enum | `field_group`, `document`, `document_types`, `record_minimum`, `periodic_document`, `declaration` |
| `default_stage` | Enum | Fase utama |
| `default_required` | Boolean/enum | Default sebelum dievaluasi rule |
| `default_critical` | Boolean | Kritikal atau tidak |
| `default_review_required` | Boolean | Perlu peninjauan |
| `validity_mode` | Enum | None, expires_at, period, custom |
| `sort_order`, `is_active` | Metadata | Urutan dan status master |
| `version`, `effective_from`, `effective_to` | Metadata | Riwayat aturan |

**Jangan menaruh aturan `is_required=true` sebagai sifat mutlak jenis dokumen.** Wajib/opsional bergantung tipe vendor, fase, dan konteks.

### 9.3 Master Jenis Dokumen (`document_type_master`)

| Field | Kegunaan |
|---|---|
| `id`, `code`, `name` | Identitas jenis dokumen |
| `category` | Legalitas, identitas, sertifikasi, pajak, keuangan, dll. |
| `entity_scope` | `individual`, `business`, `both`, atau scope khusus |
| `period_type` | `none`, `monthly`, `annual`, `custom` |
| `number_required` | Memerlukan nomor dokumen |
| `issuer_required` | Memerlukan penerbit/instansi |
| `issue_date_required` | Memerlukan tanggal terbit |
| `expiry_policy` | `none`, `optional`, `required`, `period_based` |
| `file_required` | Wajib lampiran fisik/elektronik |
| `allowed_mime_types` | PDF/JPG/PNG dan lain-lain |
| `max_file_size` | Batas berkas |
| `allow_multiple_active` | Boleh beberapa dokumen aktif sejenis |
| `sensitivity` | `normal`, `confidential`, `highly_sensitive` |
| `is_active`, `version` | Status & versi master |

### 9.4 Mapping requirement ke jenis dokumen (`requirement_document_type`)

| Field | Kegunaan |
|---|---|
| `requirement_id` | Kelengkapan yang dapat dipenuhi |
| `document_type_id` | Jenis dokumen yang diterima |
| `acceptance_mode` | `ANY_OF`, `ALL_OF`, `ONE_PER_PERIOD`, dll. |
| `minimum_count` | Jika memerlukan jumlah tertentu |
| `is_primary` | Jenis yang diutamakan |
| `additional_conditions` | Rule khusus bila dibutuhkan |

Contoh: requirement `AKTA_PENDIRIAN` menerima `AKTA_PENDIRIAN`, **bukan semua dokumen dalam kategori Akta**. Requirement `LEGAL_AHU` menerima jenis bukti pengesahan/pendaftaran yang sesuai bentuk hukum.

### 9.5 Rule applicability (`requirement_rule`)

| Field | Kegunaan |
|---|---|
| `requirement_id` | Target requirement |
| `vendor_type` | Individual/business/any |
| `legal_form` | Bentuk hukum tertentu/any |
| `stage` | Onboarding, tender, pre_payment, dll. |
| `category_id` / `kbli_code` | Filter opsional untuk izin/sertifikasi khusus |
| `required_level` | Required/Optional/NotApplicable |
| `is_critical` | Override kritikal |
| `required_period_count` | Contoh 3 |
| `period_policy_id` | Cara menghitung jendela periode |
| `minimum_valid_records` | Jika berupa record set |
| `review_policy_id` | Siapa yang memverifikasi |
| `priority` | Resolusi konflik rule |
| `valid_from`, `valid_until` | Masa efektif |
| `rule_version` | Jejak perubahan |

**Aturan konflik:** gunakan prioritas eksplisit; resolusi paling spesifik menang, atau tolak konfigurasi ambigu saat dipublikasikan. Jangan biarkan dua rule aktif saling bertentangan tanpa peringatan.

### 9.6 Contoh konfigurasi

```json
{
  "requirement_code": "FINANCIAL_LAST_3_MONTHS",
  "category": "financial",
  "completion_mode": "periodic_document",
  "stage": "onboarding",
  "rules": [
    {
      "vendor_type": "business",
      "required_level": "required",
      "required_period_count": 3,
      "period_policy": "LAST_3_ELIGIBLE_CLOSED_MONTHS",
      "review_required": true
    },
    {
      "vendor_type": "individual",
      "required_level": "optional",
      "review_required": false
    }
  ],
  "accepted_document_types": ["MONTHLY_FINANCIAL_REPORT"]
}
```

Contoh tersebut menggunakan kode yang bersifat usulan. Jenis laporan bulanan final tetap perlu diputuskan oleh pemilik proses.

### 9.7 Katalog dokumen awal (seed data)

| Kode (usulan) | Nama jenis dokumen | Kategori | Periode | Pemakaian |
|---|---|---|---|---|
| `KTP` | Kartu Tanda Penduduk | Identity | None | Onboarding perseorangan |
| `NIB` | Nomor Induk Berusaha | Business legal | None | Onboarding badan usaha |
| `AKTA_PENDIRIAN` | Akta Pendirian | Legal | None | Onboarding badan usaha |
| `AKTA_PERUBAHAN` | Akta Perubahan | Legal | None | Kondisional |
| `LEGAL_APPROVAL` | Pengesahan/Pendaftaran | Legal | None | Kondisional menurut bentuk hukum |
| `MONTHLY_TAX_REPORT` | Bukti/Laporan Pajak Bulanan | Tax | Monthly | Pajak 3 bulan, jika sesuai kebijakan |
| `ANNUAL_TAX_RETURN` | SPT Tahunan | Tax | Annual | Persyaratan berbeda |
| `MONTHLY_FINANCIAL_REPORT` | Laporan Keuangan Bulanan | Finance | Monthly | Keuangan 3 bulan |
| `ANNUAL_FINANCIAL_REPORT` | Laporan Keuangan Tahunan | Finance | Annual | Persyaratan lain/tender |
| `SECTOR_LICENSE` | Izin Sektoral | License | Custom | Opsional / tender |
| `COMPANY_CERTIFICATION` | Sertifikasi Perusahaan | Certification | Custom | Opsional / tender |
| `PERSONAL_CERTIFICATION` | Sertifikasi Profesi Individu | Certification | Custom | Opsional / tender |
| `BANK_ACCOUNT_PROOF` | Bukti Rekening | Payment | None | Pre-payment |
| `EXPERIENCE_PROOF` | Bukti Pengalaman | Experience | None | Tender |

---

## 10. Model database logis

Berikut **rancangan entitas**, bukan DDL final. Nama tabel dapat disesuaikan dengan pola proyek yang sudah ada.

### 10.1 Daftar entitas

| Entitas | Fungsi utama |
|---|---|
| `vendors` | Profil inti vendor; `vendor_type`, `legal_form`, status |
| `vendor_identities` | Detail identitas hukum/pajak |
| `vendor_contacts` | PIC dan kanal kontak |
| `vendor_addresses` | Alamat utama dan tambahan |
| `vendor_kbli` | Daftar KBLI badan usaha terkait NIB |
| `vendor_management` | Pengurus/jabatan/otorisasi |
| `vendor_bank_accounts` | Rekening dan status verifikasi |
| `vendor_experiences` | Riwayat pengalaman |
| `requirement_master` | Katalog kebutuhan kelengkapan |
| `requirement_rules` | Aturan berlaku per tipe/fase/bentuk hukum |
| `document_type_master` | Katalog jenis dokumen |
| `requirement_document_types` | Jenis dokumen yang diterima per kebutuhan |
| `vendor_requirement_instances` | Hasil rule yang berlaku untuk suatu vendor pada versi/fase tertentu |
| `vendor_documents` | Entitas dokumen logical dengan vendor, type, periode |
| `vendor_document_versions` | Setiap unggahan/revisi file & metadata |
| `document_reviews` | Keputusan per versi dokumen |
| `vendor_submission_batches` | Snapshot pengajuan onboarding/refresh |
| `vendor_requirement_evaluations` | Hasil evaluasi setiap unit saat snapshot |
| `tender_requirements` | Persyaratan dalam paket/tender |
| `tender_vendor_evidence` | Bukti yang dipilih/upload saat tender |
| `audit_logs` | Rekam perubahan dan tindakan |

### 10.2 Relasi inti

```mermaid
flowchart TD
    V[Vendor] --> VI[Identitas & Profil]
    V --> VD[Dokumen Vendor]
    VD --> VV[Versi Dokumen]
    VV --> DR[Review Dokumen]
    RM[Master Kelengkapan] --> RR[Aturan Kewajiban]
    RM --> RDT[Mapping Jenis Dokumen]
    DT[Master Jenis Dokumen] --> RDT
    DT --> VD
    V --> VRI[Requirement Instance Vendor]
    RR --> VRI
    RM --> VRI
    VRI --> EV[Evaluasi Kelengkapan]
    VD --> EV
    TR[Persyaratan Tender] --> TE[Bukti Vendor pada Tender]
    VD --> TE
    VV --> TE
```

### 10.3 Kunci dan constraint penting

1. `vendors.code` harus unik.
2. `document_type_master.code` harus unik dan stabil.
3. `vendor_documents`: jangan menyatukan `document_type_id` dengan `requirement_id`; satu jenis dokumen dapat digunakan dalam beberapa konteks.
4. Untuk dokumen bulanan, gunakan kunci logis `vendor_id + document_type_id + period_key + logical_document_group` jika perlu, lalu riwayat berkas disimpan dalam `vendor_document_versions`.
5. Hindari `UNIQUE(vendor_id, document_type_id, period_key)` bila ada skenario beberapa dokumen sah sejenis untuk satu periode; gunakan aturan duplikasi pada level pemenuhan requirement.
6. `document_reviews.document_version_id` harus menunjukkan **versi** yang benar-benar diperiksa.
7. `approved_version_id` dan `pending_version_id` boleh terpisah.
8. `tender_vendor_evidence` menyimpan `document_version_id` yang dipakai pada saat pengajuan, agar hasil tender tidak berubah ketika profil vendor diperbarui.
9. Aturan yang pernah digunakan dalam pengajuan harus punya `rule_version` / snapshot yang bisa ditelusuri.
10. `effective_from/effective_to` dibutuhkan untuk perubahan persyaratan sepanjang waktu.

### 10.4 Pola penyimpanan file

- File asli di object storage/private storage, bukan URL publik.
- Di database simpan pointer/path, checksum SHA-256, MIME hasil inspeksi, ukuran, nama asli, metadata upload, dan versi.
- Jangan mengandalkan ekstensi filename saja.
- Audit setiap pembacaan/unduhan data sensitif bila kebijakan mewajibkan.
- Penghapusan mengikuti jadwal retensi; hindari hard-delete pada dokumen yang telah menjadi bukti pengajuan.

---

## 11. Integrasi profil dan persyaratan tender

### 11.1 Satu sumber dokumen, dua konteks penilaian

**Sumber:**

- `PROFILE`: dokumen telah tersedia di profil vendor.
- `TENDER_UPLOAD`: vendor mengunggah dari formulir pemenuhan persyaratan tender.

**Perilaku yang direkomendasikan:**

1. Ketika pengadaan menetapkan persyaratan tender, pilih **Master Kelengkapan/Jenis Dokumen** yang relevan.
2. Sistem mencari dokumen vendor yang memenuhi jenis, periode, masa berlaku, dan status yang ditetapkan.
3. Bila tersedia versi approved yang cocok, tawarkan **“Gunakan dari Profil”**.
4. Bila tidak tersedia, tawarkan **“Unggah Dokumen”** dari tender.
5. Dokumen yang diunggah dari tender juga tercatat sebagai dokumen profil vendor, dengan sumber `TENDER_UPLOAD` dan hak akses yang sesuai.
6. Peninjauan validitas dokumen dilakukan satu kali untuk satu versi/ruang lingkup review, lalu hasilnya tersedia di profil dan konteks lain.
7. Kualifikasi vendor pada tender tetap dievaluasi secara terpisah (misalnya kesesuaian pengalaman, kapasitas, atau pembuktian kriteria).

### 11.2 Kasus dokumen belum ada di profil

**Skenario:** vendor sudah aktif menurut kebijakan minimum, belum memiliki sertifikat yang diwajibkan pada tender tertentu.

```text
Vendor membuka tender
  -> Persyaratan sertifikat terdeteksi kosong
  -> Vendor mengunggah sertifikat di halaman tender
  -> Sistem menambahkan dokumen ke profil (sumber = tender)
  -> Review dokumen dibuat untuk unit yang berwenang
  -> Hasil review versi tersebut tercermin di profil dan tender
  -> Tender melakukan evaluasi kualifikasi spesifik secara terpisah
```

Jika dokumen ditolak, vendor harus memperbaiki versi yang sama secara logis melalui revisi baru; jangan membuat dua salinan tak terhubung di profil dan tender.

### 11.3 Ketika dokumen profil diperbarui setelah dipakai tender

- Tender yang sudah diajukan tetap menunjuk **versi dokumen yang dikirim saat itu**.
- Unggahan baru menjadi kandidat untuk tender berikutnya atau perbaikan yang memang diizinkan oleh alur tender.
- Jangan otomatis menukar berkas tender yang sudah dikunci/evaluasi.
- Jika versi lama dicabut karena tidak valid/fraud, buat mekanisme penandaan dan eskalasi ke tender yang terdampak, bukan perubahan historis diam-diam.

### 11.4 Jenis pemenuhan persyaratan tender

| Jenis | Sumber yang diterima |
|---|---|
| `PROFILE_FIELD` | Nilai profil yang sudah diverifikasi / snapshot |
| `PROFILE_DOCUMENT` | Versi dokumen vendor |
| `TENDER_UPLOAD` | Unggahan baru yang juga didaftarkan ke profil |
| `DECLARATION` | Pernyataan khusus pengadaan |
| `MANUAL_INPUT` | Data spesifik tender (mis. pengalaman terkait paket) |

---

## 12. Rekomendasi UX

### 12.1 Struktur tab perseorangan

1. Identitas & KTP **(wajib)**.
2. Izin/Sertifikasi *(opsional)*.
3. Pajak *(opsional)*.
4. Keuangan *(opsional)*.
5. PIC *(wajib; bisa ambil dari diri sendiri)*.
6. Alamat *(wajib)*.
7. Pembayaran *(opsional onboarding)*.
8. Pengalaman *(opsional onboarding)*.
9. Ringkasan & Ajukan Verifikasi.

**Tidak menampilkan:** NIB, KBLI, Akta, Manajerial.

### 12.2 Struktur tab badan usaha

1. Identitas **(wajib)**.
2. NIB & KBLI **(wajib)**.
3. Akta & Legalitas **(wajib)**.
4. Izin/Sertifikasi *(opsional)*.
5. Manajerial **(wajib)**.
6. Pajak 3 bulan **(wajib)**.
7. Keuangan 3 bulan **(wajib)**.
8. PIC **(wajib)**.
9. Alamat **(wajib)**.
10. Pembayaran *(opsional onboarding)*.
11. Pengalaman *(opsional onboarding)*.
12. Ringkasan & Ajukan Verifikasi.

### 12.3 Panel kelengkapan kanan

Tampilkan minimal:

```text
Kelengkapan onboarding    11/13  | 85%
Terverifikasi               9/13  | 69%

Belum lengkap:
- Pajak Agustus 2026
- Keuangan September 2026

Menunggu tinjauan:
- Akta Pendirian
- NIB

Dokumen opsional:
- Sertifikasi perusahaan (belum diisi, tidak mengurangi persen)
```

Angka di atas sekadar ilustrasi.

- Setiap tab menampilkan badge **Wajib**, **Opsional**, **Tidak Berlaku**, **Belum Lengkap**, **Menunggu Review**, **Disetujui**, atau **Perlu Revisi** secara kontekstual; jangan badge berlebihan.
- Klik item kekurangan membawa vendor ke field/periode/dokumen yang tepat.
- Hindari pesan “0/1 Identitas” tanpa rincian field wajib yang kosong.
- Periode pajak/keuangan tampil sebagai baris `Juli`, `Agustus`, `September`, bukan sekadar tombol “Tambah Laporan” tanpa pengelompokan.
- Di samping setiap dokumen tampil versi, tanggal unggah, reviewer, status, dan tindakan perbaikan sesuai izin.

### 12.4 Konsekuensi pada draft

- Vendor bisa melewati tab opsional.
- Vendor bisa menyimpan parsial tanpa memalsukan kelengkapan.
- Saat menekan Ajukan Verifikasi, sistem menampilkan **ringkasan kekurangan yang benar-benar wajib**.
- Jika ada tab wajib belum lengkap, tampilkan daftar field/slot yang belum terpenuhi dan alasan, bukan pesan generik.

---

## 13. Peran dan akses

| Peran | Hak yang disarankan |
|---|---|
| Vendor | Ubah profil sendiri, unggah, ajukan, lihat status & komentar |
| Pengadaan | Lihat data sesuai kewenangan, verifikasi dokumen yang ditugaskan, aktivasi sesuai workflow |
| Kepatuhan/Legal | Review dokumen legal, identitas, pernyataan kepatuhan sesuai konfigurasi |
| Keuangan/Pajak | Review laporan pajak/keuangan atau rekening bila diberi tugas |
| Admin master | Kelola jenis dokumen, persyaratan, mapping, rule, versi kebijakan |
| Auditor | Akses read-only terhadap histori, versi, jejak persetujuan |

**Prinsip:** peninjau dokumen sensitif hanya melihat yang relevan dengan tugasnya; tidak semua staf pengadaan harus bisa mengunduh KTP atau dokumen finansial tanpa pembatasan.

### Keamanan dan tata kelola data

- KTP/NIK dan data bank merupakan data pribadi/sensitif secara operasional: batasi akses, mask sebagian nomor di tampilan umum, enkripsi *at rest* dan *in transit*.
- Gunakan signed URL jangka pendek untuk unduh, validasi jenis file, antivirus/malware scan bila tersedia.
- Jangan menyimpan file dengan nama asli sebagai path publik.
- Catat `actor`, `timestamp`, `before/after`, `reason`, dan identitas versi pada audit log.
- Terapkan retensi dan penghapusan sesuai kebijakan perusahaan dan hukum perlindungan data yang berlaku.
- Dokumen finansial dapat mengandung rahasia dagang; review dan ekspor perlu kontrol akses ketat.

---

## 14. API dan service (usulan kontrak)

Berikut contoh endpoint, **bukan** kewajiban URL tertentu:

| Method + endpoint | Fungsi |
|---|---|
| `GET /vendors/{id}/requirements?stage=onboarding` | Daftar requirement hasil evaluasi rule |
| `GET /vendors/{id}/completion?stage=onboarding` | Persentase, slot, kekurangan, status verifikasi |
| `PATCH /vendors/{id}/profile` | Update field non-dokumen |
| `POST /vendors/{id}/documents` | Buat dokumen logical / unggah versi pertama |
| `POST /vendor-documents/{id}/versions` | Unggah revisi dokumen |
| `POST /vendors/{id}/submissions` | Ajukan verifikasi snapshot |
| `POST /document-versions/{id}/reviews` | Putusan review |
| `GET /tenders/{id}/requirements` | Master persyaratan tender |
| `POST /tenders/{id}/vendors/{vendorId}/evidence` | Pilih profil atau unggah untuk tender |
| `GET /vendors/{id}/requirement-history` | Histori evaluasi dan versi aturan |

**Prinsip implementasi:** front-end **tidak menghitung skor otoritatif sendiri**. Backend mengevaluasi aturan dan mengembalikan breakdown yang sama untuk UI, submit, dan aktivasi. UI boleh menghitung *preview* sementara, tetapi keputusan final hanya server.

### Contoh respons kelengkapan

```json
{
  "vendor_id": 1001,
  "vendor_type": "business",
  "stage": "onboarding",
  "requirement_policy_version": 3,
  "total_required_units": 13,
  "completed_units": 11,
  "approved_units": 9,
  "completion_percentage": 85,
  "verified_percentage": 69,
  "critical_requirements_approved": false,
  "can_submit_for_review": false,
  "can_activate": false,
  "missing_units": [
    { "code": "TAX_LAST_3_MONTHS", "period": "2026-08" },
    { "code": "FINANCIAL_LAST_3_MONTHS", "period": "2026-09" }
  ]
}
```

**Catatan:** `can_submit_for_review=false` pada ilustrasi ini bergantung policy submit yang ditetapkan, bukan semata karena skornya 85%. Tidak boleh memaksakan contoh respons sebagai ketentuan bisnis final.

---

## 15. Migrasi dari sistem yang ada

### 15.1 Tahapan aman

1. **Inventarisasi** tabel/form/controller/validator yang ada dan identifikasi semua aturan wajib yang ter-*hard-code*.
2. **Backup** database, dokumen, dan konfigurasi saat ini.
3. Buat `document_type_master` dan `requirement_master`, lalu isi katalog awal.
4. **Mapping** data lama ke kode requirement baru (KTP, NIB, Akta, Izin, Pajak, Keuangan, dsb.).
5. Tambahkan metadata periode `YYYY-MM` pada laporan yang sudah ada; **jangan mengarang periode** dari tanggal upload.
6. Lakukan *data quality check* untuk laporan tanpa periode, dokumen tidak memiliki file, NIB tanpa KBLI, Akta yang tidak memiliki jenis, PIC kosong, alamat tidak lengkap.
7. Buat `vendor_document_versions` dari dokumen lama dengan penanda `legacy_import`, simpan asal data.
8. Migrasikan review lama bila ada, dengan status dan sumber bukti yang jelas; jangan otomatis membuat semuanya `APPROVED`.
9. Evaluasi rule baru dan simpan **snapshot as-is vs to-be** untuk setiap vendor.
10. Jalankan *shadow calculation* (persen lama dan baru berdampingan) sebelum berpindah ke versi baru.
11. Uji beberapa vendor perorangan dan badan usaha dengan variasi data nyata (tanpa membocorkan data sensitif).
12. Aktifkan sistem baru secara bertahap dengan *feature flag* dan rencana rollback.

### 15.2 Perlakuan data lama

| Kasus legacy | Migrasi yang disarankan |
|---|---|
| Izin opsional sudah ada | Pertahankan, tetapi keluarkan dari denominator wajib onboarding |
| Pengalaman kosong | Jangan dianggap gagal onboarding |
| Rekening kosong | Tidak menghambat onboarding; beri status `pre_payment_pending` jika relevan |
| Pajak berisi 3 file tanpa bulan | Tandai `period_missing`, minta klasifikasi periode; jangan klaim 3/3 |
| Keuangan 3 file untuk bulan sama | Hitung 1 periode saja (bila valid) |
| Akta tersimpan tanpa subjenis | Minta klasifikasi jenis akta, jangan otomatis menyatakan pendirian |
| Vendor perseorangan tanpa KTP | Tandai kebutuhan KTP dan gunakan kebijakan transisi |
| Vendor badan usaha tanpa Akta | Tandai gap kritis; tentukan masa transisi jika sebelumnya sudah aktif |
| Review lama tidak punya versi dokumen | Tandai `legacy_review_unversioned`, butuh rekonsiliasi |

### 15.3 Kebijakan transisi vendor aktif

**[KEPUTUSAN TERBUKA]** Apakah vendor yang sudah `ACTIVE` namun tidak memenuhi aturan baru akan langsung dibekukan, diberikan tenggat pemutakhiran, atau grandfathered sementara? Rekomendasi: **jangan langsung nonaktifkan secara massal** tanpa keputusan pemilik proses. Buat status `REVALIDATION_REQUIRED` dan tenggat serta notifikasi resmi jika kebijakan mengizinkan.

---

## 16. Acceptance criteria dan test case

### 16.1 Klasifikasi & kelengkapan

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| AC-01 | Perseorangan baru, belum KTP | Tidak dapat lolos persyaratan kritis onboarding |
| AC-02 | Perseorangan lengkap Identitas + KTP + PIC + Alamat, tanpa izin/pajak/keuangan/rekening/pengalaman | Kelengkapan wajib onboarding dapat mencapai **100%** |
| AC-03 | Perorangan membuka tab Izin | Bisa menambah sertifikat opsional tanpa mengubah denominator wajib |
| AC-04 | Perorangan tidak memiliki NIB | Tidak ada slot NIB/KBLI dan tidak muncul sebagai kekurangan |
| AC-05 | Badan usaha tanpa NIB | Tidak dapat memenuhi persyaratan kritis |
| AC-06 | Badan usaha tanpa Akta Pendirian tetapi ada Akta Perubahan | Requirement Akta Pendirian tetap belum terpenuhi |
| AC-07 | Badan usaha tanpa KBLI | Slot KBLI belum lengkap |
| AC-08 | Vendor tanpa rekening saat onboarding | Tidak gagal hanya karena rekening; pre-payment dapat menuntutnya |
| AC-09 | Vendor tanpa pengalaman | Tidak gagal onboarding |
| AC-10 | Identitas berisi nama saja | Slot identitas tetap 0/1 dan detail field yang kurang ditampilkan |

### 16.2 Laporan bulanan

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| AC-11 | Tiga file Pajak pada Juli yang sama | Hanya satu periode terpenuhi |
| AC-12 | Pajak Juli & Agustus ada, September kosong | Pajak 2/3 |
| AC-13 | Keuangan Juli/Agustus/September valid | Keuangan 3/3 |
| AC-14 | Laporan Juni/Jul/Agustus; window Juli–Sep | Maksimal 2/3 karena September belum ada |
| AC-15 | Dokumen September berstatus `REJECTED` | Tidak memenuhi slot tervalidasi/terverifikasi |
| AC-16 | Bulan berubah; window bergeser | Histori lama tetap, skor current dihitung ulang |
| AC-17 | SPT Tahunan dipilih untuk slot Pajak bulan tertentu tanpa mapping | Ditolak sebagai pemenuhan periodik |

### 16.3 Review, versi, dan tender

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| AC-18 | NIB approved kemudian diunggah revisi | Versi lama tetap ada; versi baru menunggu review |
| AC-19 | NIB approved lama masih berlaku, revisi pending | Kelayakan memakai approved aktif sesuai policy; bukan otomatis dicabut |
| AC-20 | Dokumen approved kedaluwarsa | Tidak dihitung valid untuk requirement yang mensyaratkan masa berlaku |
| AC-21 | Vendor unggah sertifikat dari tender | Tersimpan di profil dengan asal tender, tanpa duplikasi tak terkait |
| AC-22 | Sertifikat tender sudah approved di profil | Boleh memilih versi yang sama jika cocok aturan tender |
| AC-23 | Profil memperbarui dokumen setelah tender terkunci | Versi evidence tender historis tidak berubah |
| AC-24 | Reviewer menolak dokumen | Alasan tercatat dan vendor bisa mengirim revisi |
| AC-25 | Perubahan aturan master | Pengajuan lama tetap bisa ditelusuri pada versi aturan lama |

### 16.4 Validasi tombol

| ID | Skenario | Hasil yang diharapkan |
|---|---|---|
| AC-26 | Vendor menyimpan draft dengan sebagian field kosong | Draft tersimpan, field tidak valid yang terisi diberi umpan balik |
| AC-27 | Vendor klik Selesai dengan tab opsional kosong | Berhasil ke Ringkasan; tanpa pemaksaan 100% semua tab |
| AC-28 | Vendor ajukan verifikasi dengan dokumen kritis belum ada | Ditolak disertai daftar kekurangan spesifik |
| AC-29 | Backend dan panel front-end menampilkan skor | Nilai sesuai dari satu service aturan |
| AC-30 | Tidak ada requirement aktif akibat salah konfigurasi | Ditampilkan N/A/error konfigurasi, **bukan 100%** |

---

## 17. Checklist audit source code / database yang sekarang

Gunakan daftar centang berikut saat membandingkan implementasi.

### 17.1 Registrasi dan identitas

- [ ] `vendor_type` membedakan `individual` dan `business` secara eksplisit.
- [ ] KTP perseorangan memiliki master dokumen dan aturan wajib sendiri.
- [ ] NIB/KBLI tidak berlaku untuk perseorangan pada policy saat ini.
- [ ] NIB dan Akta badan usaha ditetapkan kritis di backend.
- [ ] Bentuk hukum tersedia dan digunakan untuk aturan legalitas/manajerial.
- [ ] NPWP tidak divalidasi hanya sebagai `>=14 digit`.
- [ ] Kode vendor otomatis dan tidak menjadi syarat kelengkapan.
- [ ] Kategori dan bidang usaha yang dihitung juga diwajibkan saat submit.

### 17.2 Tab operasional

- [ ] Izin lainnya/sertifikasi opsional saat onboarding.
- [ ] Pajak perseorangan opsional.
- [ ] Keuangan perseorangan opsional.
- [ ] Pajak badan usaha memerlukan tiga **periode** yang sah.
- [ ] Keuangan badan usaha memerlukan tiga **periode** yang sah.
- [ ] Tab Manajerial hanya berlaku untuk badan usaha.
- [ ] PIC minimal satu valid; individu dapat menggunakan diri sendiri.
- [ ] Alamat lengkap dinilai berdasarkan field wilayah yang disyaratkan.
- [ ] Rekening tidak memblokir onboarding dasar.
- [ ] Pengalaman tidak memblokir onboarding dasar.

### 17.3 Master dan review

- [ ] Ada master jenis dokumen terpisah dari master kelengkapan.
- [ ] Ada mapping requirement ke satu/lebih jenis dokumen.
- [ ] Aturan required/optional/N/A bersifat kontekstual, bukan global.
- [ ] Ada `effective_date` / version rule.
- [ ] Review disimpan per versi dokumen.
- [ ] Dokumen rejected/pending/expired memengaruhi skor yang benar.
- [ ] Versi approved tidak ditimpa oleh unggahan baru.
- [ ] Persentase data, terverifikasi, dan status aktif terpisah.

### 17.4 Tender & historis

- [ ] Syarat tender dapat menunjuk master requirement/dokumen yang sama.
- [ ] Vendor dapat memilih dokumen profil yang memenuhi syarat.
- [ ] Upload di tender dapat memperbarui repositori dokumen profil secara terkontrol.
- [ ] Tidak ada duplikasi peninjauan dokumen identik yang tidak perlu.
- [ ] Tender menyimpan snapshot evidence/version.
- [ ] Keputusan kualifikasi tender terpisah dari approval dokumen profil.
- [ ] Data hasil review dan persentase lama dapat diaudit setelah migrasi.

---

## 18. Matriks perbandingan perubahan (untuk developer)

| Area | As-is | Target to-be | Aksi |
|---|---|---|---|
| Form perseorangan | Sama dengan badan kecuali 3 tab tersembunyi | Aturan requirement spesifik perseorangan, KTP wajib | **Ubah** |
| Form badan usaha | NIB/Akta tampil | NIB/Akta wajib kritis + dokumen pendukung kondisional | **Perketat** |
| Izin lainnya | 1 baris wajib pada tab tampil | Opsional onboarding, master dokumen | **Ubah** |
| Manajerial | 1 baris apa pun | Valid sesuai legal form/role | **Ubah** |
| Pajak perseorangan | 3 slot wajib kelengkapan tab | Opsional | **Kurangi** |
| Keuangan perseorangan | 3 slot wajib kelengkapan tab | Opsional | **Kurangi** |
| Pajak badan usaha | 3 slot | 3 **bulan berbeda**, jenis dokumen dikonfigurasi | **Perjelas** |
| Keuangan badan usaha | 3 slot | 3 **bulan berbeda**, jenis dokumen dikonfigurasi | **Perjelas** |
| PIC | Minimal 1 | Minimal 1 valid; role + primary | **Pertahankan/perbaiki** |
| Alamat | Jalan kantor saja | Alamat utama terstruktur | **Perketat** |
| Pembayaran | 1 rekening wajib di tab | Opsional onboarding; pre-payment | **Ubah** |
| Pengalaman | 1 pengalaman wajib di tab | Opsional onboarding; tender kondisional | **Ubah** |
| Simpan Draft | Mengharuskan identitas inti | Izinkan parsial | **Ubah** |
| Simpan & Lanjutkan | Tab aktif harus lengkap | Simpan + navigasi tanpa memaksa opsional | **Ubah** |
| Selesai | Semua tab tampil lengkap | Ke ringkasan; validasi ketat saat Ajukan | **Ubah** |
| Ajukan Verifikasi | Nama/NPWP/email/telepon/PIC/NIB | Requirement policy + kritikal per jenis | **Ubah** |
| Persentase | Jumlah slot tampil | Hanya slot wajib applicable; data vs approved | **Bangun ulang** |
| Dokumen | Terpisah per tab/baris | Jenis dokumen, versi, status, review | **Bangun/normalisasi** |
| Persyaratan tender | Berpotensi duplikasi dokumen | Mapping reuse, snapshot evidence | **Integrasikan** |

---

## 19. Keputusan terbuka yang wajib disahkan sebelum development

| ID | Pertanyaan keputusan | Pilihan yang layak | Rekomendasi awal |
|---|---|---|---|
| DEC-01 | Ambang Ajukan Verifikasi | 100% wajib / 90% + kritikal / aturan lain | Parametrik; default melalui kebijakan perusahaan |
| DEC-02 | Ambang Aktivasi | 100% approved / 90% approved + kritikal | Parametrik; kritikal harus approved |
| DEC-03 | Pajak badan 3 bulan: jenis bukti apa yang diterima? | SPT Masa, bukti bayar/lapor, dokumen alternatif, dll. | Definisikan per master, review bersama Tax/Finance |
| DEC-04 | Keuangan badan 3 bulan: bentuk laporan minimal? | Satu dokumen bulanan / bundle beberapa laporan | Definisikan secara eksplisit |
| DEC-05 | Apakah Pajak/Keuangan badan ditandai `critical`? | Ya / tidak | Wajib; status critical tergantung policy aktivasi |
| DEC-06 | Aturan periode terakhir berdasarkan tanggal apa? | Bulan selesai / tenggat pajak / lag laporan | `LAST_3_ELIGIBLE_CLOSED_MONTHS` configurable |
| DEC-07 | Syarat pengurus menurut bentuk hukum? | Minimal satu / struktur penuh | Per bentuk hukum |
| DEC-08 | Pengesahan/pendaftaran legalitas mana yang wajib? | Per bentuk hukum | Tabel rule legalitas tersendiri |
| DEC-09 | Rekening diwajibkan kapan? | Aktivasi / sebelum kontrak / sebelum bayar | Sebelum bayar |
| DEC-10 | Apa nasib vendor aktif legacy yang belum memenuhi aturan baru? | Grace period / revalidasi / suspend | Masa transisi terkontrol |
| DEC-11 | Kapan pergantian dokumen approved dinyatakan efektif? | Setelah approval / langsung | Setelah approval |
| DEC-12 | Apakah ada deklarasi integritas wajib onboarding? | Ya / tidak | Pertimbangkan setelah policy compliance final |

---

## 20. Urutan pelaksanaan yang direkomendasikan

### Fase 1 — Koreksi aturan tanpa merombak seluruh UI (P0)

- Tambahkan KTP wajib perseorangan.
- Tegaskan NIB dan Akta wajib badan usaha pada Ajukan Verifikasi.
- Keluarkan Izin, Pembayaran, Pengalaman, serta Pajak/Keuangan perseorangan dari kewajiban onboarding.
- Pastikan Pajak/Keuangan badan dihitung berdasarkan 3 periode unik.
- Konsolidasikan validasi backend Simpan/Selesai/Ajukan.
- Pisahkan indikator kelengkapan dan terverifikasi.

### Fase 2 — Normalisasi master dokumen dan review (P1)

- Buat master jenis dokumen dan mapping persyaratan.
- Perjelas jenis akta dan bukti legalitas terkait.
- Terapkan versi dokumen dan review per versi.
- Tambahkan policy per periode dan bentuk hukum.
- Benahi field identitas, PIC, alamat, dan metadata dokumen.

### Fase 3 — Integrasi tender dan transisi data (P1/P2)

- Sediakan sumber dokumen profil pada persyaratan tender.
- Dukung unggah dari tender yang mengisi profil vendor.
- Simpan snapshot evidence tender dan hasil evaluasi terpisah.
- Migrasi legacy dengan *shadow calculation*, audit, dan feature flag.

### Fase 4 — Tata kelola lanjutan (P2)

- Integrasi workflow verifikasi per unit (Pengadaan/Kepatuhan/Keuangan).
- Monitoring kedaluwarsa, refresh periode bulanan, dan notifikasi.
- Deklarasi kepatuhan, sertifikasi khusus, serta dashboard kelengkapan.
- Laporan audit dan monitoring kualitas data master.

---

## 21. Kriteria selesai (*definition of done*)

Perubahan modul layak dianggap selesai bila:

1. Semua data dari **kedua tipe vendor** memiliki daftar requirement yang tepat dan dapat dijelaskan oleh backend.
2. KTP perseorangan, NIB badan usaha, dan Akta badan usaha benar-benar menjadi syarat onboarding sesuai keputusan.
3. Pajak/Keuangan badan menghitung **tiga periode**, bukan jumlah file.
4. Item opsional tidak bisa secara tidak sengaja memblokir `Selesai` atau `Ajukan Verifikasi`.
5. Profil memperlihatkan perbedaan **kelengkapan data**, **verifikasi**, dan **aktivasi**.
6. Dokumen memiliki **master jenis dokumen, versi, status review, dan riwayat**.
7. Dokumen yang diunggah dari tender dapat ditelusuri sebagai dokumen profil yang sama, tanpa mengubah snapshot tender yang sudah dikunci.
8. Skor dan status di UI sama persis dengan evaluasi server; tidak ada perhitungan paralel yang berbeda.
9. Data legacy tidak hilang, dan hasil perubahan persentase dapat diaudit.
10. Semua acceptance criteria prioritas P0 dan P1 lulus pengujian.

---

## Lampiran A — Daftar persyaratan awal (seed requirement)

| Kode (usulan) | Tahap | Perseorangan | Badan usaha | Mode | Unit |
|---|---|---|---|---|---:|
| `PROFILE_IDENTITY` | Onboarding | Required | Required | `field_group` | 1 |
| `IDENTITY_KTP` | Onboarding | Required + Critical | N/A | `document` | 1 |
| `LEGAL_NIB` | Onboarding | N/A | Required + Critical | `document` | 1 |
| `LEGAL_KBLI` | Onboarding | N/A | Required | `record_minimum` | 1 |
| `LEGAL_AKTA_PENDIRIAN` | Onboarding | N/A | Required + Critical | `document_types` | 1 |
| `LEGAL_APPROVAL` | Onboarding | N/A | Conditional | `document_types` | 0 atau 1+ |
| `BUSINESS_MANAGEMENT` | Onboarding | N/A | Required | `record_minimum` | 1 atau lebih sesuai rule |
| `OTHER_LICENSES` | Onboarding | Optional | Optional | `document_types` | Tidak dihitung |
| `TAX_LAST_3_MONTHS` | Onboarding | Optional | Required | `periodic_document` | 3 bila required |
| `FINANCIAL_LAST_3_MONTHS` | Onboarding | Optional | Required | `periodic_document` | 3 bila required |
| `PRIMARY_PIC` | Onboarding | Required | Required | `record_minimum` | 1 |
| `PRIMARY_ADDRESS` | Onboarding | Required | Required | `field_group` | 1 |
| `BANK_ACCOUNT` | Onboarding | Optional | Optional | `record_minimum` | Tidak dihitung |
| `BANK_ACCOUNT` | Pre-payment | Conditional/Required | Conditional/Required | `record_minimum` | Berdasarkan policy |
| `EXPERIENCE` | Onboarding | Optional | Optional | `record_minimum` | Tidak dihitung |
| `EXPERIENCE` | Tender | Conditional | Conditional | `record_minimum` | Berdasarkan tender |

> **Penutup:** Dokumen ini dengan sengaja membedakan **ketentuan yang telah disepakati** dari **rekomendasi** dan **keputusan terbuka**. Saat membandingkan dengan source code, tandai setiap *gap* dan keputusan terbuka; jangan otomatis mengubah kebijakan yang belum disetujui menjadi aturan wajib baru.
