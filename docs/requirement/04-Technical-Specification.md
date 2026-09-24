# Technical Specification
## Sistem E-Procurement — di atas FW-Integra 2026

| Info Dokumen | Keterangan |
|---|---|
| Versi | 0.11 (Perbaikan gap: komponen harga wajib harga_otomatis, validasi total bobot 100%) |
| Tanggal | September 2026 |
| Status | Draft — arsitektur & stack sudah konkret; detail modul akan berkembang saat development |
| Referensi | 01-BRD... v0.8, 02-PRD... v0.9, 03-FSD... v0.9, 05-Stage-Module-Architecture.md v0.8, `00-FW-INTEGRA-GUIDE.md`, `01-FW-INTEGRA-DB-RBAC.md`, `02-FW-INTEGRA-MODULE-DEVELOPMENT.md` |

> **Perubahan mendasar v0.4**: seluruh `[TBD-framework]` di v0.3 sekarang terjawab konkret oleh FW-Integra. Dokumen ini tidak lagi menyarankan pilihan teknis (PostgreSQL vs MySQL, dsb.) — semua sudah given oleh framework. Fokus dokumen bergeser ke: **pemetaan domain eProcurement menjadi modul FW-Integra**, konvensi RBAC per modul, skema tabel domain (lihat §6.0 untuk konvensi penamaan terkini), dan bagaimana Method & Stage Engine (dokumen 05) hidup di dalam batasan isolasi modul FW-Integra.

---

## 1. Tujuan Dokumen

Menerjemahkan FSD v0.3 menjadi peta modul FW-Integra yang konkret dan siap dipakai sebagai konteks spec-driven development di Cursor — termasuk daftar `module_id`, tabel domain, RBAC group/action, dan kontrak API sesuai konvensi framework.

## 2. Tech Stack (Given oleh FW-Integra — bukan pilihan)

| Layer | Teknologi | Catatan |
|---|---|---|
| Web | Vue 3 + Vite + PrimeVue + Pinia + Tailwind | Mengikuti pola SSOT `dev-ref-customer` (CRUD) / `dev-ref-dashboard-customer` (dashboard) |
| API | Node.js + Fastify + TypeScript + Knex | Satu proses API, dispatcher tunggal |
| Database | PostgreSQL | Baseline framework di `docs/database/fw26-postgres-structure.sql` + `fw26-postgres-data.sql` |
| Auth | JWT (HS256) + `fw_sessions` + `fw_jwt_revoked_jti` | `sub` token = `fw_users.user_id` |
| Authorization | RBAC database-driven (`fw_*`) | Group aktif per sesi, override user-level tersedia |
| Notifikasi | Modul bawaan `fw-notifikasi` | Domain reuse, bukan bangun ulang |
| Logging | `fw_log_activity` + Pino | Action tertentu ditandai `log=1` |
| Realtime (khusus Reverse Auction/Lelang) | `[TBD-framework]` — kemungkinan WebSocket (mis. Socket.IO/`ws`) atau polling interval pendek di atas dispatcher REST | Dibutuhkan untuk update leaderboard/rank live selama lelang berjalan (FSD-5.7) — dikonfirmasi ke tim framework apakah FW-Integra sudah punya kanal realtime bawaan atau perlu ditambahkan sebagai ekstensi khusus modul `bidding` |

## 3. Arsitektur Sistem

### 3.1 Pola Runtime (given oleh framework)

```
Browser (Vue) → login/boot
   → POST /api/m/{module_id}/{option}/{action}
   → Fastify dispatcher
   → verifikasi JWT → resolve session & group aktif
   → cek RBAC (action_id = {option}_{action})
   → load handler modul ({module_id}.ts)
   → query PostgreSQL (Knex)
   → response format FW (success/message/result/_req_id/_ts)
```

### 3.2 Modular Monolith, Bukan Microservice

Seluruh domain eProcurement hidup dalam **satu repo, satu proses API**. Istilah "service" pada dokumen BRD/PRD/FSD v0.3 (mis. "Config Engine", "Approval Engine") dipahami sebagai **bounded context kode di dalam `apps/mod/`**, bukan proses deploy terpisah.

### 3.3 Konsekuensi untuk Method & Stage Engine (dokumen 05)

FW-Integra **melarang modul saling impor kode atau saling panggil handler**. Ini berarti desain Stage Module Architecture v0.1 (yang mengasumsikan registry + event bus lintas modul bebas) perlu disesuaikan:

- **Stage Registry & Orchestrator hidup di DALAM satu modul** (`paket`), bukan sebagai lapisan lintas-modul yang berdiri sendiri.
- Modul lain yang perlu berinteraksi dengan tahap tertentu (mis. `bidding` untuk submission/ronde vendor, `kontrak` untuk BAST) **tidak memanggil handler `paket` secara langsung** — mereka membaca/menulis ke tabel domain bersama (`paket_tahap` dan tabel anak terkait) lewat query Knex mereka sendiri, sesuai pola yang diizinkan framework: *"handler modul melakukan query ke tabel lain selama tetap dari modulnya sendiri"*.
- Lihat **05-Stage-Module-Architecture.md v0.2** untuk detail lengkap penyesuaian ini.

## 4. Pemetaan Domain eProcurement → Modul FW-Integra

Berikut peta modul final, diturunkan dari FSD v0.3 dan disesuaikan aturan "kapan harus jadi modul terpisah" (§18, dokumen 02): *punya menu sendiri, action sendiri, tabel domain utama sendiri, aktor berbeda, atau lifecycle sendiri*.

| `module_id` | Tanggung Jawab | Aktor Utama | Kategori UI |
|---|---|---|---|
| `master-data` | Master metode, tahap, kriteria/syarat, dokumen per metode, jenis pengadaan, KBLI, kualifikasi/bentuk usaha | Admin Master Data | CRUD |
| `master-level-instansi` | Katalog tier instansi (Pusat / Regional / Cabang) | Admin Sistem / Admin Master Data | CRUD |
| `master-level` | Jenjang unit kerja per level instansi (Direksi / Bagian / Subbagian) | Admin Sistem / Admin Master Data | CRUD |
| `master-instansi` | Master instansi (akar struktur organisasi per tenant) | Admin Sistem / Admin Master Data | CRUD |
| `master-organisasi` | Unit kerja (tree), jabatan, penugasan pejabat (`user_jabatan`) | Admin Sistem / Admin Master Data | CRUD |
| `master-user-instansi` | Cakupan user ↔ instansi (`user_instansi`) | Admin Sistem / Admin Master Data | CRUD |
| `config-engine` | `TenantConfig`, `ProcurementMethod`, `MethodStageMapping` — konfigurasi mesin metode & tahap | Admin Sistem | CRUD |
| `plan` | Plan abstraction: RUP / RKAT / RKAP (CAPEX/OPEX), impor E-RKAP/RKAT | Unit Pemohon, Approver Rencana | CRUD |
| `prakondisi` | Izin Prinsip, Persetujuan Anggaran (modul on/off) | Unit Pemohon, Approver Prakondisi | CRUD |
| `request` | Purchase Request (form mandiri/embedded), submit approval | Unit Pemohon, Approver | CRUD |
| `vendor` | Registrasi, profil kualifikasi, verifikasi (3 model), blacklist, penilaian kinerja, helpdesk | Vendor, Admin/Tim Pengadaan | CRUD |
| `paket` | Procurement Request / paket: N:M ke `request` + plan-only, **Stage Orchestration Engine**, dokumen TOR/KAK/HPS | Tim Pengadaan, PIC | CRUD + workflow |
| `tender` | Sisi interaksi vendor (non-harga): halaman publik, invitation, aanwijzing, beauty contest | Vendor, Tim Pengadaan | CRUD |
| `bidding` | **e-Bidding** — mesin ronde dinamis untuk submission vendor (dokumen/informasi/harga/final, jumlah & jenis ronde bebas dikonfigurasi) dan Reverse Auction (Lelang) | Vendor, Tim Pengadaan | CRUD + realtime |
| `evaluasi` | Evaluasi administrasi/teknis/biaya, koreksi aritmatik, pascakualifikasi, **Mesin Metode Evaluasi dinamis** (Harga Terendah/Weighted Scoring/HEA-TKDN — lihat FSD-5.4.1), MPV, FPPMKL, negosiasi, sanggah | Tim Pengadaan, Tim Pemeriksa | CRUD |
| `penetapan` | Penetapan pemenang, Assign PIC (dengan/tanpa approval) | Tim Pengadaan, Approver | CRUD |
| `kontrak` | Objek Kontrak (3 pola penutupan: legal handoff / PO-SPK+Agreement+BAST / SPK sederhana), repository & versioning | Tim Pengadaan, Legal, Pemeriksa BAST | CRUD |
| `dashboard` | Dashboard Procurement/Vendor/Executive, Pending Approval lintas dokumen | Semua aktor | Dashboard |
| `laporan` | Rekap operasional (usulan, pengadaan, vendor, metode×jenis, kinerja, dsb.) | Executive, Tim Pengadaan | CRUD (read-only heavy) |
| `inventory` [Pluggable] | Manajemen Inventory — permintaan barang/stok internal (permintaan, stok, opname) | Unit Pemohon, Admin Gudang | CRUD |
| `customer` [Pluggable] | Manajemen Mitra/Customer (mitra non-vendor) | Admin Sistem | CRUD |

