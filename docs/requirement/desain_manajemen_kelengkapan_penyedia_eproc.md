# Spesifikasi Modul Manajemen Kelengkapan Penyedia & Persyaratan Tender

> **Proyek:** e-Procurement  
> **Status:** Draft rancangan fungsional dan teknis (v1.0)  
> **Penyelarasan 31 Oktober 2026:** nama tabel di dokumen ini konseptual. Implementasi memakai `vendor_requirement_type`, `vendor_requirement`, `vendor_dokumen`, dan `tender_requirement_type`. Rumus kelengkapan hidup di `evaluateOnboarding` (`apps/mod/_shared/eprocVendorRequirementRules.ts`) dan dipakai profil serta penawaran. Ambang aktivasi tetap `vendor_activation_min_percent`. Angka 90% pada dokumen ini hanya contoh, bukan konstanta kode.  
> **Ruang lingkup:** Profil Vendor, Onboarding, Verifikasi Kelengkapan, Persyaratan Tender, E-Bidding, dan Evaluasi Tender.

## 1. Latar Belakang

Sistem e-Procurement memiliki dua modul yang telah tersedia:

1. **Profil Vendor** — digunakan penyedia untuk mengelola identitas, data, dan dokumen perusahaan.
2. **Onboarding Vendor** — digunakan pengadaan/pihak berwenang untuk meninjau kelengkapan serta memutuskan aktivasi vendor.

Kebutuhan yang akan dibangun:

- Vendor melengkapi data/dokumen ketika mendaftar.
- Setiap item kelengkapan dapat ditinjau satu per satu, dengan riwayat dan catatan peninjauan.
- Perubahan pada dokumen yang pernah disetujui menghasilkan **versi baru** dan peninjauan baru; versi sebelumnya tidak ditimpa.
- Kelengkapan tertentu dihitung dalam **persentase kelengkapan vendor**.
- Vendor dapat aktif apabila memenuhi kebijakan onboarding (contoh: **minimal 90% kelengkapan terverifikasi** dan seluruh persyaratan kritis terpenuhi).
- Pengadaan memilih persyaratan untuk setiap tender dari sebuah katalog, termasuk dokumen yang berasal dari Profil Vendor serta dokumen khusus tender.
- Saat bidding, sistem mengisi otomatis persyaratan dari Profil Vendor apabila tersedia versi yang memenuhi aturan.
- Jika dokumen profil belum tersedia/tidak memenuhi syarat, persyaratan dengan mode `PROFILE_OR_UPLOAD` dapat diunggah langsung pada E-Bidding.
- Upload dari E-Bidding **otomatis membuat/memperbarui kelengkapan di Profil Vendor** dan masuk antrean verifikasi yang sama.
- **Verifikasi dokumen dilakukan satu kali per versi** dan hasilnya digunakan bersama oleh Profil Vendor dan E-Bidding; **evaluasi pemenuhan tender tetap berbeda** dari verifikasi dokumen.
- Berkas dan aturan yang diajukan dalam suatu penawaran harus dapat diaudit walaupun Profil Vendor berubah setelahnya.

## 2. Prinsip Arsitektur

1. **Single source of truth:** data dan file kelengkapan vendor berada dalam satu *Vendor Document Repository*.
2. **Dua katalog master:** Master Kelengkapan Vendor dan Master Persyaratan Tender adalah entitas terpisah.
3. **Mapping fleksibel:** satu persyaratan tender dapat merujuk satu/lebih jenis kelengkapan; satu jenis kelengkapan dapat dipakai beberapa persyaratan.
4. **Upload dua jalur:** vendor dapat mengisi kelengkapan melalui Profil Vendor atau melalui E-Bidding (jika sumber persyaratan memperbolehkan).
5. **Satu proses verifikasi:** yang dinilai adalah **versi kelengkapan**, bukan layar/modul asal upload. Keputusan verifikasi tidak diduplikasi.
6. **Dua jenis keputusan:** `DOCUMENT_VERIFICATION` untuk keabsahan dokumen vendor dan `TENDER_EVALUATION` untuk kesesuaian terhadap aturan tender.
7. **Versioning + immutable reference:** penawaran yang telah disubmit mengunci referensi versi dan aturan yang berlaku saat submit.
8. **Kebijakan terkonfigurasi:** ambang aktivasi, syarat wajib, pola auto-pick, dan izin submit sambil menunggu verifikasi harus bisa diatur.

### 2.1 Diagram konteks

```mermaid
flowchart TD
    MC[Master Kelengkapan Vendor] --> VR[Repository Kelengkapan Vendor]
    MP[Master Persyaratan Tender] --> MAP[Mapping Persyaratan - Kelengkapan]
    MC --> MAP
    MAP --> TR[Persyaratan per Tender]

    PV[Profil Vendor] <--> VR
    EB[E-Bidding] <--> VR
    TR --> EB

    VR --> DV[Verifikasi Dokumen Terpusat]
    DV --> PV
    DV --> EB
    EB --> BE[Evaluasi Penawaran Tender]

    OB[Onboarding Vendor] --> DV
    OB --> VA[Status Aktivasi Vendor]
    DV --> VA
```

> Keterangan: panah dari verifikasi ke modul menunjukkan pemakaian hasil verifikasi dari sumber data yang sama, bukan pembuatan review terpisah.

## 3. Pemisahan Konsep

