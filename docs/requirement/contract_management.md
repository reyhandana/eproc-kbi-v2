# Spesifikasi Modul Contract Management

**Sistem:** E-Procurement / ProcureFlow  
**Modul:** Contract Management (Manajemen Kontrak)  
**Versi:** Draft 1.0 — 23 Oktober 2026  
**Ruang lingkup:** Hanya manajemen pelaksanaan **pasca penandatanganan kontrak**. Proses PR, tender, bidding, evaluasi, dan penetapan vendor berada di modul pengadaan dan hanya menjadi sumber referensi.

---

## 1. Tujuan

Modul Contract Management mengendalikan pelaksanaan kewajiban kontrak sejak kontrak aktif hingga ditutup, termasuk:

1. Memantau rencana dan realisasi progres pekerjaan.
2. Memantau termin, tagihan, persetujuan, dan realisasi pembayaran.
3. Memeriksa hasil pekerjaan/barang serta menerbitkan Berita Acara Serah Terima (BAST).
4. Mengevaluasi kinerja vendor berdasarkan pelaksanaan kontrak.
5. Mengelola perubahan kontrak, masa garansi/pemeliharaan, dokumen, dan audit trail.

**Prinsip dasar:** Progres pekerjaan, penerimaan hasil/BAST, tagihan, dan pembayaran merupakan entitas terpisah yang saling berelasi. Progres 100% tidak otomatis berarti pekerjaan telah diterima; BAST terbit tidak otomatis berarti pembayaran telah dilakukan.

## 2. Batasan & Integrasi

### 2.1 Termasuk
- Registrasi dan pemeliharaan data kontrak aktif.
- Monitoring milestone, bobot, jadwal, laporan progres dan verifikasi.
- Jadwal termin, pengajuan tagihan, persyaratan termin dan rekonsiliasi pembayaran.
- Pemeriksaan/inspeksi, perbaikan temuan, penerimaan parsial/final, BAST.
- Addendum, perpanjangan, garansi/pemeliharaan, retensi (jika diperjanjikan).
- Penilaian dan histori kinerja vendor.
- Dashboard, notifikasi, akses berbasis peran, dan audit trail.

### 2.2 Di luar cakupan
- Permintaan pembelian dan konsolidasi PR.
- Pemilihan vendor, e-bidding, evaluasi tender.
- Buku besar dan proses akuntansi lengkap; data pembayaran dapat disinkronkan dari sistem keuangan.
- Manajemen persediaan/aset secara menyeluruh; hasil penerimaan dapat diteruskan ke modul terkait.

### 2.3 Integrasi utama
| Sumber / tujuan | Data yang ditukar |
|---|---|
| Pengadaan | Paket, vendor terpilih, rincian item, nilai penetapan, kontrak/PO referensi |
| Master vendor | Identitas dan status vendor, kontak |
| Keuangan/AP | Invoice, approval pembayaran, nilai bayar, tanggal dan referensi transaksi |
| Gudang/aset (opsional) | Barang diterima, nomor seri, kuantitas, lokasi, pencatatan aset |
| Document management | File kontrak, addendum, laporan, BA, invoice, bukti transfer |
| Notifikasi | Tenggat milestone, keterlambatan, verifikasi, jatuh tempo termin dan garansi |

---

## 3. Struktur Menu & Navigasi

**Menu utama: Manajemen Kontrak**

1. **Dashboard** — ringkasan kontrak aktif, keterlambatan, milestone, termin, dan risiko.
2. **Daftar Kontrak** — pencarian, filter, registrasi, dan akses detail kontrak.
3. **Monitoring Pekerjaan** — milestone, laporan progres dan verifikasi.
4. **Termin & Pembayaran** — jadwal termin, tagihan dan realisasi pembayaran.
5. **Pemeriksaan & BAST** — permohonan pemeriksaan, temuan, perbaikan, berita acara.
6. **Garansi & Pemeliharaan** — periode garansi, keluhan, tindak lanjut dan retensi.
7. **Evaluasi Kinerja Vendor** — formulir penilaian, rekap dan histori.

**Detail Kontrak** menjadi pusat aktivitas dengan tab: **Ringkasan | Progres | Termin & Pembayaran | Pemeriksaan & BAST | Garansi | Evaluasi Vendor | Addendum | Dokumen | Riwayat**.

