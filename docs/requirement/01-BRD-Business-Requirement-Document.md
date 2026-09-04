# Business Requirement Document (BRD)
## Sistem E-Procurement

| Info Dokumen | Keterangan |
|---|---|
| Versi | 0.8 (BR-06: Mesin Metode Evaluasi dinamis menggantikan daftar rumus ranking tetap) |
| Tanggal | September 2026 |
| Status | Draft — arah bisnis sudah cukup solid untuk mulai desain arsitektur informasi |
| Referensi | PDF "eProcurement System" (Integra Indonesia); "Dokumentasi & Pemetaan Sistem eProcurement" (KBN + PID + KSEI, termasuk matriks 102 fitur); dokumentasi FW-Integra 2026 (lihat 04-Technical-Specification.md v0.11) |

> **Catatan Technical Spec v0.11**: sejak framework FW-Integra 2026 dikonfirmasi (Vue3/Fastify/Knex/PostgreSQL, modular monolith, RBAC database-driven), kebutuhan bisnis di dokumen ini **tidak berubah** — hanya realisasi teknisnya yang sekarang konkret. Lihat 04-Technical-Specification.md v0.11 dan 05-Stage-Module-Architecture.md v0.8 untuk detail implementasi.
| Author | (diisi) |
| Reviewer | (diisi) |

> **Catatan penting**: Dokumen MD referensi memetakan 3 sistem eProcurement yang pernah dibangun untuk organisasi berbeda, digunakan sebagai **bahan riset pembanding** untuk memastikan sistem baru cukup general — bukan sebagai spesifikasi yang harus direplikasi untuk klien tertentu. Dokumen ini (BRD v0.5) menggantikan pendekatan v0.1/v0.2 yang berbasis pengetahuan umum/PDF marketing, dengan pendekatan berbasis **bukti variasi kebutuhan riil**, lalu menggeneralisasi variasi tersebut menjadi katalog modul plug & play — tanpa mengikat satu pun kapabilitas ke identitas organisasi asal risetnya.

---

## 1. Latar Belakang (Background)

Riset pembanding terhadap beberapa sistem eProcurement yang pernah dibangun menunjukkan bahwa proses pengadaan barang/jasa **berbeda dalam bentuk permukaan, tapi sama dalam kerangka dasar**. Variasi yang ditemukan, sebagai contoh:

- Ada organisasi yang mensyaratkan prakondisi Izin Prinsip & Persetujuan Anggaran sebelum Usulan dibuat; ada yang tidak.
- Ada yang memakai rencana anggaran tahunan (RUP) dengan permintaan dibawa lewat surat/nota dinas, dilengkapi Berita Acara ber-approval tim pemeriksa, dan kontrak diserahkan ke unit Legal terpisah.
- Ada yang memakai rencana anggaran (RKAT), tim pengadaan wajib beranggotakan beberapa peran kontrol, tahap evaluasi yang kaya (RFI → RFP → Proposal/RFQ → Beauty Contest → BAFO → skor matriks penilaian vendor → Penunjukan → Assign PIC → PO/SPK+Termin Pembayaran → Agreement → BAST → Kick Off), dan kontrak dikelola sepenuhnya oleh tim pengadaan sendiri (tanpa handoff ke unit lain).

Semua variasi ini **digeneralisasi menjadi katalog modul konfigurasi** (lihat §3), bukan dipertahankan sebagai jalur terpisah per organisasi.

Masalah bisnis yang ingin diselesaikan sistem baru:

1. **Duplikasi pengembangan** — kebutuhan yang secara struktural sama dibangun berulang sebagai sistem terpisah-pisah, hanya berbeda konfigurasi (jenis rencana anggaran, ada/tidaknya prakondisi, bentuk permintaan, set tahap, komposisi tim, pola penutupan kontrak).
2. **Rigiditas** — proses yang hardcode per organisasi sulit diperluas ke kebutuhan organisasi lain tanpa membangun ulang.
3. **Fitur "tidur"** — kapabilitas bernilai (penilaian kinerja, helpdesk vendor, rekap lanjutan) sering sudah pernah dibangun namun tidak aktif karena keterbatasan arsitektur yang tidak modular, bukan karena tidak dibutuhkan.
4. **Transparansi & tata kelola** — kebutuhan approval berjenjang, jejak audit, dan verifikasi vendor yang ketat muncul konsisten di berbagai konteks organisasi, hanya berbeda tingkat kekakuan — ini digeneralisasi sebagai modul verifikasi & approval yang dapat diatur ketat/longgar per tenant.