| Konsep | Makna | Contoh |
|---|---|---|
| **Master Kelengkapan Vendor** | Jenis data/dokumen yang dapat/harus dimiliki vendor | NIB, Akta Pendirian, Akta Perubahan, NPWP, Laporan Keuangan |
| **Master Persyaratan Tender** | Jenis persyaratan yang dapat dipilih pengadaan | Akta Perusahaan, Laporan Keuangan Dua Tahun, Penawaran Teknis |
| **Mapping** | Sumber kelengkapan profil untuk sebuah persyaratan tender | Akta Perusahaan → Akta Pendirian + Akta Perubahan (jika ada) |
| **Repository Vendor** | Item kelengkapan aktual, isi, metadata, lampiran, dan versi vendor | Akta Perubahan vendor ABC versi 2 |
| **Verifikasi Dokumen** | Pemeriksaan keabsahan/kelayakan umum atas versi dokumen | Akta versi 2 disetujui oleh unit berwenang |
| **Persyaratan per Tender** | Pilihan master beserta aturan khusus dan snapshot saat tender diumumkan | Laporan Keuangan 2024 dan 2025 |
| **Pemenuhan saat Bidding** | Hubungan satu persyaratan ke satu/lebih versi/file yang diajukan | Akta Perusahaan → versi Akta Pendirian #11 + Perubahan #35 |
| **Evaluasi Tender** | Pemeriksaan substansi pemenuhan aturan tender | NIB legal tetapi KBLI tidak sesuai paket pengadaan |

## 4. Master Kelengkapan Vendor

### 4.1 Tabel `vendor_requirement_groups`

| Field | Tipe konseptual | Keterangan |
|---|---|---|
| `id` | UUID/BIGINT | PK |
| `code` | VARCHAR | Unik, contoh `LEGAL`, `TAX`, `FINANCE` |
| `name` | VARCHAR | Nama kelompok |
| `sort_order` | INT | Urutan tampil |
| `is_active` | BOOLEAN | Status |

### 4.2 Tabel `vendor_requirement_types`

| Field | Tipe konseptual | Keterangan |
|---|---|---|
| `id` | UUID/BIGINT | PK |
| `group_id` | FK | Kelompok kelengkapan |
| `code` | VARCHAR | Kode unik: `NIB`, `AKTA_PENDIRIAN`, dll. |
| `name` | VARCHAR | Label ditampilkan |
| `input_type` | ENUM | `FORM`, `FILE`, `FORM_FILE` |
| `is_repeatable` | BOOLEAN | Dapat memiliki lebih dari satu entri (izin, tahun laporan, akta perubahan) |
| `validity_type` | ENUM | `NONE`, `EXPIRY_DATE`, `PERIOD` |
| `requires_review` | BOOLEAN | Memerlukan verifikasi umum |
| `is_onboarding_required` | BOOLEAN | Wajib secara default saat onboarding; dapat dikondisikan |
| `is_counted` | BOOLEAN | Dihitung dalam progres profil |
| `default_weight` | DECIMAL | Bobot kelengkapan, default 1 |
| `is_critical` | BOOLEAN | Harus terpenuhi walaupun ambang % tercapai |
| `form_schema_json` | JSON | Definisi metadata/validasi input |
| `applicability_rules_json` | JSON | Jenis vendor/badan usaha/aturan kondisional |
| `review_workflow_key` | VARCHAR | Kunci workflow verifikasi yang dapat dikonfigurasi |
| `is_active` | BOOLEAN | Aktif/tidak |

Contoh data:

| Code | Nama | Format | Repeatable | Onboarding | Dihitung | Kritis |
|---|---|---|---|---|---|---|
| `NIB` | Nomor Induk Berusaha | FORM_FILE | Tidak | Ya | Ya | Ya |
| `AKTA_PENDIRIAN` | Akta Pendirian | FORM_FILE | Tidak | Ya | Ya | Ya |
| `AKTA_PERUBAHAN` | Akta Perubahan | FORM_FILE | Ya | Kondisional | Ya | Tidak |
| `NPWP` | NPWP Perusahaan | FORM_FILE | Tidak | Ya | Ya | Ya |
| `LAP_KEUANGAN` | Laporan Keuangan | FORM_FILE | Ya, per periode | Ya | Ya | Tidak |
| `IZIN_USAHA` | Izin Usaha Lain | FORM_FILE | Ya | Kondisional | Opsional | Tidak |
| `ISO` | Sertifikasi ISO | FORM_FILE | Ya | Tidak | Tidak | Tidak |

**Catatan desain:** atribut seperti `is_onboarding_required`, `is_counted`, dan `is_critical` merupakan default katalog. Bila berbeda menurut jenis perusahaan, kategori vendor, atau kebijakan periode tertentu, simpan override pada `vendor_requirement_rules` (opsional) alih-alih membuat jenis kelengkapan duplikat.

### 4.3 Penanganan “tidak memiliki dokumen”

Beberapa dokumen bersifat kondisional. Contoh: vendor belum pernah melakukan perubahan akta, sehingga **tidak memiliki Akta Perubahan**.

- Sediakan jawaban terstruktur, contoh `has_akta_changes = false`, bukan sekadar membiarkan file kosong.
- Jawaban **Tidak Ada/Tidak Berlaku** dapat membutuhkan deklarasi dan verifikasi.
- Status `NOT_APPLICABLE` adalah hasil penentuan relevansi yang terverifikasi, bukan otomatis dianggap “sudah mengunggah”.
- Jika tender secara sah meminta bukti tertentu yang tidak tersedia, pemenuhannya tetap harus diperiksa menurut aturan tender.

## 5. Master Persyaratan Tender

### 5.1 Tabel `tender_requirement_groups`

Kelompok persyaratan, contohnya `ADMINISTRASI`, `TEKNIS`, dan `HARGA`. Kelompok ini **tidak harus sama** dengan kelompok kelengkapan profil.

