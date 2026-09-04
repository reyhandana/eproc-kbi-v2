# Product Requirement Document (PRD)
## Sistem E-Procurement

| Info Dokumen | Keterangan |
|---|---|
| Versi | 0.9 (Mesin Metode Evaluasi dinamis: Harga Terendah/Weighted Scoring/HEA-TKDN/MPV/FPPMKL) |
| Tanggal | September 2026 |
| Status | Draft — turunan dari BRD v0.3 |
| Referensi | 01-BRD... v0.8, PDF Integra Indonesia, "Dokumentasi & Pemetaan Sistem eProcurement" (matriks 102 fitur), dokumentasi FW-Integra 2026 (lihat 04-Technical-Specification.md v0.11) |

---

## 1. Product Vision

> Membangun **satu platform e-procurement general dengan mesin metode & tahap yang plug & play**, di mana setiap kapabilitas proses pengadaan — jenis rencana anggaran, prakondisi, tim kontrol tambahan, mesin evaluasi, pola penutupan kontrak — adalah modul yang dapat dipasang atau dilepas lewat konfigurasi, bukan percabangan kode, sehingga onboarding organisasi baru menjadi latihan konfigurasi, bukan proyek pengembangan ulang.

## 2. Product Goals

1. Menyediakan **stage engine** & **method engine** generik: metode pengadaan dan tahapnya didefinisikan sebagai data (master), bukan hardcode logic.
2. Menyediakan **plan/budget abstraction** tunggal yang mewujud sebagai RUP, RKAT, atau RKAP CAPEX/OPEX sesuai konfigurasi tenant.
3. Menyediakan **approval engine** yang mendukung in-app dan tautan publik + OTP.
4. Mengaktifkan **Penilaian Kinerja Vendor** dan **Helpdesk Vendor** sebagai layanan inti sejak MVP (bukan modul tambahan belakangan, seperti yang terjadi di sistem lama).
5. Menyediakan **objek Kontrak** sebagai abstraksi tunggal yang mendukung 3 pola penutupan: handoff Legal, PO/SPK+Agreement+BAST, atau SPK sederhana.

## 3. Target Pengguna & Persona

Persona mengikuti kerangka aktor generik yang berlaku untuk seluruh platform. Kolom "Sifat" menunjukkan apakah persona ini selalu tersedia (Inti) atau hanya aktif ketika modul terkait dipasang (Pluggable):

| Persona | Deskripsi | Kebutuhan Utama | Sifat |
|---|---|---|---|
| **Admin Sistem** | Mengelola user, grup, hak akses, konfigurasi mesin metode & tahap | Panel konfigurasi yang powerful tanpa perlu kode | Inti |
| **Unit Pemohon / Pengusul** | Menyusun rencana (bila dipakai) & mengajukan permintaan/usulan | Form yang mengikuti bentuk tenant (form mandiri/surat), tracking status | Inti |
| **Approver Prakondisi / Rencana** | Menyetujui izin prinsip, persetujuan anggaran, atau rencana anggaran tahunan | Antrian approval jelas, riwayat keputusan | Pluggable (aktif bila modul Prakondisi/Rencana jenis tertentu dipasang) |
| **Tim Pengadaan / Unit Pelaksana** | Membentuk & menjalankan paket, mengelola tahap, evaluasi, negosiasi, penetapan | Ruang kerja paket per-tahap, tools evaluasi comparison | Inti |
| **Anggota Tim Kontrol** | Anggota wajib tim pengadaan untuk kontrol tambahan (nama peran & syarat keanggotaan dikonfigurasi) | Notifikasi saat ditugaskan ke tim, akses ke dokumen relevan | Pluggable |
| **Tim Pemeriksa** | Menyetujui Berita Acara (klarifikasi/negosiasi/evaluasi) | Antrian approval BA, riwayat | Pluggable |
| **Legal** | Mengelola kontrak setelah handoff dari tim pengadaan | Repository kontrak, opsi kembalikan ke pengadaan | Pluggable (aktif bila pola penutupan "handoff Legal" dipasang) |
| **PIC Paket** | Ditugaskan (dengan/tanpa approval) untuk menjalankan paket | Visibilitas ke paket yang ditugaskan | Inti (opsi approval penugasan bersifat pluggable) |
| **Pemeriksa BAST** | Menyetujui/menolak serah terima pekerjaan | Antrian BAST, checklist verifikasi | Pluggable (aktif bila pola penutupan memakai BAST) |
| **Vendor / Penyedia** | Registrasi, kualifikasi, ikut paket, unggah dokumen, helpdesk | Portal self-service, status real-time, notifikasi | Inti |
| **Executive / Manajemen** | Memonitor kinerja pengadaan via dashboard | Dashboard eksekutif ringkas, drill-down | Inti |
| **Customer/Mitra (opsional)** | Entitas mitra/pelanggan non-vendor | Modul terpisah dari database vendor tender | Pluggable (modul Manajemen Mitra) |
| **Publik** | Pengunjung portal, calon vendor | Informasi tender, registrasi mandiri | Inti |