Sistem baru dibangun sebagai **satu platform general dengan mesin proses (metode & tahap) yang plug & play**, bukan implementasi terpisah per organisasi — menggunakan framework internal berbasis Node.js, dikembangkan dengan pendekatan **spec-driven development** di Cursor.


---

## 2. Tujuan Bisnis (Business Objectives)

| Kode | Tujuan | Indikator Keberhasilan (KPI) |
|---|---|---|
| BO-01 | Satu platform general dapat melayani berbagai karakteristik proses pengadaan tanpa hardcode per organisasi | Onboarding organisasi baru tidak memerlukan perubahan kode inti, cukup konfigurasi modul |
| BO-02 | Mempercepat siklus pengadaan (procurement cycle time) | Penurunan rata-rata waktu proses Usulan/Permintaan → Kontrak/BAST minimal 30–50% |
| BO-03 | Meningkatkan transparansi & akuntabilitas | 100% transaksi memiliki audit trail lengkap; approval mengikuti jabatan/alur, bukan hardcode nama |
| BO-04 | Mengaktifkan kapabilitas yang selama ini "tidur" di sistem lama (penilaian kinerja, helpdesk) sebagai layanan inti | Modul Penilaian Kinerja & Helpdesk aktif sejak rilis awal, bukan fase belakangan |
| BO-05 | Mendukung berbagai model anggaran/rencana (RUP / RKAT / RKAP CAPEX-OPEX / tanpa rencana) | Jenis rencana dapat dikonfigurasi per tenant tanpa perubahan kode |
| BO-06 | Mendukung berbagai pola penutupan pengadaan (Legal handoff / PO-SPK+Agreement+BAST / SPK sederhana) | Pola penutupan dapat dikonfigurasi per tenant |
| BO-07 | Menyediakan data & laporan real-time untuk manajemen | Dashboard eksekutif & operasional tersedia sejak MVP |
| BO-08 | Multi-tenant / multi-klien ready dengan tingkat konfigurasi mendalam (bukan sekadar branding) | Satu platform, satu basis kode, konfigurasi mesin metode & tahap per klien |

---

## 3. Ruang Lingkup (Scope)

### 3.1 Prinsip Utama: Satu Platform Modular, Semua Kapabilitas Plug & Play

Sistem dirancang sebagai **satu platform eProcurement general** dengan katalog kapabilitas yang seluruhnya bersifat modular — setiap kapabilitas dapat **dipasang atau dilepas per tenant** melalui konfigurasi, tanpa perubahan kode. Tidak ada kapabilitas yang diperlakukan sebagai "khusus satu klien"; yang membedakan hanyalah **status default**:

- **Modul Inti** (3.2) — aktif secara default di semua tenant, karena hampir selalu dibutuhkan.
- **Modul Pluggable** (3.3) — bagian resmi dari katalog produk, non-aktif secara default, diaktifkan sesuai kebutuhan tenant saat onboarding/konfigurasi. Ini mencakup mesin metode & tahap, model verifikasi vendor, pola penutupan kontrak, prakondisi permintaan, dan modul tambahan seperti manajemen inventory atau mitra non-vendor.
- **Kandidat** (3.4) — kapabilitas yang berpotensi berguna tapi belum tervalidasi cukup untuk masuk katalog resmi; backlog riset, bukan komitmen produk.

Prinsip desain: **setiap tenant baru = kombinasi modul yang diaktifkan**, bukan cabang kode atau instalasi terpisah. Menambah tenant dengan kombinasi kapabilitas yang belum pernah dipakai sebelumnya tetap murni kerja konfigurasi, selama modul-modul penyusunnya sudah ada di katalog.

### 3.2 Modul Inti (Default Aktif di Semua Tenant)

- Portal dua sisi (internal + penyedia)
- Identitas organisasi, user, grup, jabatan, workflow approval
- Master metode/tahap/syarat/dokumen/jenis pengadaan (isinya tetap dikonfigurasi bebas per tenant)
- Profil penyedia + verifikasi + blacklist
- Pembentukan **Permintaan/Usulan → Paket**
- Undangan vendor vs apply terbuka
- Publish paket, jadwal tahap, aanwijzing, evaluasi, negosiasi, penetapan pemenang
- Kontrak + termin
- Dashboard, monitoring, rekap pengadaan inti, notifikasi, portal informasi (CMS)
- **Penilaian kinerja vendor** (pasca kontrak)
- **Helpdesk vendor**
- **Serah terima / BAST** sebagai penutup pekerjaan
- PIC paket
- TKDN sebagai atribut opsional (field umum)