### 5.2 Tabel `tender_requirement_types`

| Field | Tipe konseptual | Keterangan |
|---|---|---|
| `id` | UUID/BIGINT | PK |
| `group_id` | FK | Kategori persyaratan tender |
| `code` | VARCHAR | Kode persyaratan |
| `name` | VARCHAR | Nama persyaratan |
| `source_mode` | ENUM | `PROFILE_ONLY`, `PROFILE_OR_UPLOAD`, `TENDER_UPLOAD` |
| `default_required` | BOOLEAN | Default wajib |
| `submission_envelope` | ENUM | `ADMIN`, `TECHNICAL`, `FINANCIAL`, sesuai metode tender |
| `default_rules_json` | JSON | Aturan validasi default |
| `is_active` | BOOLEAN | Status |

**Definisi `source_mode`:**

| Mode | Perilaku | Masuk Profil Vendor? |
|---|---|---|
| `PROFILE_ONLY` | Memilih versi yang ada di profil. Bila belum tersedia, vendor melengkapi lewat modul Profil Vendor (dapat ditautkan dari bidding). | Ya, via Profil Vendor |
| `PROFILE_OR_UPLOAD` | Mengambil versi profil yang memenuhi syarat; bila tidak ada atau vendor perlu pembaruan, upload langsung di bidding membuat versi repository profil. | **Ya, otomatis** |
| `TENDER_UPLOAD` | Upload khusus penawaran/tender, tidak menjadi kelengkapan umum vendor. | Tidak |

> Untuk `PROFILE_OR_UPLOAD`, upload di E-Bidding **selalu ditulis ke repository yang sama**, tidak disimpan sebagai “file bayangan” di tender. File yang belum diverifikasi tetap ditandai `PENDING_REVIEW`.

Contoh:

| Code | Nama | Mode | Kategori |
|---|---|---|---|
| `REQ_NIB` | NIB | PROFILE_OR_UPLOAD | ADMIN |
| `REQ_AKTA` | Akta Perusahaan | PROFILE_OR_UPLOAD | ADMIN |
| `REQ_NPWP` | NPWP | PROFILE_OR_UPLOAD | ADMIN |
| `REQ_LK` | Laporan Keuangan | PROFILE_OR_UPLOAD | ADMIN |
| `REQ_IZIN` | Izin Usaha Tertentu | PROFILE_OR_UPLOAD | ADMIN |
| `REQ_TEKNIS` | Penawaran Teknis | TENDER_UPLOAD | TECHNICAL |
| `REQ_HARGA` | Penawaran Harga | TENDER_UPLOAD | FINANCIAL |

### 5.3 Tabel mapping `tender_requirement_vendor_maps`

Mapping dibuat pada **level jenis dokumen**, bukan file vendor tertentu.

| Field | Tipe konseptual | Keterangan |
|---|---|---|
| `id` | UUID/BIGINT | PK |
| `tender_requirement_type_id` | FK | Ke master persyaratan tender |
| `vendor_requirement_type_id` | FK | Ke master kelengkapan vendor |
| `group_key` | VARCHAR | Kelompok logika pada satu persyaratan, mis. `AKTA` |
| `match_operator` | ENUM | `ALL`, `ANY`, `CONDITIONAL` (aturan gabungan; tidak cukup sekadar join) |
| `condition_json` | JSON | Contoh: Akta Perubahan wajib **jika pernah berubah** |
| `is_active` | BOOLEAN | Status |

Contoh mapping:

| Persyaratan | Kelengkapan Sumber | Aturan |
|---|---|---|
| `REQ_NIB` | `NIB` | Satu versi aktif yang sah |
| `REQ_AKTA` | `AKTA_PENDIRIAN` | Wajib |
| `REQ_AKTA` | `AKTA_PERUBAHAN` | Wajib jika vendor pernah mengubah akta; pilih perubahan terbaru yang berlaku |
| `REQ_LK` | `LAP_KEUANGAN` | Periode yang diminta tender |
| `REQ_IZIN` | `IZIN_USAHA` | Jenis/klasifikasi izin yang diminta tender |
| `REQ_TEKNIS` | — | Upload khusus tender |
| `REQ_HARGA` | — | Upload khusus tender |

**Aturan integritas:**

- `TENDER_UPLOAD` tidak memiliki mapping ke kelengkapan vendor.
- `PROFILE_ONLY` dan `PROFILE_OR_UPLOAD` harus memiliki mapping sumber yang dapat ditentukan dengan jelas.
- Jika suatu persyaratan memerlukan beberapa dokumen, hasil pemenuhannya bisa terdiri dari **beberapa versi dokumen**.
- Untuk `PROFILE_OR_UPLOAD` yang mapping-nya ke banyak jenis, UI harus meminta vendor memilih **jenis kelengkapan tujuan** yang akan diunggah, bukan menebaknya hanya dari nama file.
- Aturan (`ALL`, `ANY`, kondisi) sebaiknya disimpan sebagai ekspresi komposit yang tervalidasi ketika kompleks; kolom `match_operator` di atas adalah bentuk sederhana, bukan engine logika lengkap.

## 6. Struktur Data Repository Vendor

### 6.1 `vendor_requirements`

Mewakili instansi jenis kelengkapan milik vendor, termasuk beberapa entri jika `is_repeatable = true`.