> **Catatan desain**: `paket` sengaja dijadikan pusat orkestrasi tahap karena tabel `paket_tahap` adalah *single source of truth* status tahap. Modul `tender`, `bidding`, `evaluasi`, `kontrak` adalah **titik interaksi** yang membaca/menulis ke tabel ini sesuai tanggung jawabnya masing-masing (misal `bidding` menulis `bidding_submission` saat vendor submit di suatu ronde, `kontrak` menulis `bast` saat BAST diajukan) — bukan memanggil `paket` secara langsung.

## 5. Struktur Folder (mengikuti konvensi FW-Integra)

```
apps/
├── web/                          # shell Vue (given oleh framework)
├── api/                          # Fastify + dispatcher (given oleh framework)
└── mod/
    ├── _shared/                  # helper lintas modul (notifikasi, feature flag, audit, workflow generic)
    ├── master-data/
    │   ├── master-data.ts
    │   └── master-data.vue
    ├── config-engine/
    │   ├── config-engine.ts
    │   └── config-engine.vue
    ├── plan/
    ├── prakondisi/
    ├── request/
    ├── request-edit/
    ├── request-view/
    ├── vendor/
    │   ├── vendor.ts
    │   ├── vendor.vue
    │   ├── components/
    │   └── helpers.ts
    ├── paket/
    │   ├── paket.ts          # dispatcher utama + Stage Orchestrator (lihat dok. 05)
    │   ├── paket.vue
    │   ├── stages/                 # KHUSUS: handler internal per tahap (bukan fw_modules terpisah)
    │   │   ├── registry.ts
    │   │   ├── aanwijzing/
    │   │   ├── bidding/            # tahap e-Bidding (ronde dinamis) — lihat dok. 05 §6.3
    │   │   ├── lelang/             # tahap Reverse Auction
    │   │   ├── mpv/
    │   │   └── ... (lihat dok. 05 §5)
    │   └── components/
    ├── tender/                # halaman publik, invitation, aanwijzing, beauty contest
    ├── bidding/               # mesin ronde e-Bidding + Reverse Auction (tabel domain, lihat §6.1)
    ├── evaluasi/
    ├── penetapan/
    ├── kontrak/
    ├── dashboard/
    ├── laporan/
    ├── inventory/            # add-on klien
    └── customer/             # add-on klien
docs/
├── database/
│   └── script/                    # SQL registrasi modul, idempoten
└── modules/
    ├── vendor/
    │   ├── SPEC.md
    │   └── CHANGELOG.md
    └── ... (satu folder per module_id, WAJIB)
```

## 6. Konvensi Database

### 6.0 Konvensi Penamaan (WAJIB diikuti seluruh tabel domain)

**Pola tabel:**
- Tabel utama satu entitas: `{entitas}` — tunggal, tanpa kata sambung. Contoh: `vendor`, `paket`, `kontrak`.
- Tabel perluasan atribut 1:1 (field tambahan yang jarang diakses/opsional, tidak perlu selalu ikut ter-load bersama query utama): `{entitas}_detail`. Contoh: `vendor_detail` menyimpan field profil lanjutan (NIB, akta, rekening bank, dsb.) terpisah dari `vendor` yang menyimpan field inti (nama, status, kategori).
- Tabel anak 1-ke-banyak (dokumen, riwayat, tiket, baris transaksi berulang): `{entitas}_{tujuan}`. Contoh: `vendor_dokumen`, `vendor_skor`, `paket_tahap`.
- Tabel penghubung banyak-ke-banyak: `{entitas_a}_{entitas_b}`. Contoh: `usulan_vendor` (usulan mengundang banyak vendor).

**Pola kolom:**
- Primary key **selalu** diprefiks nama entitas tunggal, bukan `id` polos: `vendor_id`, `paket_id`, `kontrak_id`, `usulan_id`. Ini berlaku juga pada tabel `_detail`/anak — PK tabel anak memakai nama entitasnya sendiri (mis. `vendor_dokumen` punya PK `vendor_dokumen_id`), sedangkan FK ke induk tetap memakai nama PK induk (`vendor_id`).
- Kolom bisnis/domain **selalu** diprefiks nama entitas + nama atribut dalam Bahasa Indonesia: `vendor_nama`, `vendor_alamat`, `vendor_npwp`, `paket_status`, `kontrak_nilai`. Ini berlaku konsisten agar `SELECT * FROM vendor JOIN vendor_detail USING (vendor_id)` langsung terbaca jelas kolom mana milik entitas apa tanpa perlu alias.
- Kolom audit **tidak** memakai prefiks entitas — tetap generik di semua tabel sesuai aturan FW-Integra (§6.2): `created_by`, `updated_by`, `approved_by`, `created_at`, `updated_at`.
- Kolom `tenant_id` (bila multi-tenant diterapkan di level baris) juga tidak diprefiks entitas — diperlakukan sebagai kolom sistem seperti kolom audit, bukan kolom bisnis.
- Kolom FK ke entitas lain memakai nama PK entitas yang dirujuk apa adanya (bukan disingkat/diubah): `paket` merujuk `request` lewat junction `paket_request` (dan opsional `plan_item` lewat `plan_item_id`), merujuk `metode` lewat kolom `metode_id`.

**Contoh penerapan pada `vendor` + `vendor_detail`:**

```sql
CREATE TABLE {schema}.vendor (
  vendor_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_nama       VARCHAR NOT NULL,
  vendor_npwp       VARCHAR UNIQUE,
  vendor_alamat     TEXT,
  vendor_kategori   VARCHAR[],
  vendor_status     VARCHAR DEFAULT 'draft', -- draft | active | blacklisted | deactivated | pending | rejected
  vendor_rating_rata NUMERIC(3,2),
  tenant_id         UUID NOT NULL,
  created_by        VARCHAR REFERENCES {schema}.fw_users(user_id),
  updated_by        VARCHAR REFERENCES {schema}.fw_users(user_id),
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE {schema}.vendor_detail (
  vendor_id            UUID PRIMARY KEY REFERENCES {schema}.vendor(vendor_id),
  vendor_nib            VARCHAR,
  vendor_akta_url        TEXT,
  vendor_pengurus        JSONB,
  vendor_rekening_bank   VARCHAR,
  vendor_kbli            VARCHAR[],
  vendor_bidang_usaha    VARCHAR,
  vendor_wilayah_layanan VARCHAR,
  updated_by             VARCHAR REFERENCES {schema}.fw_users(user_id),
  updated_at             TIMESTAMPTZ DEFAULT now()
);
```