### 3.3 Modul Pluggable (Katalog Resmi — Diaktifkan Sesuai Kebutuhan Tenant)

Seluruh kapabilitas berikut adalah **modul produk yang setara**, bukan fitur "titipan" satu organisasi — setiap tenant memilih kombinasi yang sesuai kebijakan pengadaannya masing-masing.

**Perencanaan & prakondisi permintaan:**
- Jenis rencana anggaran (pilih satu atau nonaktifkan): tidak ada / RUP / RKAT / RKAP (CAPEX/OPEX)
- Izin Prinsip & Persetujuan Anggaran sebagai modul on/off, independen satu sama lain
- Bentuk permintaan: form usulan mandiri vs surat/nota dinas tertanam
- Ikatan pagu: ketat / longgar / multiple baris anggaran

**Mesin metode & tahap:**
- Daftar metode pengadaan, label, dan set tahap per metode — didefinisikan bebas per tenant dari katalog tahap standar
- Tahap yang tersedia untuk dirangkai: prakualifikasi, **e-Bidding** (mesin ronde dinamis — dapat dikonfigurasi sebagai dua amplop, RFI/RFP/RFQ/BAFO, atau kombinasi lain), Reverse Auction (Lelang), beauty contest, sanggah, pascakualifikasi, Kick Off Meeting
- **Mesin Metode Evaluasi** — katalog algoritma penentuan pemenang (Harga Terendah, Weighted Scoring termasuk preset QCBS, HEA-TKDN, skor MPV, skor FPPMKL, hasil Reverse Auction, rekomendasi BA pemeriksa), dengan profil bobot/parameter bebas dikonfigurasi per tenant, default terkait metode/jenis pengadaan namun dapat diganti per paket
- Jumlah & label metode pengadaan sepenuhnya bebas dikonfigurasi (2 metode, 3 metode, 5 metode, atau kombinasi lain — tidak ada jumlah "standar")

**Aktor & approval:**
- Unit pelaksana paket: label & struktur bebas dikonfigurasi (Divisi Pengadaan / Tim Pengadaan / unit pelaksana lain)
- Anggota tim kontrol tambahan yang dapat diaktifkan: Tim Pemeriksa (approval BA), anggota tim wajib bersyarat (mis. unit kepatuhan/keuangan otomatis masuk tim bila nilai paket melebihi ambang yang dikonfigurasi)
- Pola penutupan kontrak (pilih salah satu per tenant): handoff ke unit Legal terpisah / kontrak dikelola tim pengadaan sendiri dengan rangkaian Agreement–BAST–PO-SPK / SPK sederhana tanpa tahap tambahan
- Mode approval: in-app saja, atau ditambah approval via tautan publik + OTP
- Komposisi wajib tim pengadaan & ambang nilai (HPS) yang memicu peran tertentu masuk tim — nilai ambang dan daftar peran wajib sepenuhnya dikonfigurasi per tenant, tidak ada nilai default universal

**Penyedia & klasifikasi:**
- Model verifikasi vendor (pilih satu per tenant): verifikasi sederhana satu langkah / verifikasi berjenjang dengan unit kepatuhan + approval / onboarding bertahap multi-tahap
- Klasifikasi tambahan opsional: KBLI, Bidang Usaha, Wilayah Layanan
- Blast vendor (notifikasi massal) on/off
- Daftar "penyedia mampu" terpisah dari status verifikasi utama

**Modul tambahan (dapat dipasang independen dari alur pengadaan utama):**
- **Manajemen Inventory** — jalur permintaan barang/stok internal terpisah dari paket tender, untuk tenant yang butuh mengelola pengadaan operasional kecil di luar proses formal
- **Manajemen Mitra/Customer** — pengelolaan entitas mitra non-vendor, terpisah dari database penyedia tender
- **Jenis pengadaan tambahan** (mis. kategori Investasi) di luar 4 jenis klasik (barang/jasa/konstruksi/konsultan) — daftar jenis sepenuhnya dikonfigurasi
- Integrasi ERP eksternal untuk sinkronisasi data vendor sebagai mitra bisnis
- Integrasi sumber pagu eksternal (impor/sinkron rencana anggaran)
- TTE (tanda tangan elektronik), generate dokumen otomatis dari template, kanal notifikasi tambahan (WhatsApp/push)