---

## 4. Peran & Hak Akses

| Peran | Hak utama |
|---|---|
| Admin kontrak / Procurement | Registrasi kontrak, setup milestone/termin, monitor dan kelola addendum sesuai otorisasi |
| Contract Owner / PIC | Mengawasi pelaksanaan, meninjau progres dan tindak lanjut |
| Vendor | Mengirim laporan progres, dokumen, pengajuan pemeriksaan/serah terima dan tagihan |
| Pengawas / Tim Teknis | Memverifikasi progres, mengisi checklist inspeksi, mencatat temuan |
| Pejabat penerima / Approver BAST | Mengesahkan atau menolak hasil pemeriksaan dan BAST sesuai delegasi |
| Keuangan | Memverifikasi tagihan dan mencatat/sinkronisasi pembayaran |
| Penilai Vendor | Memberikan penilaian sesuai periode dan aspek penilaian |
| Auditor / Viewer | Akses baca ke dokumen dan riwayat sesuai kewenangan |

Akses bergantung pada **kontrak, unit, penugasan, dan kewenangan**, bukan sekadar jabatan global. Pelaksana dan penyetuju transaksi sensitif sebaiknya dipisahkan.

---

## 5. Entitas Inti & Informasi Kontrak

Data kontrak sekurang-kurangnya berisi:
- Nomor, judul, jenis (barang/jasa/konstruksi), sumber paket pengadaan.
- Vendor, unit pemilik, PIC, penanggung jawab/pengawas.
- Tanggal kontrak, mulai, berakhir, periode pemeliharaan (jika ada).
- Nilai kontrak awal, nilai kontrak berjalan setelah addendum, mata uang dan pajak sesuai kebutuhan.
- Item/lingkup pekerjaan, dokumen kontrak, SLA dan deliverable.
- Metode pengukuran progres: **milestone berbobot, volume, atau deliverable**.
- Metode pembayaran: **sekali bayar, termin, berdasarkan progres, atau skema sesuai kontrak**.
- Status kontrak, aturan perubahan, ketentuan BAST, jaminan, garansi dan retensi bila berlaku.

### 5.1 Status kontrak
`draft → pending_approval → active → completed → closed`

Status pengecualian: `suspended`, `terminated`, `expired`, atau `cancelled` dengan alasan, kewenangan, dan rekam jejak. `completed` menandakan kewajiban pekerjaan utama selesai; `closed` menandakan administrasi akhir telah dibereskan. Periode garansi dapat tetap aktif setelah pekerjaan utama selesai.

---

## 6. Modul A — Monitoring Progres Pekerjaan

### 6.1 Fitur
- Setup milestone, aktivitas, bobot, target tanggal, PIC dan deliverable.
- Baseline jadwal dan rencana progres kumulatif.
- Laporan progres periodik oleh vendor/PIC: persentase atau volume, realisasi tanggal, uraian, foto/dokumen.
- Verifikasi progres: diterima, sebagian diterima, diminta revisi, atau ditolak.
- Catatan kendala, isu, risiko, tindakan korektif dan target tindak lanjut.
- Perbandingan target vs realisasi, keterlambatan dan histori perubahan.

### 6.2 Alur
`Rencana milestone → Pelaksanaan → Laporan progres → Verifikasi → Perbaikan (bila perlu) → Progres disahkan`

### 6.3 Aturan bisnis
1. Progres resmi dihitung dari **laporan yang sudah diverifikasi**, bukan sekadar nilai yang dilaporkan vendor.
2. Setiap milestone memiliki bobot; untuk model berbobot, total bobot milestone aktif harus **100%**.
3. Pencapaian milestone dapat dicatat bertahap. Persentase kumulatif tidak boleh melampaui 100%.
4. Penyuntingan laporan yang sudah disahkan dilakukan melalui koreksi/versi baru dan harus mempertahankan histori.
5. Perubahan baseline jadwal, nilai, atau lingkup pekerjaan memerlukan addendum/perubahan yang diotorisasi bila relevan.
6. Validasi akhir progres tidak otomatis menerbitkan BAST.

### 6.4 Status
Milestone: `not_started | in_progress | awaiting_verification | revision_required | verified | completed`.

Laporan progres: `draft | submitted | under_review | revision_required | approved | rejected`.