### 6.1 Katalog Tabel per Modul

| Modul Pemilik | Tabel Domain (mengikuti konvensi §6.0) |
|---|---|
| `master-data` | `metode`, `tahap`, `metode_tahap`, `kriteria_evaluasi`, `dokumen_metode`, `jenis_pengadaan`, `kbli` |
| `master-level-instansi` | `instansi_level` |
| `master-level` | `organisasi_level` |
| `master-instansi` | `instansi` |
| `master-organisasi` | `organisasi`, `jabatan`, `user_jabatan` |
| `master-user-instansi` | `user_instansi` |
| `config-engine` | `tenant_config` |
| `plan` | `plan`, `plan_item` |
| `prakondisi` | `prinsip`, `prinsip_dokumen`, `anggaran`, `anggaran_dokumen` |
| `request` | `request`, `request_detail`, `request_lingkup`, `request_lingkup_item`, `request_dokumen`, `request_tim`, `request_vendor` |
| `vendor` | `vendor`, `vendor_detail`, `vendor_user`, `vendor_dokumen`, `vendor_verifikasi`, `vendor_blacklist`, `vendor_skor`, `vendor_tiket`, `vendor_riwayat` |
| `paket` | `paket`, `paket_detail`, `paket_tahap`, `paket_dokumen`, `paket_request` |
| `tender` | `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `beauty_contest` |
| `bidding` | `bidding_tipe_ronde`, `bidding_ronde`, `bidding_ronde_peserta`, `bidding_submission`, `bidding_submission_dokumen`, `lelang`, `lelang_bid` |
| `evaluasi` | `evaluasi_formula`, `evaluasi_metode`, `evaluasi_metode_komponen`, `evaluasi_skor`, `evaluasi_hasil`, `mpv`, `fppmkl`, `negosiasi`, `sanggah` |
| `penetapan` | `penetapan`, `pic` |
| `kontrak` | `kontrak`, `kontrak_versi`, `kontrak_legal`, `po_spk`, `agreement`, `bast`, `kick_off` |
| `inventory` [Pluggable] | `inventory`, `inventory_permintaan`, `inventory_mutasi` |
| `customer` [Pluggable] | `customer` |
| Lintas modul (Approval Engine) | `approval_matrix`, `approval_level`, `approval_instance`, `approval_tugas`, `approval_tautan_publik`, `approval_delegasi` |
| Lintas modul (Audit) | `audit_log` (append-only) |

**Ringkasan kolom kunci per tabel penting** (kolom audit `created_by/updated_by/approved_by/created_at/updated_at` berlaku di semua tabel transaksional, tidak ditulis ulang di tiap baris):

| Tabel | Kolom Kunci (selain PK & audit) |
|---|---|
| `metode` | `metode_kode`, `metode_nama`, `metode_deskripsi`, `metode_urutan`, `evaluasi_metode_id` (nullable — default profil metode evaluasi untuk metode pengadaan ini) |
| `jenis_pengadaan` | `jenis_pengadaan_nama`, `evaluasi_metode_id` (nullable — default fallback bila `metode.evaluasi_metode_id` kosong) |
| `tahap` | `tahap_kode`, `tahap_nama`, `tahap_kategori` |
| `metode_tahap` | `metode_id`, `tahap_id`, `metode_tahap_urutan`, `metode_tahap_wajib`, `metode_tahap_tampil_vendor` |
| `kriteria_evaluasi` | `tahap_id`, `kriteria_nama`, `kriteria_bobot`, `kriteria_kategori` |

> **Perbedaan `kriteria_evaluasi` vs `evaluasi_metode_komponen`**: `kriteria_evaluasi` dipakai untuk kriteria pass/fail atau skor di level **tahap individual** (mis. syarat lolos Prakualifikasi). `evaluasi_metode_komponen` dipakai khusus untuk komponen **penentuan pemenang** (formula `weighted_scoring`) yang menghasilkan `evaluasi_hasil` — dua konsep yang berbeda meski terlihat mirip, sengaja dipisah agar kriteria prakualifikasi tidak tercampur dengan komponen keputusan akhir pemenang.
| `plan` | `plan_tipe` (rup/rkat/rkap/none), `plan_tahun`, `unit_id` |
| `plan_item` | `plan_id`, `plan_item_nama`, `plan_item_pagu`, `plan_item_saldo`, `plan_item_status` (draft/dikirim/final), `plan_item_unit`, `jenis_pengadaan_id`, `metode_id`, uraian/jadwal/PIC form RUP, `plan_item_kategori` (capex/opex, tidak di form) |
| `prinsip` | `prinsip_judul`, `prinsip_deskripsi`, `prinsip_lokasi`, `prinsip_pagu`, `prinsip_status` |
| `anggaran` | `anggaran_judul`, `anggaran_status` |
| `instansi` | `instansi_kode`, `instansi_nama`, `instansi_singkat`, `instansi_alamat`, `parent_id`, `level_instansi_id` |
| `instansi_level` | `instansi_id`, `instansi_level_nama`, `instansi_level_sort` |
| `organisasi_level` | `instansi_level_id`, `organisasi_level_nama`, `organisasi_level_jabatan`, `organisasi_level_sort` |
| `organisasi` | `instansi_id`, `parent_id`, `organisasi_kode`, `organisasi_nama`, `organisasi_nama_singkat`, `level_sort`, `active` (unit kerja) |
| `jabatan` | `instansi_id`, `organisasi_id`, `jabatan_kode`, `jabatan_nama`, `jabatan_singkat`, `status_kepala`, `level_sort`, `active` |
| `user_jabatan` | `user_id`, `instansi_id`, `organisasi_id`, `jabatan_id`, `is_primary`, `active`, `waktu_mulai`, `waktu_selesai`, snapshot nama/kode |
| `user_instansi` | `user_id`, `instansi_id` (PK komposit — cakupan akses) |
| `request` | `unit_id`, `organisasi_id` (nullable FK unit kerja), `metode_id` (nullable — dikunci di `paket`), `jenis_pengadaan_id` (nullable), `plan_item_id` (nullable), `request_judul`, `request_deskripsi`, `request_nomor`, `request_tanggal`, `request_pic`, `request_kategori`, `request_lokasi`, `request_sumber_anggaran`, `request_kode_anggaran`, `request_pagu`, `request_hps`, `request_status` |
| `request_detail` | `request_id`, `request_justifikasi`, `request_penunjukan_ke`, `request_potensi_kenaikan_harga`, `request_target_pelaksanaan`, `request_jangka_waktu`, `request_jenis_kontrak`, `request_cara_pembayaran`, `request_tkdn`, `request_pic_teknis` |
| `request_lingkup` | `request_id`, `request_lingkup_nama`, `request_lingkup_uraian`, `request_lingkup_urutan` |
| `request_lingkup_item` | `request_lingkup_id`, `request_lingkup_item_nama`, `request_lingkup_item_qty`, `request_lingkup_item_satuan`, `request_lingkup_item_harga_satuan`, `request_lingkup_item_subtotal`, `request_lingkup_item_urutan` |
| `request_tim` | `request_id`, `user_id`, `request_tim_peran`, `request_tim_otomatis` |
| `request_vendor` | `request_id`, `vendor_id`, `request_vendor_diundang_pada` |
| `vendor` | `vendor_nama`, `vendor_npwp`, `vendor_alamat`, `vendor_kategori`, `vendor_status`, `vendor_rating_rata` |
| `vendor_detail` | `vendor_nib`, `vendor_akta_url`, `vendor_pengurus`, `vendor_rekening_bank`, `vendor_kbli`, `vendor_bidang_usaha`, `vendor_wilayah_layanan` |
| `vendor_user` | `vendor_id`, `user_id`, `vendor_user_peran`, `vendor_user_utama` |
| `vendor_dokumen` | `vendor_id`, `vendor_dokumen_jenis`, `vendor_dokumen_url`, `vendor_dokumen_berlaku_sampai` |
| `vendor_verifikasi` | `vendor_id`, `vendor_verifikasi_model`, `vendor_verifikasi_status`, `vendor_verifikasi_alasan` |
| `vendor_blacklist` | `vendor_id`, `vendor_blacklist_alasan`, `vendor_blacklist_mulai`, `vendor_blacklist_selesai`, `vendor_blacklist_status` |
| `vendor_skor` | `vendor_id`, `paket_id`, `vendor_skor_indikator` (JSONB), `vendor_skor_predikat` |
| `vendor_tiket` | `vendor_id`, `vendor_tiket_judul`, `vendor_tiket_deskripsi`, `vendor_tiket_status` |
| `vendor_riwayat` | `vendor_id`, `paket_id`, `vendor_riwayat_kejadian`, `vendor_riwayat_catatan` |
| `paket` | `plan_item_id` (nullable — plan-only / referensi), `metode_id`, `evaluasi_metode_id`, `paket_pic_user_id` (nullable), `paket_status`, `paket_hps`, `paket_tkdn` — sumber request lewat `paket_request` |
| `paket_request` | `paket_id`, `request_id`, `paket_request_qty` (nullable), `paket_request_nilai` (nullable); UNIQUE `(paket_id, request_id)` |
| `paket_detail` | `paket_id`, `paket_tanggal_mulai`, `paket_tanggal_publish`, `paket_tanggal_selesai` |
| `paket_tahap` | `paket_id`, `tahap_id`, `paket_tahap_urutan`, `paket_tahap_status`, `paket_tahap_dibuka_pada`, `paket_tahap_ditutup_pada` |
| `paket_dokumen` | `paket_id`, `paket_dokumen_jenis` (tor_kak/hps/undangan/berita_acara/hasil_evaluasi/dokumen_penetapan), `paket_dokumen_versi`, `paket_dokumen_url`, `paket_dokumen_rahasia` |
| `aanwijzing` | `paket_tahap_id`, `aanwijzing_jadwal`, `aanwijzing_lokasi`, `aanwijzing_notulen_url` |
| `aanwijzing_presensi` | `aanwijzing_id`, `vendor_id`, `aanwijzing_presensi_hadir` |
| `aanwijzing_tanya_jawab` | `aanwijzing_id`, `vendor_id`, `aanwijzing_pertanyaan`, `aanwijzing_jawaban` |
| `bidding_tipe_ronde` | `bidding_tipe_ronde_kode` (informasi/dokumen/harga/final — master, dapat ditambah tenant), `bidding_tipe_ronde_nama` |
| `bidding_ronde` | `paket_tahap_id`, `bidding_ronde_urutan`, `bidding_ronde_label` (teks bebas), `bidding_tipe_ronde_id`, `bidding_ronde_wajib_dokumen`, `bidding_ronde_wajib_harga`, `bidding_ronde_ceiling_otomatis`, `bidding_ronde_wajib_perbaikan_harga`, `bidding_ronde_mulai`, `bidding_ronde_selesai`, `bidding_ronde_status` |
| `bidding_ronde_peserta` | `bidding_ronde_id`, `vendor_id`, `bidding_ronde_peserta_status` (included/excluded/withdrawn) |
| `bidding_submission` | `bidding_ronde_id`, `vendor_id`, `bidding_submission_harga` (nullable), `bidding_submission_tkdn` (nullable), `bidding_submission_disegel`, `bidding_submission_dikirim_pada` |
| `bidding_submission_dokumen` | `bidding_submission_id`, `bidding_submission_dokumen_jenis`, `bidding_submission_dokumen_url` |
| `beauty_contest` | `paket_tahap_id`, `vendor_id`, `beauty_contest_jadwal`, `beauty_contest_skor`, `beauty_contest_catatan` |
| `lelang` | `paket_tahap_id`, `lelang_format` (english/japanese/sealed_bid/vickrey), `lelang_harga_pembuka`, `lelang_harga_reserve`, `lelang_penurunan_tipe` (nominal/persentase), `lelang_penurunan_minimal`, `lelang_mulai`, `lelang_selesai_terjadwal`, `lelang_selesai_aktual`, `lelang_perpanjangan_menit`, `lelang_mode_visibilitas` (harga_penuh/rank_saja/anonim), `lelang_status` |
| `lelang_bid` | `lelang_id`, `vendor_id`, `lelang_bid_harga`, `lelang_bid_rank`, `lelang_bid_waktu`, `lelang_bid_memicu_perpanjangan` |
| `evaluasi_formula` | `evaluasi_formula_kode` (lowest_price/weighted_scoring/hea_tkdn/mpv/fppmkl/ba_pemeriksa/reverse_auction_lowest — katalog algoritma, penambahan kode baru butuh implementasi baru), `evaluasi_formula_nama`, `evaluasi_formula_butuh_komponen` (boolean) |
| `evaluasi_metode` | `evaluasi_formula_id`, `evaluasi_metode_nama` (mis. "Weighted Scoring — Pengembangan Software", "QCBS — Konsultan"), `evaluasi_metode_min_skor_teknis` (nullable), `evaluasi_metode_preferensi_tkdn_maksimal` (nullable, khusus formula hea_tkdn), `evaluasi_metode_status` |
| `evaluasi_metode_komponen` | `evaluasi_metode_id`, `evaluasi_metode_komponen_nama`, `evaluasi_metode_komponen_tipe` (pass_fail/skor), `evaluasi_metode_komponen_sumber` (manual/**harga_otomatis** — komponen harga dihitung sistem, tidak boleh dientri manual), `evaluasi_metode_komponen_bobot` (nullable untuk pass_fail), `evaluasi_metode_komponen_urutan` |
| `evaluasi_skor` | `paket_id`, `vendor_id`, `evaluasi_metode_komponen_id`, `evaluasi_skor_nilai`, `evaluasi_skor_evaluator_user_id` |
| `evaluasi_hasil` | `paket_id`, `vendor_id`, `evaluasi_hasil_nilai_akhir`, `evaluasi_hasil_rank`, `evaluasi_hasil_detail` (JSONB — rincian perhitungan per komponen untuk audit), `evaluasi_hasil_dihitung_pada` |
| `mpv` | `paket_id`, `vendor_id`, `mpv_matriks` (JSONB), `mpv_skor_total`, `mpv_status` |
| `fppmkl` | `paket_id`, `vendor_id`, `fppmkl_kuesioner` (JSONB), `fppmkl_skor_total`, `fppmkl_status` |
| `negosiasi` | `paket_id`, `vendor_id`, `negosiasi_ronde`, `negosiasi_penawaran`, `negosiasi_tawar_balik`, `negosiasi_harga_akhir`, `negosiasi_ba_url`, `negosiasi_status_approval` |
| `sanggah` | `paket_id`, `vendor_id`, `sanggah_alasan`, `sanggah_status`, `sanggah_tindak_lanjut` |
| `penetapan` | `paket_id`, `vendor_id_pemenang`, `penetapan_dasar_ranking`, `penetapan_status` |
| `pic` | `paket_id`, `user_id`, `pic_status` |
| `kontrak` | `paket_id`, `vendor_id`, `kontrak_pola_penutupan` (legal_handoff/po_spk_agreement_bast/simple_spk), `kontrak_nomor`, `kontrak_nilai`, `kontrak_mulai`, `kontrak_selesai`, `kontrak_status` |
| `kontrak_versi` | `kontrak_id`, `kontrak_versi_nomor`, `kontrak_versi_tipe` (draft/revisi/addendum), `kontrak_versi_url` |
| `kontrak_legal` | `kontrak_id`, `kontrak_legal_tanggal`, `kontrak_legal_status`, `kontrak_legal_alasan_kembali` |
| `po_spk` | `kontrak_id`, `po_spk_nominal`, `po_spk_ruang_lingkup`, `po_spk_termin` (JSONB), `po_spk_status` |
| `agreement` | `kontrak_id`, `agreement_url`, `agreement_tanggal_tanda_tangan` |
| `bast` | `kontrak_id`, `bast_dokumen_url`, `bast_dikirim_pada`, `bast_status`, `bast_pemeriksa_user_id` |
| `kick_off` | `kontrak_id`, `kick_off_jadwal`, `kick_off_notulen_url` |
| `inventory` [Pluggable] | `inventory_nama`, `inventory_tipe`, `inventory_stok` |
| `inventory_permintaan` [Pluggable] | `inventory_id`, `inventory_permintaan_qty`, `inventory_permintaan_status` |
| `inventory_mutasi` [Pluggable] | `inventory_id`, `inventory_mutasi_tipe` (masuk/keluar/opname), `inventory_mutasi_qty` |
| `customer` [Pluggable] | `customer_nama`, `customer_alamat`, `customer_kontak` |
| `approval_matrix` | `approval_matrix_tipe_dokumen`, `approval_matrix_kondisi` (JSONB) |
| `approval_level` | `approval_matrix_id`, `approval_level_urutan`, `approval_level_tipe`, `approval_level_referensi` |
| `approval_instance` | `approval_instance_tipe_dokumen`, `approval_instance_dokumen_id`, `approval_instance_snapshot` (JSONB), `approval_instance_status` |
| `approval_tugas` | `approval_instance_id`, `approval_tugas_urutan`, `approval_tugas_user_id`, `approval_tugas_status`, `approval_tugas_catatan`, `approval_tugas_kanal` (in_app/public_otp) |
| `approval_tautan_publik` | `approval_tugas_id`, `approval_tautan_token`, `approval_tautan_otp_hash`, `approval_tautan_kadaluarsa_pada` |
| `approval_delegasi` | `user_id_pendelegasi`, `user_id_delegasi`, `approval_delegasi_mulai`, `approval_delegasi_selesai` |
| `audit_log` | `audit_log_tipe_entitas`, `audit_log_id_entitas`, `audit_log_aksi`, `audit_log_aktor_user_id`, `audit_log_sebelum` (JSONB), `audit_log_sesudah` (JSONB), `audit_log_waktu` |

### 6.2 Kolom Audit Wajib

Setiap tabel transaksional wajib memiliki kolom audit generik (tidak diprefiks entitas, lihat §6.0) yang merujuk ke identitas framework, **bukan** tabel user domain terpisah:

```sql
created_by  VARCHAR REFERENCES {schema}.fw_users(user_id),
updated_by  VARCHAR REFERENCES {schema}.fw_users(user_id),
approved_by VARCHAR REFERENCES {schema}.fw_users(user_id) NULL,
created_at  TIMESTAMPTZ DEFAULT now(),
updated_at  TIMESTAMPTZ DEFAULT now()
```

**Business Rule dari FW-Integra**: jangan membuat tabel `users`/`accounts` domain terpisah — semua user, termasuk Vendor, tetap memakai `fw_users.user_id` sebagai identitas login satu-satunya, dibedakan lewat `fw_groups`.

### 6.2.1 Identitas Vendor — Keputusan Final

Vendor login lewat `fw_users` dengan `group_id = vendor`, **dihubungkan** ke entitas bisnis vendor lewat tabel penghubung `vendor_user`:

```sql
CREATE TABLE {schema}.vendor_user (
  vendor_user_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id        UUID NOT NULL REFERENCES {schema}.vendor(vendor_id),
  user_id          VARCHAR NOT NULL REFERENCES {schema}.fw_users(user_id),
  vendor_user_peran VARCHAR DEFAULT 'pic', -- 'pic' | 'staff' — opsional, bila satu vendor punya >1 akun
  vendor_user_utama BOOLEAN DEFAULT true,
  tenant_id        UUID NOT NULL,
  created_at       TIMESTAMPTZ DEFAULT now(),
  UNIQUE (vendor_id, user_id)
);
```

**Alasan desain**: satu badan usaha vendor (`vendor`) dapat diwakili lebih dari satu akun `fw_users` (mis. PIC utama + staf tambahan yang boleh mengelola dokumen/penawaran), tanpa melanggar prinsip "satu identitas login = `fw_users.user_id`". Semua kolom audit (`created_by`, dsb.) pada tabel domain vendor tetap merujuk `fw_users.user_id` seperti biasa — `vendor_user` hanya menjembatani "akun mana saja yang boleh bertindak atas nama vendor mana".

**Konsekuensi RBAC & scoping data**: middleware/handler `vendor`, `tender`, dan `bidding` yang menerima request dari user ber-group `vendor` wajib me-resolve `vendor_id` dari `vendor_user` berdasarkan `ctx.currentUser.userId` (bukan menerima `vendor_id` mentah dari client), agar own-data scoping (vendor hanya bisa lihat/ubah datanya sendiri) tetap terjaga di level query, bukan hanya di UI.

**Registrasi mandiri vendor**: saat registrasi publik (`vendor_insert` di `vendor`), alur backend membuat baris baru di `fw_users` (group `vendor`) **dan** `vendor` **dan** `vendor_user` dalam satu transaksi Knex, agar tidak ada state setengah jalan (user ada tapi vendor tidak, atau sebaliknya).

### 6.3 Prinsip Migrasi Skema

Framework **tidak** memakai migration tool otomatis generik — perubahan skema dicatat sebagai file `.sql` idempoten di `docs/database/script/`, membaca `DB_PG_SCHEMA`, memakai `ON CONFLICT DO NOTHING`/`DO UPDATE`. Setiap penambahan modul baru **wajib** disertai skrip SQL terpisah untuk tabel domain + registrasi modul (lihat §8), dan **wajib** mengikuti konvensi penamaan §6.0.

## 7. RBAC — Pemetaan Aktor ke Group

Berdasarkan rekomendasi `01-FW-INTEGRA-DB-RBAC.md` §19, digabung dengan aktor lengkap dari BRD v0.3 §5:

| `fw_groups.group_id` | Padanan Aktor Bisnis | Modul yang Diakses (utama) |
|---|---|---|
| `developer` | — (wajib di semua modul untuk development) | Semua modul |
| `admin-sistem` | Admin Sistem | `config-engine`, manajemen user/RBAC bawaan FW |
| `admin-master-data` | Admin Master Data | `master-data` |
| `unit-pemohon` | Unit Pemohon/Pengusul | `plan` (buat), `prakondisi` (ajukan), `request` (buat/submit) |
| `approver` | Approver Prakondisi/Plan/Request | `plan` (baca), `prakondisi` (approve), `request` (approve) |
| `tim-pengadaan` | Tim Pengadaan / UMU-PTI | `paket`, `tender`, `bidding`, `evaluasi`, `penetapan`, `kontrak` (pola B/C) |
| `keu` / `kepatuhan` | Anggota Tim Kontrol (pluggable, opsional) | `request` (anggota tim), `evaluasi` (verifikasi/approval bersyarat) |
| `tim-pemeriksa` | Tim Pemeriksa (pluggable, opsional) | `evaluasi` (approval BA) |
| `legal` | Legal | `kontrak` (pola A — legal handoff) |
| `pemeriksa-bast` | Pemeriksa BAST | `kontrak` (approval BAST, pola B) |
| `vendor` | Vendor/Penyedia | `vendor` (profil sendiri), `tender` (lihat undangan/aanwijzing), `bidding` (submit ronde/lelang) — **akses dibatasi ke data miliknya** |
| `executive` | Executive/Manajemen | `dashboard`, `laporan` (read-only) |

**Business Rule**: setiap modul baru wajib assign ke `developer` (akses penuh untuk development) + group bisnis relevan sesuai tabel di atas — ini bagian wajib dari skrip SQL registrasi (§8).

### 7.1 Contoh Matriks Action per Modul (`vendor`)

| `action_id` | `option` | `action` | Group yang Diberi Akses |
|---|---|---|---|
| `data_list` | `data` | `list` | `developer`, `admin-master-data`, `tim-pengadaan`, `vendor` (data sendiri), `executive` |
| `vendor_list` | `vendor` | `list` | `developer`, `admin-master-data`, `tim-pengadaan`, `executive` |
| `vendor_get` | `vendor` | `get` | `developer`, `admin-master-data`, `tim-pengadaan`, `vendor` (own-data), `executive` |
| `vendor_insert` | `vendor` | `insert` | `developer`, `vendor` (self-registration via portal publik) |
| `vendor_update` | `vendor` | `update` | `developer`, `vendor` (own-data, terkunci saat paket berjalan) |
| `vendor_verify` | `vendor` | `verify` | `developer`, `admin-master-data`, `tim-pengadaan` |
| `vendor_blacklist` | `vendor` | `blacklist` | `developer`, `tim-pengadaan` (mode direct) / `approver` (mode approval — sesuai `TenantConfig.blacklist_mode`) |
| `vendor_score_submit` | `vendor_skor` | `submit` | `developer`, `tim-pengadaan` |
| `helpdesk_ticket_create` | `vendor_tiket` | `create` | `developer`, `vendor` |
| `helpdesk_ticket_resolve` | `vendor_tiket` | `resolve` | `developer`, `admin-master-data`, `tim-pengadaan` |

> Pola matriks yang sama harus disusun untuk **setiap** `module_id` di §4 sebagai bagian dari FSD detail per modul (masuk ke `SPEC.md` masing-masing modul — lihat §9).

### 7.2 Contoh Matriks Action untuk e-Bidding & Reverse Auction (`bidding`)

| `action_id` | `option` | `action` | Group yang Diberi Akses |
|---|---|---|---|
| `bidding_ronde_konfigurasi` | `bidding_ronde` | `konfigurasi` | `developer`, `tim-pengadaan` |
| `bidding_ronde_buka` | `bidding_ronde` | `buka` | `developer`, `tim-pengadaan` |
| `bidding_ronde_peserta_filter` | `bidding_ronde_peserta` | `filter` | `developer`, `tim-pengadaan` (include/exclude vendor sebelum ronde dibuka) |
| `bidding_submission_submit` | `bidding_submission` | `submit` | `developer`, `vendor` (own-data, hanya vendor yang lolos filter peserta ronde terkait) |
| `bidding_ronde_tutup` | `bidding_ronde` | `tutup` | `developer`, `tim-pengadaan` |
| `lelang_konfigurasi` | `lelang` | `konfigurasi` | `developer`, `tim-pengadaan` |
| `lelang_buka` | `lelang` | `buka` | `developer`, `tim-pengadaan` |
| `lelang_bid_submit` | `lelang_bid` | `submit` | `developer`, `vendor` (own-data, hanya vendor yang diundang ke paket terkait) |
| `lelang_leaderboard_get` | `lelang` | `leaderboard` | `developer`, `tim-pengadaan`, `vendor` (tampilan sesuai `lelang_mode_visibilitas`) |
| `lelang_tutup` | `lelang` | `tutup` | `developer` (dipanggil job terjadwal saat waktu habis), `tim-pengadaan` (tutup manual) |

**Business Rule tambahan**: `bidding_submission_submit` wajib memvalidasi `bidding_ronde_ceiling_otomatis` dan `bidding_ronde_wajib_perbaikan_harga` (§FSD-5.2) di dalam handler sebelum insert ke tabel `bidding_submission`. `lelang_bid_submit` wajib melakukan validasi minimal penurunan (§FSD-5.7) di dalam handler sebelum insert ke tabel `lelang_bid`. Kedua validasi ini **tidak boleh** hanya di frontend, agar tidak bisa dilewati lewat pemanggilan API langsung.

### 7.3 Contoh Matriks Action untuk Mesin Metode Evaluasi (`evaluasi`)

| `action_id` | `option` | `action` | Group yang Diberi Akses |
|---|---|---|---|
| `evaluasi_formula_list` | `evaluasi_formula` | `list` | `developer`, `admin-master-data`, `tim-pengadaan` |
| `evaluasi_metode_insert` | `evaluasi_metode` | `insert` | `developer`, `admin-master-data` |
| `evaluasi_metode_komponen_insert` | `evaluasi_metode_komponen` | `insert` | `developer`, `admin-master-data` |
| `evaluasi_metode_default_set` | `evaluasi_metode` | `set_default` | `developer`, `admin-master-data` (menetapkan default per `metode`/`jenis_pengadaan`) |
| `paket_evaluasi_metode_ubah` | `paket` | `ubah_evaluasi_metode` | `developer`, `tim-pengadaan` (hanya sebelum tahap evaluasi berjalan — lihat business rule di bawah) |
| `evaluasi_skor_submit` | `evaluasi_skor` | `submit` | `developer`, `tim-pengadaan` |
| `evaluasi_hasil_hitung` | `evaluasi_hasil` | `hitung` | `developer`, `tim-pengadaan` (memicu `computeAndSnapshotResults`, lihat dok. 05 §7.4) |
| `evaluasi_hasil_get` | `evaluasi_hasil` | `get` | `developer`, `tim-pengadaan`, `approver` |

**Business Rule tambahan**: `paket_evaluasi_metode_ubah` wajib ditolak handler (bukan hanya disembunyikan di UI) bila `paket.paket_status` sudah masuk tahap evaluasi/penetapan — perubahan profil metode evaluasi setelah evaluasi berjalan berisiko membuat `evaluasi_hasil` tidak konsisten dengan skor yang sudah dientri. Bila memang dibutuhkan (mis. koreksi kesalahan konfigurasi), harus lewat alur khusus dengan justifikasi tercatat di audit trail, bukan `action_id` biasa.

`evaluasi_metode_komponen_insert` wajib memvalidasi dua hal di handler sebelum insert/update: (1) total `evaluasi_metode_komponen_bobot` seluruh komponen bertipe `skor` dalam satu `evaluasi_metode` harus berjumlah tepat 100 — tolak simpan bila tidak; (2) komponen dengan `evaluasi_metode_komponen_sumber = harga_otomatis` **tidak boleh** menerima input `evaluasi_skor` manual dari `evaluasi_skor_submit` — endpoint tersebut menolak bila `evaluasi_metode_komponen_id` yang dirujuk bersumber otomatis, karena nilainya dihitung sistem saat `evaluasi_hasil_hitung` dipanggil (rumus normalisasi harga, lihat FSD-5.4.1 dan dok. 05 §7.3).

## 8. SQL Registrasi Modul (Checklist per Modul Baru)

Setiap modul baru **wajib** memiliki skrip SQL idempoten di `docs/database/script/` dengan urutan:

1. Insert/update `fw_modules` (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order)
2. Insert/update `fw_actions` (module_id, action_id, option, action, description, log) — minimal `data_list`
3. Insert `fw_group_has_modules` untuk `developer` + group bisnis relevan (§7)
4. Insert `fw_group_has_actions` untuk setiap action × group yang relevan
5. `CREATE TABLE` untuk tabel domain modul tersebut (§6.1), termasuk kolom audit (§6.2)

**Contoh pola nama file**: `031_insert_paket_module.sql`, `032_insert_paket_actions.sql`, `033_create_paket_tables.sql`.

**Action mutasi sensitif** (approval, blacklist, penetapan pemenang, closing BAST) wajib menyalakan `log=1` agar tercatat di `fw_log_activity` — ini menjadi bagian dari audit trail domain yang disebutkan di FSD v0.3 §8.5.

## 9. Dokumentasi Modul — Deliverable Wajib

Sesuai `02-FW-INTEGRA-MODULE-DEVELOPMENT.md` §5, **setiap** modul di §4 wajib memiliki:

```
docs/modules/{module_id}/SPEC.md
docs/modules/{module_id}/CHANGELOG.md
```

### 9.1 Template Isi `SPEC.md` (per modul)

```markdown
# SPEC: {module_id}