## 4. Role & Permission Matrix (High-Level)

| Modul/Aksi | Unit Pemohon | Approver Prakondisi | Tim Pengadaan | KEU/Kepatuhan | Tim Pemeriksa | Legal | PIC | Vendor | Executive | Admin Sistem |
|---|---|---|---|---|---|---|---|---|---|---|
| Susun rencana (RUP/RKAT/RKAP) | ✅ | – | – | – | – | – | – | – | – | – |
| Ajukan izin prinsip/anggaran | ✅ | – | – | – | – | – | – | – | – | – |
| Approve prakondisi/rencana | – | ✅ | – | – | – | – | – | – | – | – |
| Buat & submit permintaan/usulan | ✅ | – | – | – | – | – | – | – | – | – |
| Approve permintaan/usulan (in-app/OTP) | – | ✅ | – | ✅ (jika dalam tim) | – | – | – | – | – | – |
| Bentuk paket dari usulan approved | – | – | ✅ | – | – | – | – | – | – | – |
| Kelola tahap paket (undangan, aanwijzing, dst) | – | – | ✅ | – | – | – | – | – | – | – |
| Verifikasi kepatuhan/anggota tim kontrol | – | – | – | ✅ | – | – | – | – | – | – |
| Konfigurasi ronde e-Bidding & filter peserta | – | – | ✅ | – | – | – | – | – | – | – |
| Submit dokumen/harga per ronde e-Bidding | – | – | – | – | – | – | – | ✅ | – | – |
| Evaluasi & skoring (Weighted Scoring/HEA-TKDN/MPV/FPPMKL/BA) | – | – | ✅ | – | ✅ (approve BA) | – | – | – | – | – |
| Pilih/ubah profil metode evaluasi per paket | – | – | ✅ | – | – | – | – | – | – | – |
| Penetapan pemenang | – | – | ✅ (rekomendasi) | – | – | – | – | – | – | – |
| Approve penetapan pemenang | – | ✅ | – | – | – | – | – | – | – | – |
| Assign PIC | – | – | ✅ | – | – | – | – | – | – | – |
| Kelola PO/SPK + ToP | – | – | ✅ | – | – | – | – | – | – | – |
| Serah kontrak ke Legal / kelola Agreement | – | – | ✅ | – | – | ✅ | – | – | – | – |
| Approve BAST | – | – | – | – | – | – | ✅ (Pemeriksa BAST) | – | – | – |
| Kelola master metode/tahap/kriteria | – | – | – | – | – | – | – | – | – | ✅ |
| Kelola user, role, hak akses | – | – | – | – | – | – | – | – | – | ✅ |
| Lihat dashboard operasional | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ (terbatas) | ✅ | ✅ |
| Lihat dashboard eksekutif | – | – | – | – | – | – | – | – | ✅ | ✅ |

## 5. Modul Produk

Struktur produk menggabungkan **framing 6-modul PDF Integra** (untuk komunikasi produk) dengan **mesin configurable** yang tervalidasi lewat riset pembanding beberapa sistem eProcurement (untuk desain sesungguhnya).