| Field | Keterangan |
|---|---|
| `id` | PK |
| `vendor_id` | Vendor pemilik |
| `vendor_requirement_type_id` | Jenis kelengkapan |
| `instance_key` | Identitas entri (mis. tahun `2025` atau nomor izin) |
| `latest_version_id` | Versi paling baru, bisa masih dalam review |
| `approved_version_id` | Versi terakhir disetujui dan masih tercatat sebagai approved |
| `applicability_status` | `APPLICABLE`, `NOT_APPLICABLE`, `UNDETERMINED` |
| `created_at`, `updated_at` | Audit |

Untuk item non-repeatable, batasi satu record aktif per pasangan vendor dan jenis. Untuk repeatable, buat kunci unik sesuai `instance_key`.

### 6.2 `vendor_requirement_versions`

| Field | Keterangan |
|---|---|
| `id` | PK (ID versi immutable) |
| `vendor_requirement_id` | FK item kelengkapan |
| `version_number` | Nomor versi bertambah |
| `metadata_json` | Data formulir versi ini |
| `file_id` | Referensi ke file immutable; bila multi-file pakai tabel detail `version_files` |
| `source_context` | `PROFILE`, `BIDDING` |
| `source_bid_submission_id` | Asal upload bidding, bila ada; dapat menggunakan `source_bid_draft_id` sebelum submit |
| `review_status` | `DRAFT`, `PENDING_REVIEW`, `IN_REVIEW`, `REVISION_REQUIRED`, `APPROVED`, `REJECTED` |
| `effective_from`, `expires_at` | Periode keberlakuan bila ada |
| `submitted_at`, `reviewed_at` | Waktu penting |
| `created_by`, `created_at` | Audit |

**Catatan:** satu versi yang telah diajukan tidak diubah file/metadata-nya. Perbaikan membuat versi baru. Penyimpanan file harus tetap tersedia untuk audit tender sebelumnya.

### 6.3 `vendor_requirement_reviews`

| Field | Keterangan |
|---|---|
| `id` | PK |
| `vendor_requirement_version_id` | FK versi yang dinilai |
| `workflow_instance_id` | FK ke mesin workflow reusable (jika digunakan) |
| `reviewer_user_id` | Pengambil keputusan |
| `reviewer_unit_id` | Unit/jabatan reviewer |
| `decision` | `APPROVE`, `REVISION_REQUIRED`, `REJECT` |
| `notes` | Catatan reviewer |
| `decided_at` | Waktu keputusan |

Satu versi dapat memiliki beberapa *review actions* bila alur melibatkan lebih dari satu unit. Namun, status akhir `APPROVED` versi harus berasal dari **satu workflow verifikasi yang selesai**, bukan dari dua antrean verifikasi terpisah pada Profil dan Tender.

### 6.4 Dua makna “aktif”

- **Approved** = telah diverifikasi secara umum.
- **Usable** = approved **dan** masih berlaku, tidak dicabut, serta memenuhi kebijakan penggunaan.

Karena itu `approved_version_id` belum otomatis merupakan versi yang layak dipakai. Resolver dokumen harus mengecek validitas waktu, status pencabutan, dan kecocokan aturan tender.

## 7. Aktivasi Vendor & Perhitungan Persentase

### 7.1 Indikator dipisah

1. **Kelengkapan Profil:** persentase item relevan yang isinya lengkap, tanpa harus approved.
2. **Kelengkapan Terverifikasi:** persentase item relevan yang sudah memiliki versi approved dan usable atau pengecualian yang sah.
3. **Pemenuhan Persyaratan Tender:** indikator terpisah, dihitung dari persyaratan tender tersebut.

Rumus berbobot:

```text
persentase = 100 × jumlah_bobot_item_memenuhi / jumlah_bobot_item_relevan_dan_dihitung
```

Contoh kebijakan:

```yaml
vendor_activation_policy:
  minimum_verified_completion_percent: 90
  all_critical_requirements_must_pass: true
  pending_review_counts_as_verified: false
  rejected_counts_as_verified: false
  not_applicable_handling: exclude_from_denominator_after_validation
```

**Hasil:** Vendor ABC dapat `ACTIVE` pada 90%, walaupun Akta Perubahan belum ada, **jika** dokumen tersebut bukan persyaratan kritis yang wajib dalam situasi ABC dan aturan N/A/kelengkapan lain membolehkan. Persyaratan tender bisa tetap meminta Akta Perubahan sesuai kondisi yang dibenarkan.

Status vendor aktif tidak otomatis dicabut setiap kali ada perubahan dokumen. Jika sebuah dokumen kritis kedaluwarsa, dicabut, atau menjadi tidak sah, evaluasi kebijakan dapat mengubah status vendor (mis. `NEEDS_ATTENTION`/`SUSPENDED`) menurut aturan organisasi.

## 8. Persyaratan per Tender

### 8.1 `tender_requirements`

| Field | Keterangan |
|---|---|
| `id` | PK |
| `tender_id` | FK tender |
| `requirement_type_id` | FK master tender; nullable untuk ad-hoc |
| `name_snapshot` | Nama pada saat diterapkan |
| `source_mode_snapshot` | Mode sumber yang dipilih |
| `is_required` | Wajib/tidak |
| `validation_rules_json` | KBLI, periode, klasifikasi, masa berlaku, batas file, dll. |
| `submission_envelope` | Administrasi, Teknis, Harga |
| `sort_order` | Urutan |
| `published_at` | Penanda versi aturan yang telah dipublikasikan |

### 8.2 `tender_requirement_sources`

Snapshot dari mapping master saat persyaratan tender diterbitkan. Isinya `tender_requirement_id`, `vendor_requirement_type_id`, `logic_group`, `condition_json`, serta urutan. Tujuan: perubahan Master Persyaratan Tender atau mapping global **tidak retroaktif** terhadap tender yang sudah berjalan.

### 8.3 Aturan spesifik contoh