---

## 7. Modul B — Termin & Pembayaran

### 7.1 Fitur
- Setup termin: urutan, nilai/%, tanggal rencana, dokumen dan persyaratan pencairan.
- Ketergantungan termin ke satu atau beberapa milestone, BA progres, BAST, atau persyaratan lain.
- Pengajuan invoice/tagihan vendor dan lampiran pendukung.
- Verifikasi administrasi, persetujuan, pencatatan kewajiban bayar dan pembayaran aktual.
- Pembayaran parsial, uang muka, potongan, denda, pajak dan retensi (bila disepakati).
- Ringkasan **nilai kontrak, nilai tertagih, nilai disetujui, nilai dibayar, outstanding**.

### 7.2 Alur
`Jadwal termin → Persyaratan dipenuhi → Vendor ajukan tagihan → Verifikasi → Persetujuan → Pembayaran → Rekonsiliasi`

**Catatan:** Uang muka dan termin tertentu dapat memiliki syarat sendiri; tidak semuanya menunggu BAST final. Ketentuan pembayaran mengikuti kontrak.

### 7.3 Aturan bisnis
1. Total jadwal pembayaran harus direkonsiliasi dengan nilai kontrak yang berlaku; pengecualian seperti pajak, retensi, dan uang muka dijelaskan terpisah.
2. Tagihan hanya dapat disetujui jika syarat termin terpenuhi atau ada pengecualian berotorisasi.
3. Satu termin dapat dibayar dengan beberapa transaksi; satu transaksi harus memiliki referensi yang jelas.
4. Jumlah pembayaran tidak boleh melebihi kewajiban yang disetujui tanpa otorisasi/koreksi.
5. Status tagihan **tidak sama** dengan status pembayaran.
6. Pembayaran dari sistem keuangan idealnya disinkronkan berdasarkan ID transaksi eksternal unik untuk mencegah duplikasi.

### 7.4 Status
Termin: `scheduled | eligible | invoiced | partially_paid | paid | on_hold`.

Tagihan: `draft | submitted | under_review | revision_required | approved | rejected | cancelled`.

Pembayaran: `pending | processing | paid | failed | reversed`.

---

## 8. Modul C — Pemeriksaan & BAST

### 8.1 Fitur
- Permohonan pemeriksaan/serah terima hasil oleh vendor/PIC.
- Jenis pemeriksaan: parsial, per milestone, final, atau sesuai jenis kontrak.
- Checklist kuantitas, kualitas, spesifikasi, kelengkapan, uji fungsi/UAT jika relevan.
- Temuan pemeriksaan (*punch list*), permintaan perbaikan, inspeksi ulang.
- Generate/upload, review, pengesahan dan penomoran Berita Acara Serah Terima.
- Referensi BAST ke item/milestone/kuantitas yang diterima.
- Penyerahan data penerimaan ke sistem aset/gudang bila diperlukan.

### 8.2 Alur
`Ajukan serah terima → Jadwalkan pemeriksaan → Inspeksi → [Perbaikan & inspeksi ulang] → Setujui hasil → Terbitkan/sahkan BAST`

### 8.3 Aturan bisnis
1. Satu kontrak dapat memiliki **lebih dari satu BAST** (parsial, beberapa lokasi, atau final).
2. BAST hanya mencakup barang/jasa/pekerjaan yang telah diperiksa dan diterima.
3. Temuan yang menghalangi penerimaan harus diselesaikan atau dinyatakan sebagai pengecualian yang sah sebelum pengesahan.
4. Nomor BAST unik; dokumen final dikunci dan versi koreksinya tercatat.
5. Pengesahan BAST tidak otomatis menandai invoice dibayar.
6. Untuk pekerjaan yang memiliki serah terima pertama dan akhir (misalnya PHO/FHO), modelkan keduanya sesuai kontrak.

### 8.4 Status
Permohonan serah terima: `submitted | scheduled | inspecting | rectification_required | accepted | rejected`.

BAST: `draft | awaiting_approval | approved | voided`.

---

## 9. Modul D — Garansi & Pemeliharaan

### Fitur
- Awal dan akhir masa garansi/pemeliharaan per kontrak/item.
- Registrasi klaim kerusakan/defect, SLA respons dan penyelesaian.
- Penugasan vendor, catatan perbaikan, verifikasi hasil.
- Pemberitahuan menjelang akhir garansi.
- Pencatatan pelepasan retensi/jaminan setelah persyaratan terpenuhi, jika berlaku.