### 3.4 Kandidat (Backlog Riset — Belum Masuk Katalog Resmi)

Kapabilitas yang teridentifikasi dari riset tapi belum cukup tervalidasi untuk masuk katalog modul resmi: daftar "penyedia mampu" sebagai modul berdiri sendiri, rekap pengadaan batal, rekap kontrak lumpsum, dashboard analitik harga antar wilayah. Ini masuk backlog eksplorasi, bukan komitmen rilis.

### 3.5 Di Luar Lingkup (Out of Scope)

- Eksekusi pembayaran otomatis (payment gateway) — termin/ToP dicatat sebagai data, bukan eksekusi transfer.
- Aplikasi mobile native (kecuali web responsive).
- Modul non-pengadaan umum (persuratan/eOffice generik, HRIS penuh, SPPD) — kecuali sebagai titik integrasi, bukan dibangun ulang.
- **Integrasi identitas korporat (SSO/direktori pegawai eksternal)** — keputusan produk: tidak dibangun, baik sebagai modul inti maupun modul pluggable. Ini di luar arah produk sebagai platform eProcurement general dengan autentikasi seragam (`fw_users`/JWT) untuk seluruh tenant. Kebutuhan semacam ini, bila muncul, ditangani sebagai proyek integrasi khusus di luar core product — bukan bagian dari katalog modul resmi.

---

## 4. Alur Bisnis Kanonik (Canonical Flow)

Berdasarkan Bagian 4.3 dokumen referensi, alur kanonik produk baru — **setiap kotak dapat dimatikan/dikonfigurasi per tenant**:

```
Rencana (tidak ada / RUP / RKAT / RKAP)
        ↓
Prakondisi: Izin Prinsip & Persetujuan Anggaran (on/off)
        ↓
Permintaan / Usulan (form mandiri ATAU surat tertanam)
        ↓
Approval berjenjang (in-app dan/atau tautan publik + OTP)
        ↓
Paket / Kegiatan (dengan Tim Pengadaan sesuai komposisi tenant)
        ↓
Pelaksanaan Tahap (mesin metode & tahap: undangan/apply, prakualifikasi,
   aanwijzing, e-Bidding [ronde dinamis], Reverse Auction, evaluasi, beauty contest, negosiasi)
        ↓
Penetapan Pemenang (berdasar profil Mesin Metode Evaluasi yang terpasang: Harga Terendah / Weighted Scoring / HEA-TKDN / MPV / FPPMKL / BA pemeriksa)
        ↓
Kontrak / Legal-atau-BAST (pola: handoff Legal / PO-SPK+Agreement+BAST / SPK sederhana)
        ↓
Penilaian Kinerja Vendor
```

---

## 5. Stakeholder & Aktor Bisnis

Daftar aktor generik yang didukung platform. Semua aktor bersifat **konfigurasi peran/grup**, bukan struktur tetap — tenant dapat menonaktifkan aktor yang tidak relevan bagi kebijakan pengadaannya (mis. tenant yang tidak memakai prakondisi tidak perlu mengaktifkan Approver Prakondisi; tenant yang tidak memakai pola handoff Legal tidak perlu mengaktifkan aktor Legal).