### 5.1 Vendor Management
- Registrasi mandiri vendor (perusahaan/perorangan)
- Profil kualifikasi: identitas, NIB, izin, akta, pengurus, rekening bank, KBLI
- Kompetensi (pengalaman, tenaga ahli, peralatan), laporan pajak/keuangan, sertifikat
- **Model verifikasi (pilih salah satu per tenant, configurable)**: verifikasi sederhana satu langkah; verifikasi berjenjang dengan unit kepatuhan + approval; atau onboarding bertahap multi-tahap
- Blacklist — langsung atau ber-approval (configurable)
- Klasifikasi tambahan opsional: KBLI, Bidang Usaha, Wilayah Layanan
- **Penilaian Kinerja Vendor** (indikator berbobot, predikat) — **Inti**, aktif sejak MVP
- **Helpdesk Vendor** (tiket, tindak lanjut, rekap) — **Inti**, aktif sejak MVP
- Blast vendor (notifikasi massal) — configurable
- Vendor Participation History (log korespondensi & partisipasi) — configurable
- Dashboard & portal vendor (beranda, status, agenda)

### 5.2 Perencanaan & Prakondisi (Plan & Precondition Engine)
- **Plan abstraction**: tidak ada rencana / RUP / RKAT / RKAP (CAPEX+OPEX) — satu abstraksi bisnis, tiga wujud konfigurasi
- Approval rencana (mis. RUP) bila dipakai
- **Izin Prinsip** & **Persetujuan Anggaran** sebagai modul on/off, dengan approval direksi/pejabat alur
- Sinkronisasi/impor sumber pagu eksternal (E-RKAP, unggahan RKAT)
- Ikatan permintaan/usulan ke sisa pagu — ketat, longgar, atau multiple baris anggaran

### 5.3 Procurement Requisition (Permintaan/Usulan)
- **Bentuk permintaan configurable**: form usulan mandiri vs surat/nota dinas tertanam
- Field: unit pemohon, PIC, rencana/anggaran terkait & termin, metode & jenis pengadaan diusulkan, latar belakang/ruang lingkup, dokumen, TKDN
- **Susun tim pengadaan** (bila diaktifkan): anggota wajib bersyarat (mis. Kepatuhan otomatis masuk bila HPS ≥ ambang)
- Untuk metode penunjukan langsung/terbatas: justifikasi, "penunjukan ke", potensi kenaikan harga
- Approval berjenjang — in-app dan/atau tautan publik + OTP
- Notifikasi & reminder, monitoring status, audit trail
- Integrasi TTE (opsional)

### 5.4 Procurement Management (Paket & Mesin Tahap)
- Pembentukan paket dari permintaan/usulan yang disetujui
- **Method Engine**: daftar metode, label, dan set tahap per metode — didefinisikan sebagai master data per tenant
- **Stage Engine** dengan katalog tahap yang dapat dirangkai:
  - Prakualifikasi (dengan passing grade & bobot aspek)
  - Aanwijzing (jadwal, presensi, berita acara)
  - **e-Bidding** — mesin ronde dinamis untuk submission vendor; jumlah, label, dan tipe ronde (informasi/dokumen/harga/final) bebas dikonfigurasi per paket, sehingga satu mesin yang sama dapat merepresentasikan pola "dua amplop" (2 ronde: dokumen lalu harga) maupun pola "RFI-RFP-RFQ-BAFO" (4 ronde) tanpa perbedaan kode — lihat detail di 5.5
  - **Reverse Auction (Lelang)** — kompetisi harga real-time menurun, terpisah dari e-Bidding karena mekanismenya berbeda (live bidding vs ronde berjadwal)
  - Beauty Contest (presentasi/demo + presensi)
  - Evaluasi teknis, evaluasi biaya, koreksi aritmatik
  - Pascakualifikasi
  - **Mesin Metode Evaluasi (Dynamic Evaluation Formula Engine)** — katalog formula perhitungan pemenang yang dapat dikonfigurasi: Harga Terendah, Weighted Scoring (termasuk preset QCBS via bobot kualitas besar), HEA-TKDN (preferensi produk dalam negeri), MPV, FPPMKL, hasil Reverse Auction, rekomendasi BA Pemeriksa. Setiap **profil metode evaluasi** dapat punya default terkait metode pengadaan atau jenis pengadaan, namun tetap dapat diganti Tim Pengadaan per paket sebelum evaluasi berjalan — lihat detail di 5.4.1
  - Negosiasi/klarifikasi (dengan/tanpa approval Tim Pemeriksa)
  - Masa sanggah
  - Penetapan pemenang
  - Assign PIC (dengan/tanpa approval)
- Dokumen paket: TOR/KAK, HPS/OE, undangan, berita acara, hasil evaluasi, dokumen penetapan
- Kirim dokumen ke vendor via arsip terlindungi (opsional)
- Monitoring paket & lead time per tahap