## Tujuan Modul
(1-2 paragraf, turunan dari FSD v0.3 bagian terkait)

## Aktor
(daftar group RBAC yang berinteraksi, dari §7 dokumen ini)

## Requirement yang Dicakup
(referensi kode FSD, mis. FSD-4.x, FSD-9.x)

## Tabel DB
### Dibaca
(daftar tabel, termasuk tabel modul lain bila ada — lihat §6.1 kepemilikan)
### Ditulis
(daftar tabel milik modul ini)

## Method Luar yang Tersedia (Action Proxy)
(bila modul ini menyediakan action read-only untuk dikonsumsi kebutuhan modul lain,
 dokumentasikan di sini — lihat pola "action proxy" di 02-FW-INTEGRA-MODULE-DEVELOPMENT.md §11.3)

## Daftar option/action
| action_id | option | action | Deskripsi | Group |
|---|---|---|---|---|
| ... | ... | ... | ... | ... |

## Event/Notifikasi
(event domain apa yang dipicu, notifikasi apa yang dikirim — reuse fw-notifikasi)

## Dependensi Helper `_shared`
(helper apa dari apps/mod/_shared/ yang dipakai)

## Bukan Tanggung Jawab Modul Ini
(batas eksplisit, terutama untuk modul yang berdekatan seperti paket vs tender vs bidding vs kontrak)
```

### 9.2 Rencana Pembuatan SPEC.md per Modul

Sebagai bagian dari technical spec ini, `SPEC.md` untuk tiap 16 modul di §4 akan disusun sebagai **dokumen turunan terpisah** setelah desain skema tabel final (tidak digabung ke dokumen ini agar tetap terkelola) — direkomendasikan disusun berurutan mengikuti prioritas MVP di PRD v0.3 §9 (Fase 1 dulu: `vendor`, `request`, `paket`, `tender`, `bidding`, `evaluasi`, `kontrak`, `dashboard`).

## 10. Kontrak Request/Response (Given oleh Framework)

### 10.1 Request

```json
{ "_t": 1720000000000, "_r": "uuid-v4", "_v": "1.0", "data": { } }
```

Field `_t` wajib (anti-replay). Enkripsi payload opsional (`_e: 1`).

### 10.2 Response Sukses

```json
{ "success": true, "message": "ok", "result": [], "_req_id": "uuid", "_ts": 1720000000000 }
```

Untuk list berpaginasi, tambahkan `total`, `page`, `limit`, `pages`.

### 10.3 Response Error

```json
{ "success": false, "message": "Pesan error", "error": { "code": "ERR_VALIDATE_422", "detail": "detail" }, "result": null, "_req_id": "uuid", "_ts": 1720000000000 }
```

**Larangan penting**: jangan membungkus `result` berlapis (`{ result: { result: [] } }`).

## 11. Handler Backend — Pola per Modul

```ts
// apps/mod/vendor/vendor.ts
const moduleDef = {
  async handle(knex, ctx, option, action, params) {
    const actionId = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, actionId);

    switch (`${option}.${action}`) {
      case 'data.list':
        return [];
      case 'vendor.list':
        return knex('vendor').where({ tenant_id: ctx.tenantId }).select('*');
      case 'vendor.verify':
        // ... update vendor_verifikasi, tulis fw_log_activity via log=1
        return { message: 'Vendor terverifikasi' };
      default:
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    }
  },
};