| Aktor Generik | Peran dalam Bisnis | Sifat |
|---|---|---|
| Admin Sistem | Mengelola user, grup, hak akses, konfigurasi modul | Inti |
| Unit Pemohon / Pengusul | Menyusun rencana (bila dipakai) & mengajukan permintaan/usulan | Inti |
| Approver Prakondisi | Menyetujui izin prinsip/persetujuan anggaran (bila modul prakondisi diaktifkan) | Pluggable |
| Approver Rencana | Menyetujui rencana anggaran tahunan (bila modul rencana jenis tertentu diaktifkan) | Pluggable |
| Unit Pelaksana Paket / Tim Pengadaan | Membentuk & menjalankan paket, mengelola tahap, evaluasi, negosiasi, penetapan | Inti |
| Anggota Tim Kontrol Tambahan | Anggota wajib bersyarat dalam tim pengadaan untuk kontrol tambahan (nama peran & syarat keanggotaan dikonfigurasi per tenant) | Pluggable |
| Tim Pemeriksa | Menyetujui Berita Acara (evaluasi/negosiasi) sebagai kontrol independen | Pluggable |
| Legal | Mengelola kontrak setelah handoff dari tim pengadaan (hanya bila pola penutupan "handoff Legal" diaktifkan) | Pluggable |
| PIC Paket | Ditugaskan menjalankan paket, dengan/tanpa approval penugasan | Inti |
| Vendor/Penyedia | Registrasi, kualifikasi, ikut paket, unggah dokumen, helpdesk | Inti |
| Pemeriksa BAST | Menyetujui/menolak serah terima pekerjaan (hanya bila pola penutupan memakai BAST) | Pluggable |
| Executive/Manajemen | Memonitor kinerja pengadaan via dashboard | Inti |
| Customer/Mitra (non-vendor) | Mengelola entitas mitra non-vendor (hanya bila modul Manajemen Mitra diaktifkan) | Pluggable |
| Publik | Pengunjung portal, calon vendor | Inti |

> **Catatan**: kerangka minimum aktor (Vendor, Unit Pemohon, Approver, Tim Pengadaan, Legal, Admin Master Data, Executive, Admin Sistem) selalu tersedia di platform; peran tambahan (Anggota Tim Kontrol, Tim Pemeriksa, Pemeriksa BAST, Customer) adalah **modul pluggable** yang aktivasinya mengikuti modul terkait di §3.3 — bukan struktur organisasi tetap yang harus diikuti semua tenant.

---

## 6. Kebutuhan Bisnis (Business Requirements) — Direvisi

| Kode | Kebutuhan Bisnis | Prioritas (mengikuti legenda Inti/Konfigurabel) |
|---|---|---|
| BR-01 | Sistem harus mendukung minimal 3 jenis rencana anggaran (RUP/RKAT/RKAP) sebagai konfigurasi, plus opsi "tanpa rencana" | Konfigurabel |
| BR-02 | Sistem harus mendukung prakondisi Izin Prinsip & Persetujuan Anggaran sebagai modul on/off | Konfigurabel |
| BR-03 | Sistem harus mendukung 2 bentuk permintaan: form usulan mandiri dan usulan tertanam dalam surat/nota dinas | Konfigurabel |
| BR-04 | Sistem harus menyediakan mesin metode & tahap pengadaan yang dapat dikonfigurasi (daftar metode, label, set tahap per metode) per tenant | Inti (mesinnya wajib; isinya konfigurabel) |
| BR-05 | Sistem harus menyediakan mesin e-Bidding dengan ronde submission dinamis (jumlah, label, dan tipe ronde bebas dikonfigurasi), mampu merepresentasikan pola dua amplop, RFI/RFP/RFQ/BAFO, atau kombinasi lain tanpa perbedaan kode | Inti (mesinnya; isi ronde Konfigurabel) |
| BR-06 | Sistem harus menyediakan Mesin Metode Evaluasi dinamis (Harga Terendah, Weighted Scoring termasuk preset QCBS, HEA-TKDN, MPV, FPPMKL) dengan default terkait metode/jenis pengadaan, dapat diganti Tim Pengadaan per paket sebelum evaluasi berjalan | Inti (mesinnya; profil formula Konfigurabel) |
| BR-07 | Sistem harus mendukung komposisi tim pengadaan yang dapat dikonfigurasi (termasuk anggota wajib bersyarat, mis. Kepatuhan otomatis masuk bila HPS ≥ ambang tertentu) | Konfigurabel |
| BR-08 | Sistem harus mendukung approval berjenjang in-app dan opsi approval via tautan publik + OTP | Konfigurabel |
| BR-09 | Sistem harus mendukung 3 pola penutupan pengadaan: handoff ke Legal, PO/SPK+Agreement+BAST, atau SPK sederhana | Konfigurabel |
| BR-10 | Sistem harus menyediakan modul **Penilaian Kinerja Vendor** aktif sejak rilis awal (bukan fase belakangan) | Inti |
| BR-11 | Sistem harus menyediakan modul **Helpdesk Vendor** aktif sejak rilis awal | Inti |
| BR-12 | Sistem harus mendukung minimal 2 model verifikasi vendor: DRT sederhana dan verifikasi Kepatuhan berjenjang dengan approval | Konfigurabel |
| BR-13 | Sistem harus mendukung blacklist vendor, dengan opsi blacklist langsung atau blacklist ber-approval | Konfigurabel |
| BR-14 | Sistem harus mencatat seluruh aktivitas dalam audit trail yang immutable | Inti |
| BR-15 | Sistem harus menyediakan dashboard & rekap operasional (pengadaan, vendor, kontrak, PIC/jadwal) sejak MVP | Inti |
| BR-16 | Sistem harus mendukung TKDN sebagai atribut opsional pada paket & penawaran | Inti (field umum, isi opsional) |
| BR-17 | Sistem harus mendukung integrasi TTE sebagai opsi konfigurasi per tenant (bukan wajib) | Konfigurabel |
| BR-18 | Sistem harus menyediakan modul Manajemen Inventory sebagai jalur pengadaan operasional terpisah dari paket tender, dapat diaktifkan/nonaktifkan per tenant | Pluggable |
| BR-19 | ~~Sistem harus mendukung integrasi identitas (SSO Active Directory, HRIS)~~ **Dihapus** — di luar scope produk general; autentikasi seragam via `fw_users`/JWT untuk seluruh tenant | N/A |
| BR-20 | Sistem harus mendukung multi-tenant dengan konfigurasi mesin metode & tahap yang terisolasi per klien | Inti |