| Persyaratan | Aturan di tender |
|---|---|
| NIB | KBLI terkait pengadaan harus ada |
| Akta Perusahaan | Akta Pendirian + Akta Perubahan terakhir jika perubahan pernah dilakukan |
| Laporan Keuangan | Tahun buku 2024 dan 2025 |
| Penawaran Teknis | PDF wajib, batas ukuran sesuai konfigurasi |
| Penawaran Harga | Upload pada envelope harga sesuai mekanisme pembukaan |

## 9. Alur E-Bidding: Auto-Pick dan Upload ke Profil

### 9.1 Resolver persyaratan

Saat vendor membuka persyaratan tender:

1. Baca snapshot `tender_requirements` dan `tender_requirement_sources`.
2. Untuk setiap sumber profil, cari item `vendor_requirements` yang sesuai milik vendor.
3. Cari **versi** yang memenuhi kondisi: approved, usable, berlaku, metadata/klasifikasi cocok, periode cocok.
4. Bila tersedia, **auto-select** versi yang cocok (vendor dapat melihat referensi, tanggal, serta versi; aturan apakah boleh mengganti pilihan dapat dikonfigurasi).
5. Bila tidak tersedia dan mode `PROFILE_OR_UPLOAD`, tampilkan form upload berdasarkan schema **jenis kelengkapan tujuan**, bukan hanya file picker.
6. Setelah upload berhasil, buat/update `vendor_requirements`, buat `vendor_requirement_versions` baru, dan tautkan ke pemenuhan tender.
7. Ajukan **satu** workflow verifikasi dokumen. Profil Vendor dan E-Bidding menampilkan status dari versi yang sama.
8. Jalankan validasi pemenuhan tender secara terpisah; tidak semua dokumen approved pasti cocok untuk tender.

### 9.2 Contoh kasus: Vendor ABC aktif pada 90%

**Kondisi awal**

- Vendor ABC `ACTIVE`, progres terverifikasi 90%.
- NIB dan Akta Pendirian sudah approved.
- Akta Perubahan belum ada di profil.
- Tender TDR-001 memiliki persyaratan Akta Perubahan (misalnya vendor telah melakukan perubahan akta).
- Persyaratan `REQ_AKTA` memakai `PROFILE_OR_UPLOAD`.

**Alur**

1. E-Bidding tidak menemukan Akta Perubahan yang usable → label **Belum tersedia**.
2. Vendor mengisi nomor akta, tanggal, dan file melalui E-Bidding.
3. Backend membuat entry Akta Perubahan pada repository vendor beserta versi `v1` (asal `BIDDING`).
4. Entry tersebut langsung terlihat di Profil Vendor sebagai **Menunggu Verifikasi**, bukan Approved.
5. Dibuat satu tugas `DOCUMENT_VERIFICATION` sesuai unit/jabatan yang dikonfigurasi.
6. Reviewer yang berwenang menyetujui versi `v1` → status verifikasi langsung konsisten di Profil Vendor dan E-Bidding.
7. Progres terverifikasi vendor dihitung ulang; dapat menjadi 100% sesuai bobot dan relevansi.
8. Reviewer evaluasi tender menilai **kesesuaian Akta Perubahan untuk tender tersebut** sebagai keputusan tersendiri.

```mermaid
sequenceDiagram
    actor V as Vendor
    participant B as E-Bidding
    participant R as Repository Vendor
    participant W as Workflow Verifikasi
    participant P as Profil Vendor
    participant E as Evaluasi Tender

    V->>B: Buka persyaratan Akta Perubahan
    B->>R: Cari versi approved dan usable
    R-->>B: Tidak ada
    V->>B: Isi metadata + upload file
    B->>R: Simpan item/versi dari BIDDING
    R-->>B: version_id = 501 (PENDING_REVIEW)
    R-->>P: Versi 501 tampil pada profil
    B->>W: Ajukan verifikasi untuk versi 501
    W-->>R: APPROVED untuk versi 501
    R-->>B: Status dokumen = APPROVED
    R-->>P: Status dokumen = APPROVED
    B->>E: Referensikan versi 501 sebagai pemenuhan
    E->>E: Periksa aturan khusus tender
```

### 9.3 Aturan submit saat verifikasi belum selesai

Sediakan kebijakan **per tender/per persyaratan**:

- `REQUIRE_APPROVED_BEFORE_SUBMIT`: belum approved → submit ditahan.
- `ALLOW_PENDING_AT_SUBMIT`: versi `PENDING_REVIEW` boleh dilampirkan pada penawaran, tetapi statusnya **provisional**, bukan memenuhi/lulus; penetapan hasil mengikuti aturan tender dan batas waktu.

Keputusan tersebut harus dibedakan dari batas akhir unggah. **File yang masuk setelah deadline tidak otomatis diperbolehkan mengganti penawaran**, sekalipun verifikasi dokumen berjalan setelah deadline. Dokumen penawaran harga/teknis tunduk pada mekanisme pembukaan dan kerahasiaan yang berlaku.

## 10. Model Pemenuhan Bidding

### 10.1 `bid_submissions`

Mencatat tender, vendor, tahapan penawaran, status draft/submitted/revised, serta timestamp. Jika ada revisi penawaran sebelum deadline, buat **revisi submission baru** atau versioned submission sesuai kebijakan.

### 10.2 `bid_requirement_fulfillments`

Satu baris untuk **satu dokumen sumber** yang dipakai memenuhi persyaratan; satu persyaratan dapat memiliki banyak baris (Akta Pendirian + Perubahan, atau laporan 2024 + 2025).