#### 5.4.1 Mesin Metode Evaluasi (Detail)
- **Katalog Formula** — algoritma perhitungan yang tersedia di sistem: Harga Terendah, Weighted Scoring, HEA-TKDN, MPV, FPPMKL, Reverse Auction, BA Pemeriksa. Menambah algoritma benar-benar baru butuh implementasi kode (plug-in ala Stage Module), tapi memakai kombinasi bobot/parameter baru dari algoritma yang sudah ada **tidak butuh kode sama sekali**.
- **Profil Metode Evaluasi** — instance konkret dari satu formula dengan parameter tertentu, mis. "Weighted Scoring — Software" (Teknis 60% + Harga 30% + Pengalaman 10%) atau "QCBS — Konsultan" (Kualitas 70% + Harga 30%, formula sama persis — hanya beda bobot).
- **Komponen Evaluasi** — daftar komponen penilaian per profil (pass/fail atau skor berbobot), bebas ditambah/diubah, tidak terbatas "Teknis/Harga/Vendor" saja.
- **Default & Override** — profil metode evaluasi punya default terkait metode pengadaan (fallback ke jenis pengadaan bila kosong), otomatis terisi saat paket dibentuk, tapi Tim Pengadaan tetap dapat menggantinya sebelum evaluasi berjalan.
- **Insight desain**: dari 5 pendekatan umum yang diriset (Harga Terendah, Weighted Scoring, QCBS, Two Envelope, HEA-TKDN), hanya 3 yang benar-benar rumus berbeda. **QCBS** hanyalah preset bobot dari Weighted Scoring. **Two Envelope** bukan formula sama sekali — itu pola pengaturan ronde e-Bidding (dokumen dulu, harga menyusul setelah lolos evaluasi) yang sudah tercakup mesin e-Bidding di 5.4/5.5.

### 5.5 e-Tendering & e-Bidding (Sisi Interaksi Vendor)
- Halaman publik (portal info tender)
- Vendor invitation (undangan) vs apply terbuka (difilter KBLI)
- e-Aanwijzing (tanya jawab, notulen)
- **e-Bidding** — vendor submit dokumen/harga per ronde sesuai konfigurasi Tim Pengadaan (bisa 1 ronde untuk pengadaan sederhana, atau berronde-ronde untuk pengadaan kompleks), dengan sealed bid untuk setiap ronde bertipe harga; opsi ceiling otomatis dari ronde sebelumnya dan wajib-perbaikan-harga antar ronde
- e-Beauty Contest
- **Reverse Auction (Lelang)** — kompetisi harga real-time menurun antar vendor yang lolos evaluasi teknis, dengan konfigurasi format (English/Japanese/Sealed-bid/Vickrey), harga pembuka & reserve, minimal penurunan, jadwal & anti-sniping (perpanjangan otomatis), dan mode visibilitas (harga penuh/rank-only/anonim)
- Notifikasi vendor, real-time chat (opsional, dari framing PDF Integra — perlu dikonfirmasi kebutuhan riil vs kapabilitas komentar/forum paket yang sudah ada di katalog modul)
- Sanggah (pengajuan & tindak lanjut)

### 5.6 Kontrak & Penutupan Pengadaan
- **Objek Kontrak sebagai abstraksi tunggal**, mendukung beberapa pola penutupan (configurable per tenant, pilih satu):
  1. **Handoff ke unit Legal** — paket diserahkan ke unit kontrak terpisah untuk diproses, dengan opsi dikembalikan ke tim pengadaan bila ada kekurangan
  2. **PO/SPK + Agreement + BAST + Kick Off** — kontrak tetap dikelola tim pengadaan sendiri, ditutup dengan serah terima & pertemuan awal pelaksanaan
  3. **SPK sederhana** — dokumen penunjukan langsung dengan nilai, masa berlaku, termin, tanpa tahap tambahan
- Terms of Payment (ToP) — hak ubah dapat dibatasi ke role tertentu (mis. hanya unit pelaksana)
- BAST dengan approval oleh Pemeriksa (role dapat dikonfigurasi)
- Repository kontrak dengan versioning (draft, revisi, addendum)
- Reminder jatuh tempo, termin, milestone, perpanjangan
- TTE opsional pada dokumen kontrak/BAST