export default moduleDef;
```

**Aturan wajib**: `ctx.authorize(...)` dipanggil di setiap action; query via Knex langsung (bukan impor query dari modul lain); return payload tidak berlapis.

## 12. Keputusan Produk (Resolved) & Open Items

### 12.1 Sudah Diputuskan

1. **Identitas Vendor — RESOLVED**: Vendor login lewat `fw_users` (`group_id = vendor`), dihubungkan ke `vendor` lewat tabel penghubung `vendor_user`. Detail lengkap & alasan desain di §6.2.1.
2. **SSO Active Directory & HRIS Sync — RESOLVED, DIHAPUS DARI SCOPE**: Produk ini dibangun sebagai **sistem eProcurement general**, bukan replikasi satu organisasi tertentu. SSO/HRIS adalah kebutuhan spesifik organisasi tertentu dan **tidak dibangun** sebagai bagian core product maupun sebagai opsi konfigurasi bawaan. Autentikasi untuk seluruh tenant seragam: JWT + `fw_users` standar (§7, §8). Implikasi lanjutan:
   - `TenantConfig` (Technical Spec §3.2 versi sebelumnya) **tidak perlu** field `sso_enabled`/`hris_sync_enabled` — dihapus dari desain konfigurasi.
   - Kolom `sso_external_id` pada `User`/`fw_users` (bila pernah disebut di draf ERD sebelumnya) tidak diperlukan untuk MVP maupun fase lanjutan, kecuali ada permintaan proyek integrasi khusus di luar core product (lihat catatan trade-off di bawah).
   - **Trade-off yang perlu disadari**: bila suatu saat ada klien enterprise yang mewajibkan SSO korporat, ini ditangani sebagai **proyek integrasi terpisah** (custom connector di luar rilis inti), bukan menambah kompleksitas konfigurasi ke seluruh basis pengguna produk general. Ini konsisten dengan prinsip BRD v0.3 §3.4 (kapabilitas klien-spesifik ≠ kapabilitas inti).

### 12.2 Masih Terbuka

3. **Cross-module data access untuk Stage Engine**: perlu konfirmasi apakah pola "query tabel modul lain langsung via Knex" (bukan impor kode) yang disebut framework cukup untuk kebutuhan Stage Orchestrator `paket` membaca-tulis lintas `tender`/`bidding`/`evaluasi`/`kontrak`, atau perlu pola action-proxy yang lebih ketat — lihat pembahasan detail di dokumen 05 v0.2 §7.
4. **Group untuk Approval Publik + OTP** (fitur konfigurasi dari FSD v0.3 FSD-8.1): FW-Integra RBAC terdokumentasi berbasis JWT+session — perlu desain tambahan untuk approval via tautan publik tanpa login penuh (kemungkinan token khusus di luar mekanisme JWT standar, didokumentasikan sebagai extension, bukan bagian native FW). **Catatan**: mengingat keputusan §12.1 poin 2 (fokus general, hindari fitur klien-spesifik di core), pertimbangkan apakah fitur ini juga sebaiknya didorong jadi konfigurasi opsional non-default alih-alih dibangun penuh di MVP.
5. Urutan pembuatan modul: apakah mengikuti prioritas MVP PRD v0.3, atau ada preferensi urutan lain dari tim development.
6. **Mekanisme realtime untuk e-Bidding & Reverse Auction (Lelang)**: apakah FW-Integra sudah menyediakan kanal realtime bawaan (WebSocket/SSE), atau perlu ditambahkan sebagai ekstensi khusus modul `bidding`. Bila tidak tersedia, alternatif fallback adalah polling interval pendek (mis. 2–3 detik) dari frontend ke endpoint `lelang`/`bidding_ronde` REST biasa — cukup untuk MVP meski kurang optimal dibanding push realtime.
7. **Nilai default Preferensi Maksimal TKDN** untuk formula `hea_tkdn` (dokumen riset menyebut 25% untuk barang sebagai contoh) — apakah disimpan sebagai nilai tetap per `evaluasi_metode`, atau perlu tabel referensi terpisah per kategori/regulasi mengingat sistem ditujukan general (lihat FSD v0.9 §13 open item 7).
8. **Simulasi/pratinjau hasil formula evaluasi** sebelum ronde harga resmi ditutup — apakah `computeAndSnapshotResults` (dok. 05 §7.4) perlu mode "dry-run" yang tidak menulis ke `evaluasi_hasil`, atau perhitungan memang hanya final setelah data lengkap.

---

### Log Revisi

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1–0.3 | Sept 2026 | Lihat riwayat sebelumnya — arsitektur generik Node.js dengan banyak `[TBD-framework]` |
| 0.4 | Sept 2026 | Revisi total berdasarkan 3 dokumen FW-Integra 2026: tech stack dikonkretkan (Vue3/Fastify/Knex/PostgreSQL), arsitektur modular monolith + dispatcher tunggal, domain eProcurement dipetakan ke 16 `module_id`, konvensi tabel domain dengan kepemilikan per modul, RBAC group mapping ke aktor bisnis, kontrak request/response FW, checklist SQL registrasi modul, kewajiban `SPEC.md`/`CHANGELOG.md` per modul, dan penyesuaian penting: Stage Engine (dok. 05) harus hidup dalam batasan isolasi modul FW-Integra (tidak boleh event-bus/registry lintas modul bebas seperti desain awal) |
| 0.5 | Sept 2026 | Dua keputusan produk resolved: (1) identitas Vendor final via `fw_users` + tabel penghubung `vendor_user` (§6.2.1); (2) SSO Active Directory & HRIS Sync dihapus total dari scope — produk ditegaskan sebagai sistem eProcurement general, bukan replikasi klien tertentu; kebutuhan SSO korporat spesifik klien diarahkan jadi proyek integrasi terpisah di luar core product |
| 0.6 | Sept 2026 | Ditetapkan konvensi penamaan database resmi (§6.0): pola tabel utama `{entitas}` + tabel perluasan `{entitas}_detail` + tabel anak `{entitas}_{tujuan}`; seluruh kolom bisnis wajib diprefiks nama entitas dalam Bahasa Indonesia (`vendor_id`, `vendor_nama`, `vendor_alamat`, dst.), primary key tidak lagi memakai `id` polos; katalog tabel §6.1 ditulis ulang total mengikuti konvensi baru (mis. `vendor_profil`→`vendor_detail`, `bid`→`penawaran`, `mpv_result`→`mpv`, `paket_stage_instance`→`paket_tahap`); referensi silang lain di dokumen ini dan 05-Stage-Module-Architecture.md disesuaikan |
| 0.7 | Sept 2026 | Prefiks `eproc_` dihapus dari seluruh nama tabel domain — tabel kini memakai nama entitas polos (`vendor`, `paket`, `kontrak`, dst.), dibedakan dari tabel framework cukup lewat prefiks `fw_` yang sudah unik. `module_id` (folder/route, format kebab-case seperti `vendor`) tidak terpengaruh — perubahan ini murni pada penamaan tabel database, bukan pada penamaan modul FW-Integra |
| 0.8 | Sept 2026 | Reverse Auction (Lelang) ditambahkan sebagai modul Pluggable resmi berdasarkan riset mekanisme e-Auction: tabel `lelang` + `lelang_bid`, opsi `ranking_formula_tipe = reverse_auction_lowest`, kebutuhan realtime ditambahkan ke Tech Stack (§2, ditandai `[TBD-framework]`) dan Open Items (§12.2) |
| 0.9 | Sept 2026 | Modul baru **`bidding`** dipisah dari `tender`: mesin submission ronde dinamis menggantikan tabel `penawaran` ber-ENUM tetap — diganti `bidding_tipe_ronde` (master, dapat ditambah tenant), `bidding_ronde`, `bidding_ronde_peserta`, `bidding_submission`, `bidding_submission_dokumen`, berdasarkan riset pola "multi-round bidding" platform sourcing multinasional (SAP Ariba Guided Sourcing). Tabel `lelang`/`lelang_bid` dipindah kepemilikan dari `tender` ke `bidding` (satu domain "harga kompetitif" yang sama). `tender` disempitkan cakupannya jadi halaman publik/invitation/aanwijzing/beauty contest saja. Struktur folder (§5), katalog tabel (§6.1), RBAC (§7), dan seluruh referensi silang diperbarui |
| 0.10 | Sept 2026 | Tabel `ranking_formula` (ENUM sederhana) diganti **mesin metode evaluasi penuh**: `evaluasi_formula` (katalog algoritma, plug-in ala Stage Module), `evaluasi_metode` (profil konfigurasi bobot/parameter), `evaluasi_metode_komponen` (komponen berbobot dinamis), `evaluasi_hasil` (snapshot hasil perhitungan). Kolom `evaluasi_metode_id` ditambahkan ke `metode` dan `jenis_pengadaan` (default linkage) serta `paket` (resolusi otomatis + override Tim Pengadaan). `evaluasi_skor` diarahkan ulang ke `evaluasi_metode_komponen_id` (dipisah dari `kriteria_evaluasi` yang tetap untuk kriteria per-tahap seperti prakualifikasi). Ditambahkan §7.3 contoh action matrix `evaluasi`, 2 open items baru (default TKDN, simulasi hasil). Berdasarkan riset dokumen metode evaluasi procurement (Harga Terendah/Weighted Scoring/QCBS/Two Envelope/HEA-TKDN) — insight: QCBS & Two Envelope tidak butuh tabel/kode terpisah, lihat FSD v0.9 §5.4.1 |
| 0.11 | Sept 2026 | Ditambahkan kolom `evaluasi_metode_komponen_sumber` (manual/harga_otomatis) — memperbaiki gap desain v0.10: komponen harga dalam Weighted Scoring **tidak boleh diskor manual**, wajib dihitung sistem dari `bidding_submission_harga` memakai rumus normalisasi `(Harga Terendah / Harga Vendor) × 100`. Business rule baru: total bobot komponen skor per profil wajib berjumlah tepat 100 (divalidasi di handler, bukan hanya UI). Insight tambahan: Harga Terendah & QCBS terbukti kasus khusus bobot dari `weighted_scoring` yang sama — bukan sekadar QCBS saja seperti disebut di v0.10 |