| Field | Keterangan |
|---|---|
| `id` | PK |
| `bid_submission_id` | FK submission atau revisinya |
| `tender_requirement_id` | FK persyaratan tender |
| `vendor_requirement_version_id` | FK versi repository, nullable untuk `TENDER_UPLOAD` |
| `tender_uploaded_file_id` | FK file khusus tender, nullable untuk sumber profil |
| `source_type` | `VENDOR_REPOSITORY` atau `TENDER_FILE` |
| `document_verification_status_snapshot` | Status verifikasi saat submit |
| `file_hash_snapshot` | Hash file untuk integritas |
| `submitted_at` | Waktu versi penawaran disampaikan |

Simpan validasi per persyaratan secara terpisah, misalnya `bid_requirement_assessments` berisi `bid_submission_id`, `tender_requirement_id`, `assessment_status`, `reason`, `assessed_by`, `assessed_at`. Ini **bukan** salinan approval dokumen profil.

**Aturan mutlak:** setelah submission difinalkan, referensi versi dan file tidak boleh berubah diam-diam. Jika Profil Vendor mengunggah v2 sesudahnya, penawaran yang telah disubmit tetap merujuk v1, kecuali ada proses revisi resmi yang membuat revisi submission.

## 11. Status dan Sinkronisasi Antar Modul

### 11.1 Status dokumen (per versi)

```text
DRAFT
  → PENDING_REVIEW
  → IN_REVIEW
  → APPROVED
  ↘ REVISION_REQUIRED / REJECTED
```

Ketika `REVISION_REQUIRED`, vendor membuat versi perbaikan baru. Versi yang dinilai tidak ditimpa.

### 11.2 Status pemenuhan persyaratan tender

| Status | Makna |
|---|---|
| `MISSING` | Sumber belum tersedia |
| `UPLOADED_PENDING_REVIEW` | Dokumen ada, belum approved |
| `DOCUMENT_APPROVED` | Approved secara umum; masih harus cek aturan khusus |
| `RULES_NOT_MET` | Dokumen tidak sesuai aturan tender |
| `READY_FOR_SUBMISSION` | Lolos validasi prasyarat submit |
| `SUBMITTED` | Dokumen/versi sudah masuk snapshot penawaran |
| `PASSED` / `FAILED` | Hasil evaluasi tender oleh evaluator, bukan status profil |

Gunakan status domain terpisah, jangan memaksakan semuanya ke satu kolom global. Misalnya approval profil tidak otomatis mengubah `FAILED` tender menjadi `PASSED`.

### 11.3 Implementasi sinkronisasi

- Kedua UI membaca `vendor_requirement_version_id` yang sama.
- Verifikasi menggunakan layanan tunggal `DocumentVerificationService` (atau workflow engine reusable).
- Setelah reviewer memutuskan, update status versi secara atomik, catat audit, dan terbitkan event mis. `vendor.document.approved`.
- Konsumen event: perhitungan persentase, notifikasi vendor, refresh status bidding, serta dashboard reviewer.
- Event harus **idempotent**; polling saat halaman dibuka atau pembacaan langsung database adalah fallback agar antarmodul tidak divergen.
- Jangan buat pekerjaan review kedua hanya karena dokumen diakses dalam tender; **review key** sebaiknya berbasis `version_id` + jenis workflow.
- Jika terdapat beberapa tender yang menggunakan versi dokumen yang sama, verifikasi dokumen tetap satu. Penilaian kesesuaian tender tetap per tender.

## 12. UX Modul yang Direkomendasikan

### 12.1 Sisi Vendor → Profil Vendor → Kelengkapan

- Kelompok per kategori, dengan progres **diisi** dan **terverifikasi**.
- Setiap item menunjukkan versi approved, versi terkini yang pending, masa berlaku, dan histori.
- Menampilkan sumber upload, contohnya: **Diunggah dari Tender TDR-001**.
- Action: tambah dokumen, perbarui, lihat review, lihat histori, atau nyatakan N/A apabila diizinkan.

### 12.2 Sisi Pengadaan → Onboarding Vendor

- Ringkasan registrasi dan status kelengkapan vendor.
- Daftar item lengkap/belum lengkap, dengan status review masing-masing.
- Keputusan aktivasi berdasarkan **ambang 90% + critical items + aturan lain**; tidak mengharuskan semua item 100%.
- Onboarding adalah **proses** dan tidak menyimpan duplikat file sendiri.

### 12.3 Sisi Pengadaan → Verifikasi Kelengkapan

- Antrean bersama berisi dokumen dari **Profil Vendor** dan **E-Bidding**.
- Filter berdasarkan vendor, kategori, jenis dokumen, unit reviewer, dan sumber upload.
- Review satu versi: metadata, pratinjau file, perbedaan dari versi approved, catatan, keputusan.
- Bila satu dokumen sedang dibutuhkan tender, tampilkan indikator keterkaitan, tetapi **jangan membuat approval baru**.

### 12.4 Sisi Pengadaan → Persiapan Tender → Persyaratan

- Pilih dari Master Persyaratan Tender atau buat persyaratan ad-hoc untuk tender.
- Tentukan `source_mode`, aturan relevansi/validitas, wajib/tidak, envelope, dan kebijakan dokumen pending.
- Untuk `PROFILE_OR_UPLOAD`, perlihatkan mapping dan format form yang dipakai apabila vendor upload dari bidding.
- Setelah tender dipublikasikan, konfigurasi dibekukan menjadi snapshot.

### 12.5 Sisi Vendor → E-Bidding → Pemenuhan Persyaratan