### 5.7 Dashboard & Report
- **Dashboard Procurement** — status paket per tahap, nilai, lead time, overdue, funnel pipeline, breakdown per metode
- **Dashboard Vendor** — status verifikasi, rating, partisipasi, winning rate, keluhan
- **Dashboard User/PIC** — aktivitas & tugas personal
- **Dashboard Executive** — total nilai pengadaan, realisasi vs rencana, savings, kepatuhan
- **Pending Approval** — kotak masuk approval lintas dokumen (usulan, RFP, PIC, PO/SPK, penunjukan, BAST, dsb.)
- Rekap operasional: usulan, pengadaan, pengadaan selesai, vendor, metode×jenis, jadwal/PIC, nilai kontrak, kinerja (target vs realisasi waktu & anggaran), penilaian/rapor vendor, prakualifikasi, approval direksi, helpdesk
- Ekspor Excel/PDF

### 5.8 Kapabilitas Lintas Modul (Cross-Cutting)
- **Master Data & Konfigurasi**: metode, tahap, kriteria/syarat per tahap, dokumen per metode, jenis pengadaan, KBLI, kualifikasi/bentuk usaha, workflow approval
- **Manajemen User & Akses**: user, grup, jabatan, struktur organisasi berhierarki, tahun kerja
- **Approval Engine**: in-app + tautan publik/OTP, berbasis jabatan/alur (bukan hardcode nama)
- **Notifikasi**: email (wajib), in-app (wajib), WhatsApp/push (opsional per konfigurasi)
- **Audit Trail**: immutable, lintas seluruh modul
- **Multi-Tenant Administration**: isolasi data & konfigurasi mesin metode/tahap per tenant
- **Integrasi**: E-RKAP/RKAT, TTE, generate dokumen (opsional per tenant) — **SSO Active Directory & HRIS tidak dibangun** (di luar scope produk general, lihat BRD v0.3 §3.6)

### 5.9 Modul Tambahan (Pluggable, Independen dari Alur Pengadaan Utama)
- **Manajemen Inventory** — permintaan barang, stok (tambah/kurang/opname), master barang/tipe, dashboard & rekap terpisah dari paket tender; untuk tenant yang butuh mengelola pengadaan operasional kecil di luar proses formal
- **Manajemen Mitra/Customer** — mitra/pelanggan non-vendor, dikelola terpisah dari database vendor tender
- **Jenis Pengadaan Tambahan** — kategori di luar 4 jenis klasik (barang/jasa/konstruksi/konsultan), mis. kategori Investasi; daftar jenis sepenuhnya dikonfigurasi per tenant

---

## 6. Prioritas Fitur — Katalog Modul Plug & Play

Legenda: **Inti** (default aktif di semua tenant) · **Pluggable** (modul resmi katalog produk, aktivasi sesuai kebutuhan tenant) · **Kandidat** (belum tervalidasi cukup, backlog eksplorasi).