---

## 7. Asumsi (Assumptions)

1. Sistem tidak dirancang untuk satu profil organisasi tertentu — seluruh kapabilitas dari riset pembanding digeneralisasi menjadi modul konfigurasi yang setara, tanpa satu pola pun diperlakukan sebagai default "yang lebih benar" dari pola lain.
2. Data volume transaksi produksi sistem-sistem yang diriset tidak dinilai — yang dijadikan acuan adalah **kapasitas fungsional yang mungkin dibutuhkan**, bukan pemakaian aktual satu organisasi.
3. Beberapa detail teknis lanjutan dari hasil riset mungkin tidak lengkap (keterbatasan sumber data saat pemetaan) — bila ditemukan celah informasi saat development, diselesaikan dengan prinsip "buat configurable, jangan asumsikan satu nilai default universal", bukan dengan mengejar klarifikasi ke organisasi sumber riset.
4. Framework Node.js internal mendukung kebutuhan konfigurasi dinamis (mesin metode & tahap, workflow approval) — detail teknis dibahas di Technical Specification.
5. Dokumen ini bersifat living document dan akan direvisi lagi seiring desain arsitektur informasi berkembang.

## 8. Batasan (Constraints)

1. Harus menggunakan framework internal berbasis Node.js.
2. Pengembangan menggunakan Cursor dengan pendekatan spec-driven development.
3. Sistem harus general — setiap kapabilitas yang teridentifikasi dari riset pembanding harus dapat diaktifkan/dinonaktifkan lewat konfigurasi modul, bukan lewat percabangan kode atau instalasi khusus.


## 9. Risiko Bisnis (Business Risks)

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Istilah bisnis tercampur (kegiatan vs paket vs lelang vs procurement request) | Ambiguitas spesifikasi & komunikasi tim development | Susun kamus objek produk tunggal (lihat Technical Spec) sebelum coding |
| Nilai/aturan hasil riset satu konteks organisasi (mis. ambang nilai tertentu, komposisi tim tertentu) diperlakukan sebagai default universal | Sistem menjadi kaku untuk organisasi dengan kebijakan berbeda | Seluruh nilai ambang & aturan komposisi tim dirancang sebagai konfigurasi per tenant, tanpa nilai default yang di-hardcode |
| Kompleksitas mesin metode & tahap yang configurable | Effort development tinggi di awal | Investasi di workflow/stage engine generik akan terbayar untuk onboarding tenant berikutnya |
| Fitur "kandidat" (belum terbukti dibutuhkan luas) ikut dibangun tanpa validasi | Waste development | Prioritaskan Modul Inti & Pluggable dulu; Kandidat masuk backlog terpisah |
| Perbedaan pola penutupan kontrak (handoff unit terpisah vs dikelola sendiri vs sederhana) | Data model kontrak jadi rumit jika tidak diabstraksi dengan baik | Rancang objek "Kontrak" sebagai abstraksi tunggal dengan beberapa varian alur penutupan yang dapat dipilih |

## 10. Kriteria Keberhasilan Proyek (Success Criteria)