- Per persyaratan, tampilkan label: **Otomatis dari Profil**, **Perlu Pembaruan**, **Belum Ada**, **Menunggu Verifikasi**, **Siap**, atau **Tidak Sesuai Tender**.
- Jika sumber profil belum tersedia pada `PROFILE_OR_UPLOAD`, tampilkan form upload terintegrasi profil.
- Jelaskan eksplisit bahwa upload tersebut **juga memperbarui Profil Vendor**.
- Tampilkan tautan ke sumber dokumen dan status review yang sama.
- Untuk dokumen harga, gunakan mekanisme upload dan hak akses khusus sesuai tahap pembukaan/evaluasi.

## 13. API dan Layanan Konseptual

Endpoint di bawah hanya contoh kontrak, bukan URL final.

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/vendor-requirement-types` | Master kelengkapan |
| `GET` | `/tender-requirement-types` | Master persyaratan |
| `GET` | `/tender-requirement-types/{id}/mappings` | Mapping master |
| `GET` | `/vendors/{id}/requirements` | Kelengkapan aktual vendor |
| `POST` | `/vendors/{id}/requirements/{typeId}/versions` | Upload versi baru dari profil/bidding |
| `POST` | `/document-versions/{versionId}/submit-review` | Ajukan satu workflow review |
| `POST` | `/document-versions/{versionId}/review-actions` | Tindakan reviewer sesuai otorisasi |
| `GET` | `/tenders/{id}/requirements` | Snapshot aturan tender |
| `GET` | `/tenders/{id}/bids/{bidId}/requirement-resolutions` | Auto-resolve profil dan validasi |
| `POST` | `/tenders/{id}/bids/{bidId}/fulfillments` | Pilih/tautkan versi atau upload file tender |
| `POST` | `/tenders/{id}/bids/{bidId}/submit` | Validasi final dan snapshot submission |

**Transaksi penting saat upload dari bidding:**

1. Validasi izin vendor, tender, persyaratan, mode, dan deadline.
2. Simpan file melalui service file yang aman; terapkan kontrol ukuran, jenis file, dan pemindaian keamanan.
3. Dalam transaksi database: *upsert* item kelengkapan yang tepat, buat versi immutable, dan tautkan ke draft pemenuhan tender.
4. Buat/ajukan workflow verifikasi setelah penyimpanan berhasil (gunakan outbox/event untuk menghindari tugas review yatim atau ganda).
5. Semua langkah harus mendukung *idempotency key* untuk mencegah versi duplikat ketika retry.

## 14. ERD Konseptual

```mermaid
erDiagram
    VENDOR_REQUIREMENT_GROUPS ||--o{ VENDOR_REQUIREMENT_TYPES : contains
    VENDOR_REQUIREMENT_TYPES ||--o{ VENDOR_REQUIREMENTS : instantiates
    VENDORS ||--o{ VENDOR_REQUIREMENTS : owns
    VENDOR_REQUIREMENTS ||--o{ VENDOR_REQUIREMENT_VERSIONS : versioned_as
    VENDOR_REQUIREMENT_VERSIONS ||--o{ VENDOR_REQUIREMENT_REVIEWS : reviewed_by

    TENDER_REQUIREMENT_GROUPS ||--o{ TENDER_REQUIREMENT_TYPES : contains
    TENDER_REQUIREMENT_TYPES ||--o{ TENDER_REQUIREMENT_VENDOR_MAPS : maps_to
    VENDOR_REQUIREMENT_TYPES ||--o{ TENDER_REQUIREMENT_VENDOR_MAPS : mapped_from

    TENDERS ||--o{ TENDER_REQUIREMENTS : defines
    TENDER_REQUIREMENT_TYPES o|--o{ TENDER_REQUIREMENTS : selected_from
    TENDER_REQUIREMENTS ||--o{ TENDER_REQUIREMENT_SOURCES : freezes_source
    VENDOR_REQUIREMENT_TYPES ||--o{ TENDER_REQUIREMENT_SOURCES : source_type

    TENDERS ||--o{ BID_SUBMISSIONS : receives
    VENDORS ||--o{ BID_SUBMISSIONS : submits
    BID_SUBMISSIONS ||--o{ BID_REQUIREMENT_FULFILLMENTS : contains
    TENDER_REQUIREMENTS ||--o{ BID_REQUIREMENT_FULFILLMENTS : fulfilled_by
    VENDOR_REQUIREMENT_VERSIONS o|--o{ BID_REQUIREMENT_FULFILLMENTS : uses_version
    BID_REQUIREMENT_FULFILLMENTS ||--o{ BID_REQUIREMENT_ASSESSMENTS : evaluated_by
```

## 15. Contoh Tiga Skenario Penting

### Skenario A — Dokumen profil sudah approved

NIB v2 valid → E-Bidding otomatis memilih NIB v2 → tidak ada upload atau verifikasi ulang → tender tetap mengecek kecocokan KBLI dan aturan khusus tender.

### Skenario B — Dokumen belum ada, upload dari bidding

Akta Perubahan belum ada → vendor upload di E-Bidding (`PROFILE_OR_UPLOAD`) → repository membuat v1 berstatus pending → masuk antrean verifikasi terpusat → setelah approved, terlihat approved di Profil Vendor dan status verifikasi bidding → evaluasi tender memutuskan apakah sesuai.

### Skenario C — Vendor memperbarui dokumen ketika sudah ada penawaran

Penawaran sudah disubmit memakai NIB v2 → vendor upload NIB v3 di Profil Vendor → NIB v3 diverifikasi → Profil Vendor kini dapat memakai v3 → **penawaran lama tetap menunjuk v2**, kecuali ada proses revisi penawaran yang sah.

## 16. Kontrol Audit, Keamanan, dan Konsistensi

- Setiap versi menyimpan `created_by`, `source_context`, sumber tender (jika ada), timestamp, dan identitas file.
- Review menyimpan siapa, unit, jabatan, keputusan, catatan, dan waktu.
- File yang sudah direferensikan oleh penawaran yang disubmit tidak boleh ditimpa atau dihapus fisik sebelum akhir kebijakan retensi/audit.
- Verifikasi dokumen harus memeriksa otorisasi dan pemisahan tugas reviewer; jangan izinkan vendor menyetujui sendiri.
- Dokumen teknis dan harga harus mengikuti pengaturan envelope, kerahasiaan, dan waktu pembukaan; jangan menjadikan file harga sebagai dokumen profil umum.
- Perubahan terhadap master/mapping pada tender aktif harus melalui mekanisme amendemen yang tercatat, bukan otomatis merevisi snapshot.
- Job terjadwal dapat menandai dokumen yang kedaluwarsa atau perlu pembaruan, lalu menghitung ulang indikator kelengkapan.
- Simpan hash konten dan metadata file untuk memudahkan audit integritas.
- Verifikasi yang dilakukan setelah deadline tidak memberi hak diam-diam untuk menyisipkan file baru ke penawaran yang telah dikunci.

## 17. Urutan Implementasi yang Disarankan

### Fase 1 — Repository dan verifikasi terpusat

- Master kelengkapan + kelompok.
- Data/versi dokumen vendor, status dan histori.
- Review per versi, terhubung ke workflow engine yang sudah dimiliki.
- Indikator kelengkapan profil, terverifikasi, dan kebijakan aktivasi 90%.

### Fase 2 — Katalog persyaratan tender dan mapping

- Master persyaratan tender + tiga `source_mode`.
- Mapping master kelengkapan.
- Konfigurasi aturan dan snapshot persyaratan per tender.

### Fase 3 — E-Bidding dua arah

- Auto-resolve dokumen dari profil.
- Upload `PROFILE_OR_UPLOAD` menulis ke repository profil.
- Antrean verifikasi tunggal dan sinkronisasi status.
- Submit dan snapshot immutable.

### Fase 4 — Aturan lanjutan

- Pencocokan KBLI, periode laporan keuangan, izin/sertifikasi khusus.
- Kondisi `NOT_APPLICABLE` dan dokumen multi-entri yang kompleks.
- Evaluasi tender, multi-envelope, amendemen persyaratan, reminder masa berlaku, dashboard.

## 18. Kriteria Penerimaan (*Acceptance Criteria*)

1. Vendor aktif pada 90% dapat melihat item profil yang belum lengkap tanpa otomatis diblokir dari seluruh tender.
2. Tender dapat mewajibkan item yang belum dimiliki vendor.
3. Untuk `PROFILE_OR_UPLOAD`, vendor dapat upload dari E-Bidding; item/versi tersebut langsung muncul pada Profil Vendor.
4. Dokumen yang di-upload dari E-Bidding **tidak otomatis approved**.
5. Satu versi yang di-upload dari E-Bidding hanya memunculkan **satu** proses verifikasi kelengkapan.
6. Setelah versi approved, kedua modul menampilkan hasil verifikasi yang sama tanpa tindakan review kedua.
7. Dokumen approved yang tidak memenuhi syarat spesifik tender tetap dapat dinyatakan tidak memenuhi persyaratan tender.
8. Penawaran yang sudah disubmit menyimpan versi/file dan aturan yang berlaku saat submit.
9. Perubahan versi di Profil Vendor setelah submit tidak mengganti berkas penawaran lama secara otomatis.
10. File penawaran teknis/harga pada `TENDER_UPLOAD` tidak dipromosikan otomatis menjadi dokumen profil.
11. Semua keputusan reviewer dan asal upload dapat ditelusuri melalui audit trail.
12. Kebijakan submit untuk dokumen pending dapat dipilih secara eksplisit pada tender/persyaratan, bukan diasumsikan lulus.

---

## 19. Keputusan yang Masih Perlu Ditetapkan

Beberapa parameter berikut sebaiknya ditentukan sebelum implementasi final:

- Apakah ambang **90%** bersifat global, per kategori vendor, atau per klasifikasi/jenis badan usaha?
- Apakah semua dokumen `PROFILE_OR_UPLOAD` harus **approved sebelum submit**, atau beberapa boleh provisional?
- Siapa reviewer untuk tiap kategori: Pengadaan, Kepatuhan, Legal, Keuangan, atau kombinasi melalui workflow engine?
- Apakah satu jenis dokumen bisa dipenuhi oleh lebih dari satu entri (mis. laporan keuangan multi-tahun, izin multi-klasifikasi)? Rancangan ini sudah mengizinkan, tetapi UI perlu mengakomodasinya.
- Jika dokumen versi lama masih approved dan versi baru pending, apakah versi lama masih usable? Default yang disarankan: **ya**, kecuali ada pencabutan, ketidaksahan, kedaluwarsa, atau perubahan material yang meniadakan keberlakuannya.
- Bagaimana tata cara amendemen tender setelah publikasi untuk mengubah persyaratan/dokumen?

**Rekomendasi akhir:** jangan menyimpan dua set dokumen untuk Profil dan Tender. Simpan **satu repository berversi + satu verifikasi dokumen**, gunakan **dua master + tabel mapping**, lalu tautkan versi dokumen ke **snapshot pemenuhan tender**. Dengan arsitektur ini, dokumen yang masuk melalui E-Bidding dapat memperbarui profil tanpa merusak audit penawaran.