| Fitur | Kategori | Prioritas MVP |
|---|---|---|
| Registrasi, kualifikasi, kompetensi, laporan, sertifikat vendor | Inti | Must Have |
| Verifikasi vendor (model dipilih per tenant) & blacklist | Inti | Must Have |
| Struktur organisasi, user/grup/hak akses, workflow approval | Inti | Must Have |
| Master metode/tahap/syarat/dokumen/jenis pengadaan | Inti | Must Have |
| Pembentukan permintaan/usulan → paket | Inti | Must Have |
| Undangan vendor vs apply terbuka | Inti | Must Have |
| Aanwijzing + presensi + BA | Inti | Must Have |
| Evaluasi teknis + pemeriksa | Inti | Must Have |
| Negosiasi + harga perolehan | Inti | Must Have |
| Penetapan pemenang | Inti | Must Have |
| Kontrak (daftar + termin) | Inti | Must Have |
| Dashboard pengadaan & vendor | Inti | Must Have |
| Monitoring jadwal | Inti | Must Have |
| Portal informasi (berita, FAQ, term, kontak) | Inti | Must Have |
| Notifikasi multi-kanal | Inti | Must Have |
| **Penilaian kinerja vendor** | Inti | Must Have |
| **Helpdesk vendor** | Inti | Must Have |
| **Serah terima/BAST** | Inti | Must Have |
| **e-Bidding — mesin ronde dinamis** (dokumen/informasi/harga/final, jumlah & label ronde bebas dikonfigurasi) | Inti (mesinnya; isi ronde Pluggable) | Must Have |
| **Mesin Metode Evaluasi — Harga Terendah** (default, formula tersederhana) | Inti (mesinnya; formula lain Pluggable) | Must Have |
| Jenis rencana anggaran (pilih: RUP/RKAT/RKAP/tanpa rencana) + integrasi | Pluggable | Should Have |
| Izin prinsip + persetujuan anggaran | Pluggable | Should Have |
| Prakualifikasi + skor + passing grade | Pluggable | Should Have |
| Beauty contest + presensi | Pluggable | Should Have |
| Mesin Metode Evaluasi — Weighted Scoring (termasuk preset QCBS), HEA-TKDN, MPV, FPPMKL | Pluggable | Should Have |
| Default profil metode evaluasi terkait metode/jenis pengadaan + override per paket | Pluggable | Should Have |
| Pascakualifikasi | Pluggable | Should Have |
| Masa sanggah | Pluggable | Should Have |
| Approval berjenjang atas penetapan pemenang | Pluggable | Should Have |
| TTE | Pluggable | Should Have |
| Blast pemberitahuan vendor | Pluggable | Could Have |
| Klasifikasi anggaran tambahan (mis. CAPEX/OPEX + chart of account) | Pluggable | Could Have |
| Assign PIC ber-approval | Pluggable | Could Have |
| PO/SPK sebagai tahap ber-approval + Terms of Payment | Pluggable | Could Have |
| BAST + TTE dokumen | Pluggable | Could Have |
| Kick Off Meeting | Pluggable | Could Have |
| Approval publik ber-OTP | Pluggable | Could Have |
| Verifikasi vendor berjenjang dengan unit kontrol tambahan | Pluggable | Could Have |
| ~~Integrasi identitas korporat (SSO/direktori pegawai)~~ | Dihapus dari scope | Tidak dibangun — di luar arah produk general |
| Wilayah Layanan / Bidang Usaha | Pluggable | Could Have |
| Manajemen Mitra/Customer | Pluggable | Phase 2/opsional |
| Manajemen Inventory | Pluggable | Phase 2/opsional |
| Jenis pengadaan tambahan (mis. Investasi) | Pluggable | Phase 2/opsional |
| Daftar penyedia unggulan/mampu (terpisah dari status verifikasi utama) | Kandidat | Backlog |
| Dashboard analitik harga antar wilayah | Kandidat | Backlog |
| Rekap pengadaan batal | Kandidat | Backlog |
| Rekap kontrak lumpsum | Kandidat | Backlog |
| Reverse Auction (Lelang) — format English/Japanese/Sealed-bid/Vickrey, anti-sniping, mode visibilitas | Pluggable | Could Have |
| Real-time chat panitia-vendor — dari framing PDF Integra | Belum tervalidasi kebutuhannya (ada kapabilitas Comments/forum paket di katalog modul) | Perlu klarifikasi vs fitur Comments existing |

## 7. User Stories Kunci