**Aturan:** Masa garansi dapat berjalan sesudah BAST atau sejak tanggal tertentu menurut kontrak; jangan mengasumsikan selalu dimulai dari tanggal BAST final.

---

## 10. Modul E — Evaluasi Kinerja Vendor

### 10.1 Tujuan
Menilai kinerja vendor selama realisasi kontrak dan menyediakan histori untuk keputusan pengadaan berikutnya.

### 10.2 Contoh indikator dan bobot (konfigurabel)
| Indikator | Bobot contoh |
|---|---:|
| Kualitas hasil pekerjaan | 35% |
| Ketepatan waktu | 25% |
| Kepatuhan kontrak | 20% |
| Komunikasi & respons | 10% |
| Layanan purnajual | 10% |
| **Total** | **100%** |

Skala nilai dapat 1–5 atau 0–100. Nilai total adalah agregasi skor × bobot. Nilai, bobot, periode evaluasi dan kriteria kelulusan ditetapkan melalui konfigurasi organisasi.

### 10.3 Fitur dan aturan
- Evaluasi per milestone, berkala, atau final.
- Penilai ditugaskan per kontrak; penilaian memuat komentar dan bukti.
- Data progres, keterlambatan, defect, perbaikan dan kepatuhan dapat digunakan sebagai indikator pendukung, tetapi skor tetap dapat memerlukan verifikasi manusia.
- Hasil penilaian melalui review/pengesahan sebelum final.
- Penilaian final dikunci; revisi memerlukan alasan dan histori.
- Rekap per vendor lintas kontrak, dengan filter periode dan kategori pekerjaan.

Status: `draft | submitted | under_review | approved | finalized`.

---

## 11. Addendum & Perubahan Kontrak

Perubahan nilai, lingkup, tenggat, jadwal termin, milestone, penanggung jawab, dan syarat lain dicatat pada addendum/perubahan kontrak, disertai dokumen, alasan, tanggal efektif, dan persetujuan.

**Aturan penting:**
- Nilai dan jadwal awal harus tetap dapat dilihat sebagai baseline historis.
- Data aktif merujuk ke versi kontrak yang berlaku.
- Kontrak berubah tidak menghapus progres, BAST, invoice, atau pembayaran yang sudah terjadi.
- Sistem mengecek dampak perubahan pada milestone, jadwal termin, dan sisa nilai kontrak.

---

## 12. Alur Bisnis End-to-End

```mermaid
flowchart TD
    A[Kontrak ditandatangani] --> B[Aktivasi kontrak]
    B --> C[Setup milestone dan termin]
    C --> D[Vendor laporkan progres]
    D --> E{Verifikasi progres}
    E -->|Revisi| D
    E -->|Disetujui| F[Permohonan pemeriksaan bila diperlukan]
    F --> G{Hasil inspeksi}
    G -->|Perbaikan| D
    G -->|Diterima| H[BAST parsial atau final]
    H --> I[Verifikasi syarat termin]
    I --> J[Pengajuan dan approval tagihan]
    J --> K[Pembayaran dan rekonsiliasi]
    K --> L{Pekerjaan selesai?}
    L -->|Belum| D
    L -->|Ya| M[Garansi/pemeliharaan bila berlaku]
    M --> N[Evaluasi final vendor]
    N --> O[Penutupan administrasi kontrak]
```

Diagram adalah contoh alur berbasis progres/serah terima. Untuk kontrak pengadaan barang sederhana dan uang muka, beberapa cabang disederhanakan atau berjalan paralel mengikuti syarat kontrak.

---

## 13. Matriks Berdasarkan Jenis Kontrak

| Kapabilitas | Barang | Jasa | Konstruksi / proyek |
|---|---|---|---|
| Milestone berbobot | Opsional | Umum | Umum |
| Pelaporan progres | Pengiriman/instalasi | Deliverable/periodik | Berkala/volume |
| Termin pembayaran | Sesuai kontrak | Umum | Umum |
| Inspeksi / penerimaan | Kuantitas & kualitas | Output & penerimaan jasa | Fisik, volume, mutu |
| BAST | Ya | Ya | Ya |
| Garansi / pemeliharaan | Jika diperjanjikan | Jika diperjanjikan | Sering berlaku |
| Retensi | Jika diperjanjikan | Jika diperjanjikan | Sering berlaku |
| Evaluasi vendor | Ya | Ya | Ya |