- Alur kanonik (Rencana → Prakondisi → Usulan → Paket → Pelaksanaan Tahap → Pemenang → Kontrak/BAST → Penilaian) dapat dijalankan end-to-end dengan **kombinasi modul apa pun** yang diaktifkan tenant.
- Mesin metode & tahap terbukti dapat dikonfigurasi ulang untuk mensimulasikan **variasi kombinasi tahap yang berbeda-beda** tanpa perubahan kode inti.
- Modul Penilaian Kinerja Vendor dan Helpdesk Vendor aktif sejak rilis awal (bukan modul "tidur").
- BRD → PRD → FSD → Technical Spec konsisten dan dapat dijadikan acuan development di Cursor.

---

## 11. Lampiran & Dokumen Terkait

- PRD, FSD, Technical Specification (dokumen pendamping)
- PDF "eProcurement System" — Integra Indonesia (framing produk 6-modul)
- "Dokumentasi & Pemetaan Sistem eProcurement" — riset pembanding 3 sistem eksisting (dipakai sebagai bahan generalisasi katalog modul, termasuk matriks 102 fitur F01–F102; bukan spesifikasi yang direplikasi)

---

### Log Revisi

| Versi | Tanggal | Perubahan | Author |
|---|---|---|---|
| 0.1 | Sept 2026 | Draft awal berbasis pengetahuan umum e-procurement | Claude (AI-assisted) |
| 0.2 | Sept 2026 | Revisi berdasarkan PDF requirement Integra Indonesia (6 modul, 8 aktor) | Claude (AI-assisted) |
| 0.3 | Sept 2026 | Revisi menyeluruh berdasarkan pemetaan 3 sistem eksisting (KBN/PID/KSEI): scope direstrukturisasi sebagai Inti/Konfigurabel/Klien/Kandidat, alur kanonik dengan switch per tenant, aktor diperkaya (KEU, Kepatuhan, Tim Pemeriksa, Legal, dsb.), business requirements direvisi total, prinsip "mesin configurable" ditetapkan sebagai landasan desain | Claude (AI-assisted) |
| 0.4 | Sept 2026 | Ditambahkan referensi ke dokumentasi teknis FW-Integra 2026 (lihat 04-Technical-Specification.md v0.11) | Claude (AI-assisted) |
| 0.5 | Sept 2026 | BR-19 (integrasi SSO/HRIS) dihapus — keputusan produk final: sistem dibangun sebagai eProcurement general, SSO Active Directory & HRIS Sync spesifik klien KSEI tidak dibangun sama sekali (bukan sekadar dinonaktifkan default) | Claude (AI-assisted) |
| 0.6 | Sept 2026 | Dihapus seluruh framing "kebutuhan khusus klien X" (KBN/PID/KSEI) dari badan dokumen — kategori "Klien-Spesifik" dilebur ke "Modul Pluggable" agar semua kapabilitas diperlakukan setara sebagai modul yang dapat dipasang/dilepas per tenant; tabel aktor, latar belakang, asumsi, risiko, dan kriteria keberhasilan ditulis ulang tanpa mengaitkan kapabilitas ke identitas organisasi riset sumber | Claude (AI-assisted) |
| 0.7 | Sept 2026 | BR-05 ditulis ulang: pola dua amplop dan RFI/RFP/RFQ/BAFO tidak lagi disebut sebagai 2 pola tahap terpisah, melainkan **satu mesin e-Bidding dengan ronde dinamis** yang dapat merepresentasikan keduanya (maupun kombinasi lain) lewat konfigurasi, bukan percabangan kode — berdasarkan riset pola "multi-round bidding" platform sourcing multinasional; alur kanonik §4 dan §3.3 diperbarui | Claude (AI-assisted) |
| 0.8 | Sept 2026 | BR-06 ditulis ulang: "rumus ranking/skoring" tetap sebagai daftar tetap diganti **Mesin Metode Evaluasi dinamis**, berdasarkan riset 5 pendekatan evaluasi umum (Harga Terendah/Weighted Scoring/QCBS/Two Envelope/HEA-TKDN) — QCBS terbukti hanya preset bobot Weighted Scoring, Two Envelope terbukti sudah tercakup pola konfigurasi ronde e-Bidding, sehingga tidak menambah kompleksitas baru di scope §3.3 dan alur kanonik §4 | Claude (AI-assisted) |