- **Sebagai Admin Sistem**, saya ingin mengonfigurasi daftar metode pengadaan beserta tahap masing-masing tanpa bantuan developer, agar satu platform bisa melayani karakteristik proses berbeda per klien.
- **Sebagai Unit Pemohon**, saya ingin mengajukan permintaan pengadaan dalam bentuk yang sesuai kebiasaan organisasi saya (form usulan atau surat), agar tidak perlu mengubah cara kerja unit saya.
- **Sebagai Tim Pengadaan**, saya ingin mengonfigurasi rangkaian ronde e-Bidding sesuai kebijakan pengadaan organisasi (cukup 1 ronde harga langsung, atau beberapa ronde bertahap seperti pola RFI-RFP-RFQ-BAFO), agar proses sesuai kebutuhan tanpa terikat daftar tahap tetap.
- **Sebagai Tim Pengadaan**, saya ingin sistem otomatis menyarankan profil metode evaluasi berdasarkan metode/jenis pengadaan yang dipilih, namun tetap bisa saya ganti (mis. dari Harga Terendah ke Weighted Scoring) sebelum evaluasi dimulai, agar penentuan pemenang sesuai karakteristik pekerjaan tanpa terikat satu rumus tetap.
- **Sebagai Admin Master Data**, saya ingin menyusun profil Weighted Scoring dengan komponen dan bobot sendiri (mis. Kualitas 70% + Harga 30% untuk pengadaan konsultan), agar preferensi organisasi tercermin tanpa perlu formula baru dari developer.
- **Sebagai anggota Kepatuhan**, saya ingin otomatis masuk ke tim pengadaan ketika HPS paket melebihi ambang tertentu, agar kontrol kepatuhan tidak terlewat.
- **Sebagai Tim Pemeriksa**, saya ingin menyetujui Berita Acara negosiasi sebelum dianggap final, agar ada kontrol independen atas hasil negosiasi.
- **Sebagai Legal**, saya ingin menerima paket yang sudah dimenangkan untuk saya proses kontraknya, dengan opsi mengembalikan ke tim pengadaan bila ada kekurangan, agar proses kontrak tetap rapi secara hukum.
- **Sebagai UMU/PTI**, saya ingin menyetujui BAST sebelum pekerjaan dianggap selesai, agar serah terima tercatat resmi.
- **Sebagai Vendor**, saya ingin melihat status verifikasi saya (DRT/Kepatuhan) dan status paket yang saya ikuti dalam satu dashboard, agar saya tidak perlu menghubungi panitia secara manual.
- **Sebagai Executive**, saya ingin melihat dashboard realisasi pengadaan vs rencana anggaran (RUP/RKAT/RKAP sesuai konfigurasi), agar saya dapat mengambil keputusan strategis.
- **Sebagai pejabat approver**, saya ingin menyetujui usulan/RFP/PO-SPK melalui tautan publik dengan OTP tanpa harus login penuh ke sistem, agar approval tetap cepat saat saya di luar kantor.

## 8. Non-Functional Requirements (Ringkasan)

| Aspek | Requirement |
|---|---|
| Performance | Response time API < 2 detik untuk operasi standar |
| Scalability | Penambahan tenant baru = kerja konfigurasi, bukan deployment kode baru |
| Security | RBAC berbasis jabatan/alur, OTP untuk approval publik, audit trail immutable |
| Availability | Target uptime 99.5% |
| Usability | UI responsif; ruang kerja paket berbasis tahap dengan navigasi jelas |
| Konfigurabilitas | Mesin metode & tahap, jenis rencana, model verifikasi vendor, pola penutupan kontrak — seluruhnya via panel admin, bukan kode |
| Localization | Bahasa Indonesia sebagai default |

## 9. Release Plan / Phasing

| Fase | Cakupan |
|---|---|
| **MVP (Fase 1)** | Kapabilitas Inti penuh (5.1–5.8 bagian Inti): Vendor Management dasar + Penilaian Kinerja + Helpdesk, Perencanaan & Prakondisi (mendukung minimal 1 jenis rencana), Procurement Requisition (form usulan), Procurement Management dengan method/stage engine dasar termasuk **mesin e-Bidding ronde dinamis** (mendukung konfigurasi dari 1 ronde sederhana hingga pola RFI/RFP/RFQ/BAFO berronde-ronde), e-Tendering dasar, Kontrak dengan minimal 1 pola penutupan (disarankan pola PO/SPK+Agreement+BAST karena paling lengkap merepresentasikan katalog tahap), Dashboard & Report inti |
| **Fase 2** | Prakondisi lengkap (Izin Prinsip & Anggaran on/off), pola penutupan kontrak tambahan (Legal handoff), MPV/FPPMKL, approval publik+OTP, TTE, blast vendor, Kick Off Meeting |
| **Fase 3** | Add-on klien-spesifik (Inventory Kantor, Customer Management, jenis Investasi), fitur kandidat setelah validasi kebutuhan, Reverse Auction (Lelang), real-time chat (setelah klarifikasi kebutuhan riil) |

## 10. Metrik Keberhasilan Produk

- Waktu rata-rata Usulan/Permintaan → Kontrak/BAST per metode
- % Realisasi pengadaan vs rencana anggaran (RUP/RKAT/RKAP)
- Jumlah paket overdue per tahap
- Winning rate & rating rata-rata vendor
- Jumlah tenant onboarding baru & waktu konfigurasi (indikator keberhasilan prinsip "configurable, bukan hardcode")
- Tingkat pemakaian modul Penilaian Kinerja & Helpdesk (indikator keberhasilan mengaktifkan fitur yang dulu "tidur")