---

## 14. Dashboard & KPI

### 14.1 KPI ringkasan
- Kontrak aktif, hampir jatuh tempo, terlambat, selesai.
- Progres rencana vs realisasi; selisih persentase dan keterlambatan hari.
- Jumlah milestone selesai/terlambat/menunggu verifikasi.
- Nilai kontrak aktif dan nilai addendum.
- Total tagihan, total disetujui, total dibayar, outstanding.
- Termin jatuh tempo dan invoice tertahan.
- Permohonan BAST menunggu inspeksi/pengesahan.
- Kasus garansi terbuka dan hasil evaluasi vendor.

### 14.2 Contoh kartu dashboard kontrak
| KPI | Nilai ilustrasi |
|---|---:|
| Nilai kontrak | Rp500.000.000 |
| Progres realisasi | 75% |
| Progres rencana | 80% |
| Milestone selesai | 3 dari 4 |
| Nilai dibayar | Rp300.000.000 |
| Realisasi pembayaran | 60% |
| Termin dibayar | 2 dari 3 |
| BAST final | Belum disahkan |

**Catatan:** Persentase pembayaran dan persentase progres tidak harus sama. Jangan menggunakan salah satunya sebagai pengganti yang lain.

---

## 15. Desain Data Awal (Logical Schema)

Berikut tabel konseptual; nama kolom dapat disesuaikan dengan standar proyek.

| Tabel | Kolom utama / tujuan |
|---|---|
| `contracts` | id, contract_number, procurement_package_id, vendor_id, contract_type, title, start_date, end_date, initial_value, current_value, status, owner_id |
| `contract_versions` | id, contract_id, version_no, effective_date, value, start_date, end_date, is_current |
| `contract_items` | id, contract_id, source_procurement_item_id, description, qty, unit, unit_price, amount |
| `contract_milestones` | id, contract_id, title, weight, baseline_start, baseline_end, current_due_date, status |
| `progress_reports` | id, contract_id, milestone_id, report_no, reporting_period, claimed_progress, evidence_id, submitted_by, status |
| `progress_verifications` | id, progress_report_id, approved_progress, decision, note, verified_by, verified_at |
| `contract_payment_terms` | id, contract_id, term_no, term_type, percent, amount, planned_due_date, status |
| `payment_term_requirements` | id, payment_term_id, requirement_type, reference_id, required_status |
| `payment_requests` | id, contract_id, payment_term_id, invoice_no, invoice_date, claimed_amount, approved_amount, status |
| `payment_transactions` | id, payment_request_id, external_transaction_id, paid_amount, paid_at, status |
| `handover_requests` | id, contract_id, handover_type, requested_at, requested_by, status |
| `handover_items` | id, handover_request_id, contract_item_id, milestone_id, requested_qty, accepted_qty |
| `handover_inspections` | id, handover_request_id, inspector_id, inspection_at, outcome, findings |
| `inspection_findings` | id, inspection_id, description, severity, action_due_date, status |
| `handover_documents` | id, handover_request_id, bast_number, document_id, approved_at, status |
| `contract_amendments` | id, contract_id, amendment_number, reason, effective_date, value_delta, status, document_id |
| `contract_warranties` | id, contract_id, contract_item_id, starts_at, ends_at, sla_policy_id, status |
| `warranty_claims` | id, warranty_id, reported_at, issue, status, resolved_at |
| `vendor_performance_reviews` | id, contract_id, vendor_id, review_period, reviewer_id, total_score, status |
| `vendor_performance_scores` | id, review_id, criterion_id, weight, score, comment |
| `contract_documents` | id, contract_id, document_type, storage_ref, version, uploaded_by |
| `contract_activity_logs` | id, contract_id, entity_type, entity_id, action, actor_id, occurred_at, before_json, after_json |

### 15.1 Relasi utama
```mermaid
 erDiagram
    CONTRACTS ||--o{ CONTRACT_ITEMS : contains
    CONTRACTS ||--o{ CONTRACT_VERSIONS : versions
    CONTRACTS ||--o{ CONTRACT_MILESTONES : plans
    CONTRACT_MILESTONES ||--o{ PROGRESS_REPORTS : reports
    PROGRESS_REPORTS ||--o{ PROGRESS_VERIFICATIONS : verified_by
    CONTRACTS ||--o{ CONTRACT_PAYMENT_TERMS : schedules
    CONTRACT_PAYMENT_TERMS ||--o{ PAYMENT_TERM_REQUIREMENTS : requires
    CONTRACT_PAYMENT_TERMS ||--o{ PAYMENT_REQUESTS : invoiced_by
    PAYMENT_REQUESTS ||--o{ PAYMENT_TRANSACTIONS : paid_through
    CONTRACTS ||--o{ HANDOVER_REQUESTS : handovers
    HANDOVER_REQUESTS ||--o{ HANDOVER_ITEMS : includes
    HANDOVER_REQUESTS ||--o{ HANDOVER_INSPECTIONS : inspected_by
    HANDOVER_INSPECTIONS ||--o{ INSPECTION_FINDINGS : identifies
    HANDOVER_REQUESTS ||--o{ HANDOVER_DOCUMENTS : issues
    CONTRACTS ||--o{ CONTRACT_AMENDMENTS : amended_by
    CONTRACTS ||--o{ CONTRACT_WARRANTIES : covered_by
    CONTRACT_WARRANTIES ||--o{ WARRANTY_CLAIMS : claims
    CONTRACTS ||--o{ VENDOR_PERFORMANCE_REVIEWS : reviewed_by
    VENDOR_PERFORMANCE_REVIEWS ||--o{ VENDOR_PERFORMANCE_SCORES : has
    CONTRACTS ||--o{ CONTRACT_DOCUMENTS : attaches
    CONTRACTS ||--o{ CONTRACT_ACTIVITY_LOGS : logs
```

### 15.2 Prinsip implementasi database
1. Gunakan ID internal untuk relasi; nomor dokumen bisnis memiliki indeks unik sesuai cakupan organisasi.
2. Simpan angka keuangan dalam `DECIMAL`, bukan `FLOAT`.
3. Lindungi `external_transaction_id` dari duplikasi pembayaran.
4. `payment_term_requirements` harus mendukung milestone, progres, BAST, dokumen atau syarat manual secara aman melalui referensi bertipe dan validasi aplikasi; untuk integritas lebih ketat gunakan tabel junction khusus per jenis persyaratan.
5. Dokumen versi final bersifat *immutable*; koreksi membuat versi baru.
6. Berikan indeks pada `contract_id`, `vendor_id`, status, tenggat dan foreign key.
7. Semua persetujuan menyimpan actor, timestamp, catatan, keputusan, dan delegasi otorisasi.
8. Audit trail wajib menyimpan kejadian perubahan penting secara append-only.
9. Modelkan kuantitas serah terima dan progres secara terpisah agar tidak terjadi penerimaan ganda.
10. Pastikan pembatasan akses vendor hanya ke kontraknya sendiri.

---

## 16. Aturan Lintas Modul

1. **Tidak menyamakan progres dengan pembayaran.** Progres diverifikasi tim teknis; pembayaran dilakukan setelah syarat finansial terpenuhi.
2. **Tidak menyamakan BAST dengan invoice.** BAST adalah bukti penerimaan, invoice adalah tagihan.
3. **Pembayaran parsial diperbolehkan** jika syarat kontrak dan otorisasi mendukung.
4. **BAST parsial diperbolehkan** untuk lingkup/kuantitas yang jelas dan tidak boleh diterima dua kali.
5. **Setiap perubahan kontrak memiliki versi, alasan, dampak, dan persetujuan.**
6. **Dokumen yang disahkan tidak diedit langsung**; gunakan revisi/koreksi resmi.
7. **Keterlambatan otomatis ditandai**, tetapi denda atau sanksi tidak dihitung sembarangan tanpa aturan kontrak.
8. **Penutupan kontrak memerlukan checklist** kewajiban, dokumen serah terima, posisi tagihan dan pembayaran, klaim, serta evaluasi vendor; kebijakan retensi/garansi dapat mengharuskan status lanjutan.
9. **Vendor performance review tidak otomatis memblokir vendor**; tindak lanjut diserahkan ke kebijakan dan pejabat berwenang.
10. Seluruh aksi penting harus dapat ditelusuri melalui audit trail.