---

## 11. Dependensi & Open Items

- `[OPEN ITEM]` Konfirmasi apakah real-time chat dari framing PDF Integra memang dibutuhkan sebagai kanal terpisah, karena tidak ditemukan di riset pembanding (yang ada: Comments/forum paket, bukan chat real-time). *(Reverse Auction/Lelang sudah tidak lagi open item — sudah dirancang detail di FSD-5.7 berdasarkan riset mekanisme e-Auction umum.)*
- `[OPEN ITEM]` Konfirmasi kombinasi modul mana yang dijadikan **baseline konfigurasi default** untuk MVP (mis. apakah konfigurasi e-Bidding 4 ronde ala RFI/RFP/RFQ/BAFO + tim kontrol wajib + PO/SPK+Agreement+BAST dijadikan contoh konfigurasi pertama yang di-build & diuji, tanpa mengikat sistem ke satu profil organisasi tertentu).
- `[OPEN ITEM]` Ketersediaan detail teknis lanjutan dari hasil riset pembanding (dump otorisasi lengkap salah satu sistem sumber) bila diperlukan untuk validasi desain, mengingat dokumen sumber mencatat keterbatasan data saat pemetaan.
- Kapabilitas framework Node.js internal untuk mendukung konfigurasi dinamis (dibahas di Technical Spec).

---

### Log Revisi

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | Sept 2026 | Draft awal berbasis pengetahuan umum |
| 0.2 | Sept 2026 | Revisi berdasarkan PDF Integra Indonesia (6 modul, 8 aktor) |
| 0.3 | Sept 2026 | Revisi menyeluruh berdasarkan pemetaan 3 sistem eksisting: persona & role matrix diperkaya (KEU, Kepatuhan, Tim Pemeriksa, Legal, Pemeriksa BAST), modul direstrukturisasi sebagai method/stage engine configurable, prioritas fitur mengikuti legenda Inti/Konfigurabel/Klien/Kandidat dari matriks 102 fitur, Penilaian Kinerja & Helpdesk naik status jadi Inti/MVP, open items baru terkait e-Auction/chat & klien acuan |
| 0.4 | Sept 2026 | Ditambahkan referensi ke dokumentasi teknis FW-Integra 2026 |
| 0.5 | Sept 2026 | SSO Active Directory + HRIS dihapus dari fitur/roadmap — keputusan final: sistem general, bukan replikasi kebutuhan satu organisasi tertentu |
| 0.6 | Sept 2026 | Dihapus seluruh framing "khas klien X" dari persona, katalog modul, dan roadmap — kategori "Klien-Spesifik" dilebur ke "Pluggable", MVP tidak lagi diikat ke satu profil organisasi acuan, open items ditulis ulang agar tidak mengasumsikan satu klien sebagai baseline |
| 0.7 | Sept 2026 | Reverse Auction (Lelang) naik status dari "belum tervalidasi/backlog" menjadi modul Pluggable resmi (Fase 3 roadmap), berdasarkan riset mekanisme e-Auction; open item terkait e-Auction ditutup |
| 0.8 | Sept 2026 | Modul **e-Bidding** ditambahkan: SPH I/SPH II/RFI/RFP/RFQ/BAFO yang sebelumnya disebut sebagai kombinasi tahap tetap, kini dijelaskan sebagai satu mesin ronde dinamis (5.4, 5.5), naik status jadi Inti/Must Have; role matrix, tabel prioritas fitur, user story pemicu (Tim Pengadaan merangkai tahap), roadmap MVP, dan open item baseline konfigurasi diperbarui mengikuti riset pola "multi-round bidding" platform sourcing multinasional |
| 0.9 | Sept 2026 | Ditambahkan **Mesin Metode Evaluasi dinamis** (5.4.1), berdasarkan riset 5 pendekatan evaluasi umum (Harga Terendah/Weighted Scoring/QCBS/Two Envelope/HEA-TKDN). QCBS & Two Envelope terbukti tidak butuh formula/mekanisme terpisah — QCBS jadi preset bobot Weighted Scoring, Two Envelope jadi pola konfigurasi ronde e-Bidding. Role matrix, tabel prioritas fitur, dan user story baru ditambahkan |