---

## 17. Notifikasi & Pengingat

| Peristiwa | Penerima |
|---|---|
| Milestone mendekati tenggat / terlambat | PIC, pengawas, vendor |
| Vendor mengirim laporan progres | Pengawas/validator |
| Verifikasi meminta revisi | Vendor/PIC terkait |
| Vendor mengajukan pemeriksaan/BAST | Tim pemeriksa |
| BAST menunggu pengesahan | Pejabat penerima/approver |
| Invoice masuk atau butuh perbaikan | Keuangan/vendor |
| Termin jatuh tempo | PIC & keuangan |
| Masa garansi segera berakhir | PIC & unit pemilik |
| Evaluasi vendor belum diselesaikan | Penilai dan admin kontrak |

---

## 18. Rekomendasi UX Detail Kontrak

### Header tetap
Nomor/judul kontrak, nama vendor, status, nilai kontrak berjalan, periode, PIC, tombol dokumen kontrak dan aksi sesuai role.

### Tab Ringkasan
- KPI progres rencana vs realisasi.
- KPI nilai tertagih/disetujui/dibayar.
- Timeline milestone dan termin terdekat.
- Notifikasi risiko dan pekerjaan menunggu tindakan.
- Shortcut ke laporan progres, inspeksi, tagihan dan dokumen.

### Tab Progres
Daftar milestone, Gantt/timeline sederhana, realisasi vs target, laporan dan panel verifikasi.

### Tab Termin & Pembayaran
Daftar termin dengan syarat pencairan, tagihan, approval dan transaksi bayar yang dapat ditelusuri.

### Tab Pemeriksaan & BAST
Permintaan pemeriksaan, checklist, temuan, inspeksi ulang, dokumen BAST dan status persetujuan.

### Tab Evaluasi Vendor
Indikator berbobot, bukti pendukung, komentar penilai, hasil per periode, dan status pengesahan.

### Tab Riwayat
Timeline lintas modul yang menyatukan semua aksi penting dengan filter jenis aktivitas.

---

## 19. Rencana Implementasi Bertahap

**Fase 1 — MVP:**
- Daftar & Detail Kontrak.
- Milestone dan laporan progres + verifikasi.
- Setup termin dan pencatatan tagihan/pembayaran.
- Pemeriksaan dan BAST.
- Dokumen dan audit trail dasar.

**Fase 2 — Pengendalian:**
- Addendum, baseline & revisi.
- Ketergantungan termin ke BAST/progres.
- Garansi, retensi, klaim dan notifikasi.
- Integrasi sistem keuangan dan gudang/aset.

**Fase 3 — Kinerja & Analitik:**
- Evaluasi vendor terstruktur.
- Dashboard portofolio kontrak dan indikator risiko.
- Rekap kinerja vendor lintas kontrak dan histori penilaian.

---

## 20. Keputusan Desain yang Perlu Ditetapkan Saat Implementasi

1. Apakah seluruh kontrak mengikuti alur persetujuan yang sama atau berdasarkan nilai/jenis kontrak?
2. Apakah progress dinilai berdasarkan bobot, volume, deliverable, atau gabungannya per jenis kontrak?
3. Apakah pembayaran dilakukan di sistem ini atau hanya disinkronkan dari keuangan?
4. Apakah BAST membutuhkan tanda tangan elektronik dan berapa tingkat persetujuannya?
5. Bagaimana konfigurasi uang muka, retensi, pajak, denda dan jaminan berdasarkan kontrak?
6. Siapa berwenang mengesahkan penilaian vendor dan bagaimana hasilnya digunakan?
7. Apakah kontrak sederhana berbasis PO perlu workflow ringkas dibanding kontrak proyek?

---

> **Kesimpulan desain:** Contract Management adalah pusat pelaksanaan kontrak pasca pengadaan, dengan **Monitoring Pekerjaan, Termin & Pembayaran, Pemeriksaan & BAST, serta Evaluasi Kinerja Vendor** sebagai empat domain inti. Addendum, garansi, dokumen dan audit trail berfungsi sebagai kapabilitas pendukung yang menjaga konsistensi proses, pengendalian, dan keterlacakan.
