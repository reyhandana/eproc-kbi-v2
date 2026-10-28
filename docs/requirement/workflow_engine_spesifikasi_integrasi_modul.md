# Spesifikasi Workflow Management Engine

**Subjudul:** Workflow reusable berbasis hierarki organisasi, routing dinamis, dan ad-hoc workflow  
**Versi dokumen:** 1.0 (rancangan awal)  
**Tanggal:** 27 Oktober 2026  
**Target penggunaan:** Purchase Request (PR), Vendor Onboarding, Pengadaan, Kontrak, dan modul bisnis lainnya.

> **Status:** Dokumen rancangan untuk penyelarasan bisnis dan implementasi. Nama endpoint, tabel, enum, dan format payload merupakan usulan kontrak internal; belum merepresentasikan API yang sudah tersedia.

---

## 1. Ringkasan dan sasaran

Bangun **satu Workflow Management Engine (WME)** sebagai layanan/modul reusable yang menangani konfigurasi dan eksekusi alur persetujuan, verifikasi, review, disposisi, koreksi, dan tugas lintas-unit.

WME harus mendukung sekaligus:

1. **Routing otomatis** berdasarkan struktur organisasi atau aturan bisnis.
2. **Routing manual**: pembuat transaksi atau pemroses tahap memilih tujuan dari kandidat yang diizinkan.
3. **Routing hybrid**: tujuan default ditentukan sistem, tetapi boleh diubah oleh pihak berwenang.
4. **Routing bersyarat**: nilai, kategori, risiko, jenis permohonan, dan atribut transaksi menentukan tahapan.
5. **Ad-hoc workflow**: pemroses dapat meminta review, menyisipkan tahap, menambah pemeriksa paralel, melakukan redirect, atau meminta revisi sesuai kebijakan.
6. **Eksekusi serial dan paralel**, termasuk aturan penyelesaian ALL/ANY/QUORUM.
7. **Versioning, audit, delegasi, SLA, notifikasi, simulasi, dan pelacakan**.

**Batas tanggung jawab:** modul bisnis tetap menjadi pemilik data dan validasi domain (PR, vendor, kontrak); WME menjadi pemilik aturan alur, assignment, task, keputusan, status workflow, dan jejak eksekusi.

### 1.1 Tujuan nonfungsional

- Tidak meng-hardcode user atau jalur approval di modul bisnis.
- Tahan terhadap mutasi jabatan, pergantian pejabat, dan restrukturisasi organisasi.
- Satu transaksi hanya memiliki satu **workflow instance aktif** untuk satu jenis proses, kecuali diizinkan secara eksplisit.
- Seluruh keputusan harus dapat diaudit dan tidak bisa dipalsukan dari frontend.
- Aman dari duplicate submit, event ganda, race condition, loop ad-hoc, dan approval yang melewati gerbang wajib.
- Antarmuka integrasi konsisten untuk modul baru.

---

## 2. Istilah dan model konseptual

| Istilah | Makna |
|---|---|
| **Workflow Definition** | Identitas flow logis, mis. `PURCHASE_REQUEST_APPROVAL`. |
| **Workflow Version** | Snapshot rancangan flow yang immutable setelah dipublikasikan. |
| **Definition Node** | Tahapan dalam template: approval, verification, review, condition, parallel gateway, system action. |
| **Definition Edge** | Hubungan/rute yang boleh dilewati antartahap. |
| **Workflow Instance** | Satu eksekusi workflow untuk satu transaksi tertentu. |
| **Instance Node / Edge** | Graf alur aktual, termasuk node yang muncul secara ad-hoc. |
| **Task** | Pekerjaan konkret yang dapat diklaim/dikerjakan user atau kelompok. |
| **Assignment Resolver** | Komponen untuk menentukan penerima berdasarkan organisasi, jabatan, role, atau user. |
| **Routing Policy** | Aturan cara tujuan berikutnya dipilih (auto/manual/hybrid/conditional). |
| **Routing Decision** | Catatan pilihan jalur aktual beserta pelaku dan alasannya. |
| **Ad-hoc Policy** | Aturan tindakan dinamis yang diizinkan di tahap tertentu. |
| **Mandatory Gate** | Tahapan yang tidak boleh dilewati meskipun ada override/redirect. |
| **Business Reference** | Kombinasi `module_key`, `entity_type`, dan `entity_id` milik modul asal. |

### 2.1 Tiga lapisan yang wajib dipisah

```mermaid
flowchart TB
    A["Workflow Definition + Published Version"] --> B["Workflow Runtime Engine"]
    O["Organization & Authorization"] --> B
    B --> I["Workflow Instance + Runtime Graph"]
    I --> T["Tasks / Decisions / Audit"]
    M["PR / Vendor / Kontrak / Modul lainnya"] <--> |"API + Events"| B
```

- **Definition** = peta jalur dan batasannya.
- **Policy + Resolver** = aturan memilih dan mengotorisasi tujuan.
- **Instance** = jalur nyata yang ditempuh transaksi, tidak harus identik dengan template karena ad-hoc/redirect.

---

## 3. Organisasi, jabatan, role, dan user

### 3.1 Entitas rujukan organisasi

WME membaca data organisasi dari master organisasi/SDM, **bukan** membuat salinan yang menjadi sumber kebenaran baru.

Minimal data rujukan:

| Entitas | Field penting | Catatan |
|---|---|---|
| `org_units` | `id`, `code`, `parent_id`, `org_level_id`, `is_active`, `valid_from`, `valid_to` | Hierarki unit → divisi → direktorat atau tingkat lain. |
| `org_levels` | `id`, `name`, `rank` | Nama level dapat dikonfigurasi, jangan mengasumsikan hanya 3 level. |
| `positions` | `id`, `code`, `name`, `org_unit_id`, `position_type` | Jabatan/posisi formal; mendukung kepala unit atau peran fungsional. |
| `position_occupancies` | `id`, `position_id`, `user_id`, `start_at`, `end_at`, `assignment_type`, `is_primary` | Siapa pemangku jabatan aktif, termasuk Plt./Plh. bila organisasi memakai skema tersebut. |
| `user_org_memberships` | `user_id`, `org_unit_id`, `start_at`, `end_at` | Satu user dapat memiliki beberapa penugasan aktif. |
| `roles` dan `user_roles` | `role_key`, `user_id`, `org_unit_id` (opsional) | Role aplikasi/kelompok pemroses, berbeda dengan jabatan struktural. |

**Catatan tentang kode hierarkis:** `01.03.02` boleh dipakai sebagai label dan untuk pencarian cepat. Penelusuran resmi hierarki sebaiknya melalui `parent_id`/closure table/materialized path, bukan hanya parsing string kode, karena organisasi bisa direstrukturisasi.

### 3.2 Bentuk target assignment

| Target | Contoh | Resolver |
|---|---|---|
| `REQUESTER_SUPERVISOR` | Atasan langsung pengaju | Dari hubungan kepegawaian yang disepakati. |
| `ORIGIN_ORG_HEAD` | Kepala unit tempat PR dibuat | Resolve kepala `origin_unit_id`. |
| `ANCESTOR_ORG_HEAD` | Kepala divisi/direktorat induk | Temukan ancestor pada `org_level_id` yang dituju. |
| `POSITION` | Kepala Divisi Pengadaan tertentu | Cari occupant aktif pada `position_id`. |
| `ORG_UNIT_ROLE` | Reviewer pada Unit Kepatuhan | Cari user aktif pada `org_unit_id` + `role_key`. |
| `USER` | User yang dipilih langsung | Validasi aktif dan dalam candidate scope. |
| `ACTOR_MANAGER` | Atasan pemroses saat ini | Mengacu actor task yang sedang diproses. |
| `DYNAMIC_FIELD` | Unit tujuan dari field transaksi | Resolusi field melalui whitelist context schema. |

Pilihan penerima **tidak selalu user_id**. Pilihan boleh berupa jabatan atau unit kerja; WME lalu menentukan siapa yang mendapatkan task.

### 3.3 Aturan resolusi dan keamanan

1. Tentukan **konteks organisasi**: gunakan unit **asal transaksi** (`origin_unit_id`) atau unit pemroses saat ini (`current_org_unit_id`) sesuai policy; jangan tertukar.
2. Resolve `parent_id` sampai level organisasi yang disyaratkan.
3. Ambil pejabat/pemegang role yang aktif **pada waktu assignment**; simpan snapshot `resolved_user_id`, `position_id`, `org_unit_id`, `resolved_at` untuk audit.
4. Jika jabatan kosong: kebijakan yang dapat dipilih ialah `BLOCK`, `USE_ACTING`, `ESCALATE_TO_PARENT`, atau `ASSIGN_TO_POOL`; **jangan diam-diam melewati mandatory approval**.
5. Jika lebih dari satu pemangku jabatan: pilih melalui policy `PRIMARY`, `ANY_ONE`, `ALL`, atau `MANUAL_FROM_CANDIDATES`.
6. Terapkan larangan self-approval, konflik kepentingan, segregasi tugas, delegasi, dan izin organisasi.
7. Perubahan pejabat setelah task dibuat mengikuti aturan rebinding: default task tetap ke assignee yang tercatat sampai dilakukan reassign/delegasi resmi. Untuk task baru, resolver memakai data terbaru.

---

## 4. Jenis tahapan dan routing

### 4.1 Step/node type

| Jenis | Deskripsi |
|---|---|
| `START`, `END` | Awal/akhir workflow. |
| `APPROVAL` | Menerima/menolak/meminta revisi; dapat mengandung approval wajib. |
| `VERIFICATION` | Memastikan kelengkapan/validitas data, dengan keputusan verifikasi. |
| `REVIEW` | Menilai dan memberi masukan; tidak otomatis mengambil kewenangan approval. |
| `ASSIGNMENT` | Mendelegasikan pekerjaan/penugasan. |
| `CONDITION` | Evaluasi rule dan pemilihan edge. |
| `PARALLEL_FORK`, `PARALLEL_JOIN` | Percabangan paralel dan sinkronisasi. |
| `SYSTEM_ACTION` | Meminta modul asal/layanan lain menjalankan aksi terdaftar. |
| `NOTIFICATION` | Mengirim notifikasi informatif. |
| `REVISION_WAIT` | Menunggu transaksi diperbaiki di modul asal. |

### 4.2 Empat mode routing

| Mode | Siapa memilih | Apa yang tampil ke pengguna |
|---|---|---|
| `AUTO` | Engine | Tujuan berikutnya saja; pemilihannya tersembunyi. |
| `MANUAL` | Actor pembuat/approver | Pemilihan tujuan wajib dari kandidat sah. |
| `HYBRID` | Engine memberi default, actor dapat override | Tujuan rekomendasi + opsi ubah tujuan. |
| `CONDITIONAL` | Engine berdasarkan rule | Jalur otomatis; hanya opsi sah jika kebijakan mengizinkan override. |

**Mode routing diatur per node atau pada fase masuk proses** (`START`), bukan satu mode untuk semua proses.

### 4.3 Empat aksi yang jangan dicampur

| Aksi | Makna | Dampak |
|---|---|---|
| `REASSIGN_TASK` | Memindahkan pelaksana task pada **node yang sama** | Node tidak berubah. |
| `REDIRECT_NEXT` | Memilih node berikutnya lain dari default | Mengubah edge aktif saat runtime. |
| `INSERT_ADHOC_STEP` | Menambah node baru dalam instance | Mengubah graf instance, bukan definisi master. |
| `RETURN_FOR_REVISION` | Meminta koreksi data/tahapan | Mengaktifkan siklus revisi/resubmission sesuai policy. |

**Review tambahan** (`REQUEST_REVIEW`) adalah variasi ad-hoc yang umum: approver asal tetap memegang otoritas final; task-nya dipause, reviewer menyelesaikan pemeriksaan, kemudian approver asal melanjutkan.

### 4.4 Candidate Scope

Pilihan manual/hybrid tidak boleh menjadi daftar semua user tanpa pembatasan. Scope dapat berupa:

- `SAME_ORG_UNIT`
- `SAME_DIRECTORATE`
- `ANCESTOR_ORG_LEVEL` (misalnya hanya kepala divisi induk)
- `ALLOWED_POSITIONS` (daftar jabatan tertentu)
- `ALLOWED_ORG_UNITS` (Unit Kepatuhan, Unit Pengadaan, Legal)
- `ALLOWED_ROLES` (role fungsional tertentu)
- `EXPLICIT_USERS` (whitelist, sebaiknya jarang digunakan)

Candidate scope adalah **batas keamanan**, bukan sekadar filter dropdown. Server wajib melakukan validasi ulang saat aksi dikirim.

---

## 5. Ad-hoc Workflow

### 5.1 Kapabilitas

| Tindakan | Contoh | Kelanjutan |
|---|---|---|
| `REQUEST_REVIEW` | Kepala Divisi meminta Legal memeriksa PR | Kembali ke Kepala Divisi untuk mengambil keputusan. |
| `INSERT_ADHOC_STEP` | Kepala Unit menyisipkan verifikasi anggaran sebelum Direktur | Setelah selesai, lanjut ke node berikutnya yang diizinkan. |
| `ADD_PARALLEL_REVIEW` | Legal + Kepatuhan review bersamaan | Join ALL/ANY/QUORUM sesuai policy. |
| `REDIRECT_NEXT` | Ganti tujuan dari Kepala Divisi ke Unit Anggaran | Hanya jika jalur baru valid dan mandatory gate tetap terpenuhi. |
| `RETURN_FOR_REVISION` | Korektor mengembalikan dokumen ke pengaju | Modul asal membuka revisi, lalu workflow melanjutkan sesuai resume policy. |

### 5.2 Kebijakan per node

Konfigurasikan minimal:

```json
{
  "node_key": "HEAD_OF_DIVISION_APPROVAL",
  "adhoc": {
    "enabled": true,
    "allowed_actions": [
      "REQUEST_REVIEW",
      "ADD_PARALLEL_REVIEW",
      "REDIRECT_NEXT",
      "RETURN_FOR_REVISION"
    ],
    "candidate_scope": {
      "type": "ALLOWED_ORG_UNITS",
      "org_unit_codes": ["LEGAL", "COMPLIANCE", "BUDGET"]
    },
    "max_inserted_nodes": 3,
    "max_adhoc_depth": 2,
    "review_blocking_default": true,
    "review_completion_rule": "ALL",
    "review_return_policy": "RETURN_TO_REQUESTING_TASK",
    "reason_required": true
  }
}
```

Aturan tambahan:

- **Mandatory gate tidak boleh di-skip** oleh pilihan next step maupun penyisipan/redirect.
- Ad-hoc hanya dibuat pada **instance**; definisi yang terpublikasi tetap immutable.
- Review blocking menghentikan penyelesaian approval yang meminta review; review nonblocking hanya untuk aktivitas yang memang boleh berjalan independen.
- Batasi jumlah node dan kedalaman ad-hoc; jangan izinkan penambahan berulang tanpa akhir.
- Simpan `requested_by`, `reason`, `source_node_instance_id`, `resume_node_instance_id`, dan siapa yang memberikan persetujuan jika kebijakan mensyaratkan izin tambahan.
- Untuk perubahan setelah approval formal selesai, gunakan policy terpisah (`ALLOW_POST_APPROVAL_INSERT` secara default **false**).

### 5.3 Alur review ad-hoc

```mermaid
flowchart TD
    A["Approval Kepala Divisi - ACTIVE"] --> B{"Perlu review tambahan?"}
    B -->|Ya| C["Pause task approver"]
    C --> D["Fork ke Legal dan Anggaran"]
    D --> E["Join setelah semua review wajib selesai"]
    E --> F["Resume task Kepala Divisi"]
    F --> G{"Keputusan approval"}
    G -->|Approve| H["Next mandatory / allowed step"]
    G -->|Revision| I["Kembali ke modul asal"]
    B -->|Tidak| G
```

**Pembedaan:** `REQUEST_REVIEW` tidak otomatis berstatus APPROVED setelah reviewer menyelesaikan tugas. Pemegang approval asal harus menyelesaikan keputusannya sendiri.

---

## 6. Contoh alur bisnis

### 6.1 Purchase Request (hierarki + hybrid + condition)

1. Staff Unit Pengembangan Aplikasi mengirim PR.
2. `START` bisa `AUTO` ke Kepala Unit, atau `MANUAL` memilih jalur awal tertentu jika konfigurasi unit memperbolehkan.
3. Kepala Unit melakukan approval.
4. Kepala Divisi menerima task secara otomatis melalui resolver `ANCESTOR_ORG_HEAD` berdasarkan `origin_unit_id` dan target level `DIVISION`.
5. Pada Kepala Divisi, konfigurasi `HYBRID` menyediakan default ke Direktur tetapi boleh `REQUEST_REVIEW` ke Unit Anggaran/Legal atau `REDIRECT_NEXT` melalui kandidat yang diizinkan.
6. Jika nilai PR memenuhi ambang tertentu, mandatory gate Direktur harus dilalui; jika tidak, alur dapat menuju tahap penutup.
7. Jika seluruh mandatory approval selesai, engine menerbitkan `workflow.instance.completed`, lalu modul PR mengubah status bisnisnya menjadi `APPROVED`.

Contoh predicate: `amount >= 500000000` → wajib approval direktur (angka hanya ilustrasi dan harus menjadi konfigurasi bisnis, bukan konstanta kode).

### 6.2 Vendor onboarding (unit fungsional + verifikasi paralel)

1. Vendor mengirim pendaftaran; modul Vendor memastikan formulir dan dokumen minimal valid.
2. WME membuat `VENDOR_ONBOARDING_VERIFICATION` instance.
3. Node verifikasi paralel menugaskan Unit Kepatuhan (legalitas) dan Unit Pengadaan (kelengkapan/kualifikasi).
4. Jika verifikator membutuhkan pemeriksaan tambahan, `REQUEST_REVIEW` dapat dikirim ke Legal atau user yang diizinkan.
5. Setelah keduanya selesai (`ALL`), Kepala Pengadaan melakukan approval akhir.
6. WME selesai; modul vendor mengubah status sesuai kebijakan menjadi `VERIFIED` atau `ACTIVE`.

**Catatan:** dokumen legalitas, NIB, KBLI, dan hasil pemeriksaan tetap disimpan oleh modul vendor, bukan sebagai tabel domain baru di WME. WME dapat menyimpan `decision_payload` yang terstruktur dan referensi bukti/dokumen.

---

## 7. Struktur data (desain logis)

### 7.1 Tabel definisi dan konfigurasi

| Tabel | Kolom utama | Fungsi |
|---|---|---|
| `workflow_definitions` | `id`, `workflow_key` (unique), `name`, `module_key`, `is_enabled` | Katalog workflow. |
| `workflow_versions` | `id`, `definition_id`, `version_no`, `status`, `published_at`, `checksum` | Snapshot immutable per versi. |
| `workflow_nodes` | `id`, `version_id`, `node_key`, `node_type`, `label`, `config_json`, `is_mandatory` | Template node. |
| `workflow_edges` | `id`, `version_id`, `from_node_id`, `to_node_id`, `decision_code`, `priority`, `condition_json` | Jalur template/aturan kondisi. |
| `workflow_assignment_policies` | `id`, `node_id`, `resolver_type`, `target_config_json`, `fallback_policy`, `task_assignment_mode` | Aturan penentu penerima. |
| `workflow_routing_policies` | `id`, `node_id`, `mode`, `default_edge_id`, `candidate_scope_json`, `allow_override`, `reason_required` | Auto/manual/hybrid/conditional. |
| `workflow_routing_options` | `id`, `routing_policy_id`, `to_node_id`, `label`, `condition_json`, `sort_order` | Pilihan tujuan yang sah. |
| `workflow_adhoc_policies` | `id`, `node_id`, `allowed_actions_json`, `candidate_scope_json`, `max_nodes`, `max_depth`, `resume_policy` | Izin ad-hoc. |
| `workflow_context_schemas` | `id`, `definition_id`, `schema_json`, `schema_version` | Whitelist field konteks dan tipenya. |

### 7.2 Tabel runtime

| Tabel | Kolom utama | Fungsi |
|---|---|---|
| `workflow_instances` | `id`, `definition_id`, `version_id`, `module_key`, `entity_type`, `entity_id`, `status`, `started_by`, `started_at`, `completed_at`, `context_snapshot_json`, `lock_version` | Satu eksekusi per transaksi. |
| `workflow_instance_nodes` | `id`, `instance_id`, `definition_node_id` (nullable), `node_type`, `source`, `status`, `created_by`, `parent_adhoc_request_id`, `started_at`, `ended_at` | Node aktual, termasuk `AD_HOC`. |
| `workflow_instance_edges` | `id`, `instance_id`, `from_instance_node_id`, `to_instance_node_id`, `edge_source`, `activated_at`, `route_decision_id` | Hubungan alur aktual. |
| `workflow_execution_tokens` | `id`, `instance_id`, `instance_node_id`, `branch_key`, `status`, `join_group_id` | Tracking cabang paralel agar tidak race/deadlock. |
| `workflow_tasks` | `id`, `instance_node_id`, `assigned_user_id` (nullable), `assigned_position_id` (nullable), `assigned_org_unit_id` (nullable), `assigned_role_key` (nullable), `status`, `due_at`, `claimed_by`, `claimed_at`, `completed_at`, `lock_version` | Task konkret dan claim. |
| `workflow_decisions` | `id`, `task_id`, `decision`, `actor_id`, `comment`, `decision_payload_json`, `decided_at` | Hasil task, immutable. |
| `workflow_route_decisions` | `id`, `instance_id`, `from_node_id`, `default_target_json`, `selected_target_json`, `decision_source`, `decided_by`, `reason`, `decided_at` | Catatan routing aktual. |
| `workflow_adhoc_requests` | `id`, `instance_id`, `source_task_id`, `action`, `requested_by`, `target_json`, `reason`, `state`, `resume_task_id`, `created_at` | Permintaan penambahan/perubahan node. |
| `workflow_delegations` | `id`, `from_user_id`, `to_user_id`, `scope_json`, `start_at`, `end_at`, `approved_by`, `status` | Delegasi resmi dengan batas waktu/kewenangan. |
| `workflow_audit_logs` | `id`, `instance_id`, `task_id`, `actor_id`, `event_type`, `before_json`, `after_json`, `occurred_at`, `correlation_id` | Jejak tindakan append-only. |
| `workflow_outbox_events` | `id`, `event_key`, `aggregate_id`, `payload_json`, `published_at`, `retry_count` | Delivery event secara andal. |
| `workflow_inbox_receipts` | `subscriber`, `event_id`, `received_at`, `processed_at` | Deduplikasi event masuk. |

**Indeks/constraint yang disarankan:**

- Unique `(workflow_key)` pada master dan `(definition_id, version_no)` pada versi.
- Unique `(version_id, node_key)` pada node definisi.
- Indeks `(module_key, entity_type, entity_id)` dan `(status, started_at)` pada instance.
- **Partial unique** satu instance aktif per `(workflow_key/definition_id, module_key, entity_type, entity_id)` untuk scope proses yang tidak boleh ganda.
- Indeks inbox pada `(assigned_user_id, status)`, `(assigned_org_unit_id, assigned_role_key, status)`, `(due_at, status)`.
- Unique `(task_id, idempotency_key)` atau tabel idempotency terpisah untuk mencegah keputusan ganda.
- FK ke node/instance, transaksi terkontrol, dan optimistic locking pada instance/task.
- `audit_logs` dan keputusan bersifat append-only; koreksi dicatat sebagai event/tindakan baru.

### 7.3 Hubungan ringkas

```mermaid
 erDiagram
    WORKFLOW_DEFINITIONS ||--o{ WORKFLOW_VERSIONS : has
    WORKFLOW_VERSIONS ||--o{ WORKFLOW_NODES : contains
    WORKFLOW_VERSIONS ||--o{ WORKFLOW_EDGES : contains
    WORKFLOW_NODES ||--o| WORKFLOW_ROUTING_POLICIES : routes
    WORKFLOW_NODES ||--o| WORKFLOW_ADHOC_POLICIES : controls
    WORKFLOW_DEFINITIONS ||--o{ WORKFLOW_INSTANCES : executes
    WORKFLOW_INSTANCES ||--o{ WORKFLOW_INSTANCE_NODES : has
    WORKFLOW_INSTANCES ||--o{ WORKFLOW_INSTANCE_EDGES : connects
    WORKFLOW_INSTANCE_NODES ||--o{ WORKFLOW_TASKS : generates
    WORKFLOW_TASKS ||--o{ WORKFLOW_DECISIONS : records
    WORKFLOW_INSTANCES ||--o{ WORKFLOW_ROUTE_DECISIONS : records
    WORKFLOW_INSTANCES ||--o{ WORKFLOW_ADHOC_REQUESTS : receives
```

> Ini **ERD konseptual**. Saat implementasi, normalisasikan target/resolver yang sering di-query dan dokumentasikan tipe `jsonb` beserta indeksnya (jika memakai PostgreSQL).

---

## 8. Workflow Designer dan antarmuka pengguna

### 8.1 Menu admin workflow

1. **Workflow Catalog** — daftar workflow, modul, versi aktif, status, pemilik.
2. **Flow Builder** — editor visual node, edge, rule, parallel, mandatory gate.
3. **Routing & Assignment** — target resolver, mode routing, candidate scope, fallback.
4. **Ad-hoc Policy** — tindakan yang diizinkan, batas, reviewer, return/resume policy.
5. **Conditions & Variables** — pemetaan field konteks yang tersedia dari modul bisnis.
6. **Simulation & Validation** — uji unit pemohon, nominal, role, user, dan hasil jalur.
7. **Publish & Version History** — draft, validasi, publish, retire.
8. **Workflow Monitoring** — instance aktif, bottleneck, SLA, task, dan audit graf nyata.

### 8.2 Tampilan di modul transaksi

- **Submission screen**: tombol `Ajukan` + pilihan tujuan **hanya jika** mode `MANUAL`/`HYBRID` meminta pilihan.
- **Task detail**: tampilkan informasi transaksi + status workflow, aksi yang benar-benar diizinkan, kandidat tujuan, dan alasan override.
- **Histori**: tampilkan garis waktu semua step/tindakan, siapa memproses, tujuan default vs aktual, review ad-hoc, revisi, dan lampiran bukti.
- **Current position**: tampilkan unit/jabatan/user pemroses saat ini (perhatikan kebutuhan privasi/otorisasi).
- **Monitoring**: gunakan **runtime graph**, bukan hanya template, karena ad-hoc membuat rute aktual berbeda.

### 8.3 Prinsip UX

- `AUTO` → jangan tampilkan kontrol memilih tujuan.
- `MANUAL` → blok submit sampai tujuan valid dipilih.
- `HYBRID` → tampilkan default yang dapat disunting; jika override aktif, minta alasan jika policy mensyaratkan.
- User hanya melihat menu tindakan yang diizinkan server (`capabilities`), bukan menebak izin berdasarkan role UI.
- Pisahkan tombol `Setujui`, `Minta Review`, `Kembalikan`, `Alihkan`, dan `Tolak` untuk menghindari ambiguitas.
- Ketika reviewer diminta membantu, approver asal tetap memegang keputusan final jika policy `RETURN_TO_REQUESTING_TASK`.

---

## 9. Arsitektur integrasi modul bisnis

```mermaid
flowchart LR
    FE["Vue 3 / UI Modul"] --> BE["Backend Modul: PR / Vendor / Contract"]
    BE -->|"Start / Query / Action API"| WF["Workflow Engine"]
    WF --> ORG["Organization + Auth Services"]
    WF --> DB[("Workflow DB")]
    WF -->|"Outbox Events"| BUS["Event Bus / Internal Queue"]
    BUS --> BE
    WF --> INBOX["Unified Workflow Inbox"]
    INBOX --> BE
```

**Modul bisnis bertanggung jawab atas:**

- Penyimpanan dan validasi transaksi/dokumen domain.
- Draft, edit/revisi, attachments, serta aturan sah-tidaknya sebuah submission.
- Penyediaan context untuk routing (nominal, unit asal, kategori, status dll.).
- Menyimpan relasi `workflow_instance_id` dan status bisnis.
- Bereaksi atas outcome workflow (`APPROVED`, `REJECTED`, `REVISION_REQUIRED`, dll.).
- Menampilkan kontrol workflow melalui API WME; tidak menentukan sendiri daftar tujuan tanpa validasi WME.

**Workflow Engine bertanggung jawab atas:**

- Menemukan definition+version yang aktif.
- Menentukan mandatory gate dan routing.
- Menentukan candidate user/jabatan/unit dan membuat task.
- Menyimpan keputusan, ad-hoc, fallback, delegasi, audit, SLA.
- Memublikasikan lifecycle event secara andal.
- Melindungi perubahan graf dan penyelesaian workflow dari bypass.

**Batas tegas:** WME **tidak** melakukan `UPDATE purchase_requests SET status='APPROVED'` secara langsung. Backend PR mengubah status domain setelah memproses event yang valid, atau melalui orchestration yang disepakati.

### 9.1 Pola integrasi yang disarankan

- Backend-to-backend melalui REST/internal service dengan autentikasi layanan (token service account/mTLS sesuai arsitektur).
- UI tidak memegang kewenangan menentukan assignee secara mandiri; frontend mengirim pilihan ke backend, backend meneruskan ke WME.
- **Outbox** untuk event keluar dari WME; **inbox/deduplication** di modul penerima.
- Context selalu berdasarkan field terdaftar (`context_schema`), data dari server dipercaya setelah validasi; jangan menerima nominal/role/unit sensitif mentah dari browser sebagai otoritas.
- `correlation_id` untuk melacak satu request dari modul asal sampai event workflow.

---

## 10. Panduan menempelkan WME ke modul baru — langkah demi langkah

Bagian ini dapat dijadikan checklist standar tim pengembang modul.

### Langkah 1 — Daftarkan tipe proses

Tentukan nama workflow dan resource bisnis:

| Field | Contoh PR | Contoh Vendor |
|---|---|---|
| `module_key` | `PROCUREMENT` | `VENDOR_MANAGEMENT` |
| `entity_type` | `PURCHASE_REQUEST` | `VENDOR_ONBOARDING` |
| `workflow_key` | `PURCHASE_REQUEST_APPROVAL` | `VENDOR_ONBOARDING_VERIFICATION` |
| `business_id` | `1520` | `8821` |
| `business_status_field` | `approval_status` | `verification_status` |

Jangan menautkan proses hanya dari ID numerik tanpa kombinasi tipe/modul; ID `1520` mungkin juga ada di modul lain.

### Langkah 2 — Definisikan context schema untuk routing

Contoh **context yang dikirim backend PR**, bukan browser:

```json
{
  "origin_unit_id": 42,
  "requester_id": 105,
  "amount": 250000000,
  "currency": "IDR",
  "procurement_method": "LIMITED_TENDER",
  "category_code": "IT_EQUIPMENT",
  "business_priority": "NORMAL"
}
```

Masing-masing field harus didaftarkan dengan tipe, apakah wajib, dan apakah boleh dipakai pada condition/routing. Untuk data yang dapat berubah ketika proses berjalan, tentukan kebijakan:

- `SNAPSHOT_AT_START` untuk dasar penentuan versi/alur yang perlu stabil dan auditable.
- `REFRESH_BEFORE_STEP` untuk atribut yang sah berubah (dengan pencatatan snapshot tiap evaluasi).
- `REQUIRES_RESTART` jika perubahan substantif (misalnya nominal atau item PR) mengharuskan approval ulang.

**Jangan menjalankan expression mentah dari user** dengan `eval`/SQL bebas. Gunakan DSL conditions terstruktur (field whitelist, operator whitelist, tipe tervalidasi).

### Langkah 3 — Konfigurasi workflow di WME

Admin memilih:

1. Trigger `ON_SUBMIT` / `ON_RESUBMIT`.
2. Tahapan, edge, required/must-pass node.
3. Resolver penerima pada tiap tahap.
4. Mode routing per tahap dan candidate scope.
5. Policy revisi, penolakan, dan ad-hoc.
6. Mandatory gates, kondisi, SLA, timeout/fallback.
7. Tes simulator dan publish versi.

**Module owner** dapat memilih `workflow_key`, sedangkan admin WME mengatur definisi tanpa perubahan kode modul.

### Langkah 4 — Sediakan endpoint preview sebelum submit

Saat user membuka form atau menekan `Ajukan`, backend modul memanggil **preview/resolve-entry** WME dengan context hasil pembacaan server.

**Usulan request**:

```http
POST /internal/workflows/preview
Content-Type: application/json
```

```json
{
  "workflow_key": "PURCHASE_REQUEST_APPROVAL",
  "business_ref": {
    "module_key": "PROCUREMENT",
    "entity_type": "PURCHASE_REQUEST",
    "entity_id": "1520"
  },
  "actor_id": 105,
  "context": {
    "origin_unit_id": 42,
    "requester_id": 105,
    "amount": 250000000,
    "currency": "IDR"
  }
}
```

**Usulan response**:

```json
{
  "valid": true,
  "definition_version": 3,
  "entry_routing": {
    "mode": "HYBRID",
    "selection_required": false,
    "default_option_id": "route_head_unit",
    "options": [
      {
        "option_id": "route_head_unit",
        "label": "Kepala Unit Pemohon",
        "target_kind": "ORG_POSITION",
        "target_label": "Kepala Unit Pengembangan Aplikasi"
      },
      {
        "option_id": "route_procurement_review",
        "label": "Unit Pengadaan - Review awal",
        "target_kind": "ORG_UNIT_ROLE",
        "target_label": "Reviewer Pengadaan"
      }
    ]
  },
  "warnings": []
}
```

Jika mode `AUTO` tidak perlu memilih; bila `MANUAL`, `selection_required=true` sampai opsi yang sah dipilih. Untuk mode `HYBRID`, default dapat digunakan selama tidak diwajibkan override secara eksplisit.

**Penting:** preview informatif, bukan jaminan yang berlaku selamanya. Saat start, WME harus menghitung/validasi ulang kandidat, jabatan aktif, versi, dan policy (menghindari TOCTOU).

### Langkah 5 — Jalankan workflow ketika transaksi disubmit

Urutan yang disarankan:

1. Backend modul memvalidasi hak submit dan kelengkapan data.
2. Backend memastikan transaksi masuk status `SUBMITTING`/`PENDING_WORKFLOW_START` (atau transactional outbox start command jika infrastruktur mendukung).
3. Backend memanggil **start** WME dengan `idempotency_key` stabil dan `correlation_id`.
4. WME mencatat instance, version snapshot, node awal dan task dalam transaksi internal.
5. Backend menyimpan `workflow_instance_id` lalu status domain `IN_APPROVAL`/`IN_VERIFICATION`.
6. Jika komunikasi gagal, lakukan retry idempotent/reconciliation; **jangan** membuat dua instance.

**Usulan request**:

```http
POST /internal/workflows/instances
Idempotency-Key: procurement:pr:1520:submit:1
```

```json
{
  "workflow_key": "PURCHASE_REQUEST_APPROVAL",
  "business_ref": {
    "module_key": "PROCUREMENT",
    "entity_type": "PURCHASE_REQUEST",
    "entity_id": "1520",
    "display_number": "PR-2026-00128",
    "detail_url": "/procurement/purchase-requests/1520"
  },
  "context": {
    "origin_unit_id": 42,
    "requester_id": 105,
    "amount": 250000000,
    "currency": "IDR"
  },
  "entry_routing": {
    "selected_option_id": "route_head_unit"
  },
  "source_revision": 1,
  "correlation_id": "pr-1520-submit-1"
}
```

**Usulan response**:

```json
{
  "instance_id": "wf_1001",
  "workflow_key": "PURCHASE_REQUEST_APPROVAL",
  "version": 3,
  "status": "RUNNING",
  "current_nodes": [
    { "instance_node_id": "win_501", "label": "Approval Kepala Unit" }
  ]
}
```

`actor_id` harus diperoleh dari konteks autentikasi tepercaya di backend; nilai yang dikirim client tidak boleh menjadi sumber izin utama. Link `detail_url` juga harus dibuat dari route yang terdaftar/di-whitelist.

### Langkah 6 — Integrasikan inbox dan halaman detail

Ada dua pilihan UX yang bisa hidup bersamaan:

- **Unified Workflow Inbox**: satu daftar task lintas-modul, yang membuka detail PR/vendor/kontrak sesuai `business_ref`.
- **Embedded Task Panel**: panel pada halaman detail transaksi untuk actor yang memiliki task aktif.

Panel cukup menggunakan data WME:

```http
GET /internal/workflows/instances/{instance_id}/summary
GET /internal/workflows/tasks?assigned_to=me&status=OPEN
GET /internal/workflows/tasks/{task_id}/available-actions
```

Contoh capabilities untuk task:

```json
{
  "task_id": "wft_880",
  "node": "HEAD_OF_DIVISION_APPROVAL",
  "actions": [
    { "action": "APPROVE", "label": "Setujui" },
    { "action": "REJECT", "label": "Tolak", "reason_required": true },
    { "action": "RETURN_FOR_REVISION", "label": "Kembalikan" },
    {
      "action": "REQUEST_REVIEW",
      "label": "Minta Review",
      "target_selection": {
        "required": true,
        "options": [
          { "option_id": "legal", "label": "Unit Legal" },
          { "option_id": "budget", "label": "Unit Anggaran" }
        ]
      }
    }
  ],
  "next_routing": {
    "mode": "HYBRID",
    "default_option_id": "to_director",
    "options": [
      { "option_id": "to_director", "label": "Direktur Operasi" },
      { "option_id": "to_budget", "label": "Verifikasi Unit Anggaran" }
    ]
  }
}
```

Frontend hanya merender tombol/selector yang diberikan backend. Backend WME tetap melakukan izin penuh saat command dikirim.

### Langkah 7 — Proses keputusan dan tujuan berikutnya

**Usulan endpoint**:

```http
POST /internal/workflows/tasks/{task_id}/complete
Idempotency-Key: wf-task-wft_880-approve-1
```

```json
{
  "decision": "APPROVE",
  "comment": "Sesuai untuk diproses",
  "next_routing": {
    "selected_option_id": "to_director"
  },
  "expected_task_version": 4
}
```

Aturan:

- Untuk `AUTO`, `next_routing` boleh dihilangkan.
- Untuk `MANUAL`, wajib ada `selected_option_id` valid.
- Untuk `HYBRID`, boleh kosong (menggunakan default), atau mengirim pilihan override.
- Untuk perubahan next node, simpan `workflow_route_decisions` termasuk alasan jika diminta.
- Pastikan actor memiliki task aktif, task belum selesai, dan versinya cocok; bila tidak, respons `409 CONFLICT` atau `403 FORBIDDEN`.
- Jangan menerima `next_node_id` arbitrary dari browser sebagai izin bypass. Gunakan `option_id` terbitan resolver/policy; server memvalidasi ulang.

### Langkah 8 — Tambahkan ad-hoc melalui command terpisah

**Usulan endpoint**:

```http
POST /internal/workflows/tasks/{task_id}/adhoc-requests
```

```json
{
  "action": "REQUEST_REVIEW",
  "targets": [
    { "option_id": "legal" },
    { "option_id": "budget" }
  ],
  "execution_mode": "PARALLEL",
  "completion_rule": "ALL",
  "blocking": true,
  "reason": "Mohon review legalitas dan ketersediaan anggaran"
}
```

Engine membuat node instance baru, task reviewer, dan menangguhkan task peminta sesuai resume policy. Setelah semua review selesai, task peminta dilanjutkan; engine **tidak otomatis menyetujui atas nama peminta**.

Untuk `INSERT_ADHOC_STEP`, `REDIRECT_NEXT`, `RETURN_FOR_REVISION`, dan `REASSIGN_TASK`, dapat digunakan endpoint command berbeda atau payload bertipe aksi yang sama; yang penting validasi dan auditnya eksplisit.

### Langkah 9 — Sinkronkan outcome ke modul asal

Modul bisnis **subscribe** minimal ke event:

| Event WME | Tindakan backend modul |
|---|---|
| `workflow.instance.started` | Kaitkan instance / set `IN_APPROVAL` atau `IN_VERIFICATION`. |
| `workflow.task.created` | Opsional: kirim pemberitahuan/kounter task. |
| `workflow.revision.requested` | Set `REVISION_REQUIRED`, aktifkan editor sesuai hak user. |
| `workflow.instance.rejected` | Set `REJECTED`, lock/unlock dokumen sesuai aturan bisnis. |
| `workflow.instance.completed` | Set `APPROVED`/`VERIFIED`; jalankan side-effect bisnis setelah idempotency check. |
| `workflow.instance.cancelled` | Set `CANCELLED` atau status yang dipetakan. |

**Contoh event completed**:

```json
{
  "event_id": "evt_9988",
  "event_type": "workflow.instance.completed",
  "occurred_at": "2026-10-27T06:30:00Z",
  "workflow_instance_id": "wf_1001",
  "workflow_key": "PURCHASE_REQUEST_APPROVAL",
  "business_ref": {
    "module_key": "PROCUREMENT",
    "entity_type": "PURCHASE_REQUEST",
    "entity_id": "1520"
  },
  "outcome": "APPROVED",
  "correlation_id": "pr-1520-submit-1"
}
```

Handler backend harus memastikan event belum diproses (`event_id`), instance cocok dengan transaksi, outcome valid, kemudian commit update status dan receipt secara atomik. Event yang datang dua kali tidak boleh mengubah status dua kali.

### Langkah 10 — Kelola revisi dan pengajuan ulang

Keputusan `RETURN_FOR_REVISION` menimbulkan event `workflow.revision.requested`. Modul membuka edit sesuai batasan.

Saat revisi disimpan, tentukan policy:

- `RESUME_SAME_STEP`: kembali ke approver yang meminta koreksi.
- `RESTART_FROM_FIRST_STEP`: ulang seluruh approval, umumnya untuk perubahan material.
- `RESUME_FROM_CHECKPOINT`: mulai dari tahapan tertentu yang ditetapkan policy.

Contoh command:

```http
POST /internal/workflows/instances/{instance_id}/resume
```

```json
{
  "source_revision": 2,
  "context": {
    "origin_unit_id": 42,
    "requester_id": 105,
    "amount": 300000000,
    "currency": "IDR"
  },
  "reason": "Revisi spesifikasi dan nominal sesuai catatan reviewer"
}
```

**Penting:** perubahan signifikan pada nominal/jenis/ruang lingkup harus memicu kebijakan invalidasi approval yang terdampak, bukan sekadar resume semua approval lama.

### Langkah 11 — Cancellation dan perubahan organisasi

- Modul asal dapat meminta `CANCEL`, jika role dan status mengizinkan.
- Jika user mutasi/berhenti atau jabatan kosong, admin WME menggunakan delegation/reassignment yang teraudit.
- Instance yang sedang berjalan tetap memakai **versi definisi** awal; bila ingin migrasi ke versi baru, buat fitur migrasi eksplisit, diuji, dan diaudit.

---

## 11. Contoh panduan implementasi frontend Vue 3

Pola yang disarankan adalah memakai komponen bersama, bukan menduplikasi desain workflow pada setiap modul.

### 11.1 Komponen reusable

| Komponen | Digunakan di | Fungsi |
|---|---|---|
| `<WorkflowSubmitAction>` | Form PR/Vendor/Kontrak | Preview entry routing lalu submit. |
| `<WorkflowStatusBadge>` | Daftar/detail transaksi | Status workflow dan current step. |
| `<WorkflowTaskActions>` | Detail transaksi | Tombol keputusan, dialog routing, ad-hoc, revisi. |
| `<WorkflowTimeline>` | Detail transaksi | Histori proses aktual. |
| `<WorkflowRoutePicker>` | Form dan dialog approval | Pilihan tujuan `MANUAL/HYBRID` berdasarkan server. |
| `<WorkflowAdhocDialog>` | Detail task | Permintaan review, sisip, paralel. |

### 11.2 Pseudocode integrasi pada form PR

```ts
// Disederhanakan: endpoint proxy di backend modul, bukan akses WME privileged dari browser.
const pr = ref<PurchaseRequest | null>(null)
const workflowPreview = ref<WorkflowPreview | null>(null)
const selectedRouteId = ref<string | null>(null)

async function loadSubmissionOptions() {
  workflowPreview.value = await api.get(`/purchase-requests/${pr.value!.id}/workflow-preview`)
  selectedRouteId.value = workflowPreview.value.entry_routing.default_option_id ?? null
}

async function submitPR() {
  const routing = workflowPreview.value!.entry_routing
  if (routing.selection_required && !selectedRouteId.value) {
    throw new Error('Pilih tujuan penerusan terlebih dahulu')
  }

  await api.post(`/purchase-requests/${pr.value!.id}/submit`, {
    selected_route_option_id: selectedRouteId.value
  })
  // Backend memvalidasi transaksi, recompute pilihan, dan start instance.
}
```

### 11.3 Pseudocode integrasi pada detail PR

```vue
<template>
  <PurchaseRequestDetail :pr="pr" />

  <WorkflowStatusBadge
    v-if="pr.workflowInstanceId"
    :instance-id="pr.workflowInstanceId"
  />

  <WorkflowTaskActions
    v-if="activeTaskId"
    :task-id="activeTaskId"
    @completed="reloadDetail"
  />

  <WorkflowTimeline
    v-if="pr.workflowInstanceId"
    :instance-id="pr.workflowInstanceId"
  />
</template>
```

`WorkflowTaskActions` harus meminta `available-actions` setiap kali dialog dibuka dan menjelang submit bila diperlukan. Tampilkan `route picker` hanya jika engine mengembalikan `MANUAL` atau `HYBRID`, serta `ad-hoc` hanya jika capability tersedia.

---

## 12. Contoh adapter backend per modul

Buat adapter yang konsisten. Contoh kontrak logis berikut menggunakan TypeScript-style pseudocode; bahasa backend dapat berbeda.

```ts
interface WorkflowBusinessAdapter<T> {
  workflowKey: string
  moduleKey: string
  entityType: string

  loadEntity(id: string): Promise<T>
  validateCanSubmit(entity: T, actor: AuthUser): Promise<void>
  buildRoutingContext(entity: T): Promise<Record<string, unknown>>
  getBusinessReference(entity: T): BusinessReference

  onWorkflowStarted(entityId: string, instanceId: string): Promise<void>
  onRevisionRequested(entityId: string, event: WorkflowEvent): Promise<void>
  onWorkflowCompleted(entityId: string, event: WorkflowEvent): Promise<void>
  onWorkflowRejected(entityId: string, event: WorkflowEvent): Promise<void>
}
```

Adapter Purchase Request melakukan `buildRoutingContext()` menggunakan `origin_unit_id`, nominal, metode, kategori. Adapter Vendor menggunakan `vendor_type`, `risk_level`, `business_classification`, `submission_status`, dan atribut lain yang diperlukan.

Backend modul sebaiknya mempunyai tabel relasi lokal sederhana, misalnya `business_workflow_links`:

| Kolom | Kegunaan |
|---|---|
| `module_key`, `entity_type`, `entity_id` | Referensi transaksi. |
| `workflow_key` | Tipe proses. |
| `workflow_instance_id` | ID aktual WME. |
| `business_revision` | Revisi transaksi terakhir. |
| `sync_status` | `SYNCED`, `PENDING`, `FAILED`. |
| `last_workflow_event_id` | Pendukung reconciliation/idempotency; receipt tetap per event. |

Jika arsitektur monolith, tabel link ini bisa digabung ke tabel domain (contoh `purchase_requests.workflow_instance_id`), namun tetap gunakan service boundary di kode.

---

## 13. Contoh konfigurasi dua workflow

### 13.1 PR: otomatis dan hybrid

```yaml
workflow_key: PURCHASE_REQUEST_APPROVAL
version: 3
business_context:
  required: [origin_unit_id, requester_id, amount, currency]
nodes:
  - key: START
    type: START
    routing:
      mode: AUTO
      default: UNIT_HEAD
  - key: UNIT_HEAD
    type: APPROVAL
    mandatory: true
    assignment:
      resolver: ORIGIN_ORG_HEAD
    routing:
      mode: AUTO
      default: DIVISION_HEAD
  - key: DIVISION_HEAD
    type: APPROVAL
    mandatory: true
    assignment:
      resolver: ANCESTOR_ORG_HEAD
      org_level_code: DIVISION
    routing:
      mode: HYBRID
      default: DIRECTOR_GATE
      allowed_options: [DIRECTOR_GATE, BUDGET_REVIEW]
      reason_required_on_override: true
    adhoc:
      allowed_actions: [REQUEST_REVIEW, ADD_PARALLEL_REVIEW, RETURN_FOR_REVISION]
      allowed_units: [LEGAL, BUDGET]
      max_inserted_nodes: 3
      review_return_policy: RETURN_TO_REQUESTING_TASK
  - key: BUDGET_REVIEW
    type: VERIFICATION
    assignment:
      resolver: ORG_UNIT_ROLE
      org_unit_code: BUDGET
      role_key: BUDGET_VERIFIER
  - key: DIRECTOR_GATE
    type: CONDITION
    rule:
      field: amount
      operator: gte
      value: 500000000
    on_true: DIRECTOR_APPROVAL
    on_false: END
  - key: DIRECTOR_APPROVAL
    type: APPROVAL
    mandatory_when:
      field: amount
      operator: gte
      value: 500000000
    assignment:
      resolver: ANCESTOR_ORG_HEAD
      org_level_code: DIRECTORATE
  - key: END
    type: END
```

**Catatan desain:** contoh YAML adalah *ilustrasi DSL*; edge aktual, kebijakan return dari `BUDGET_REVIEW` ke `DIRECTOR_GATE`, dan semua kondisi harus disimpan dan divalidasi lengkap di editor. Jika `BUDGET_REVIEW` ditambahkan melalui redirect, wajib memiliki jalur lanjutan; jangan membuat dead-end.

### 13.2 Vendor: paralel

```yaml
workflow_key: VENDOR_ONBOARDING_VERIFICATION
version: 1
nodes:
  - key: START
    type: START
    next: PARALLEL_START
  - key: PARALLEL_START
    type: PARALLEL_FORK
    branches: [COMPLIANCE_CHECK, PROCUREMENT_CHECK]
  - key: COMPLIANCE_CHECK
    type: VERIFICATION
    assignment:
      resolver: ORG_UNIT_ROLE
      org_unit_code: COMPLIANCE
      role_key: VENDOR_COMPLIANCE_VERIFIER
  - key: PROCUREMENT_CHECK
    type: VERIFICATION
    assignment:
      resolver: ORG_UNIT_ROLE
      org_unit_code: PROCUREMENT
      role_key: VENDOR_DATA_VERIFIER
  - key: PARALLEL_JOIN
    type: PARALLEL_JOIN
    completion_rule: ALL
    next: PROCUREMENT_HEAD_APPROVAL
  - key: PROCUREMENT_HEAD_APPROVAL
    type: APPROVAL
    mandatory: true
    assignment:
      resolver: POSITION
      position_code: HEAD_OF_PROCUREMENT
    adhoc:
      allowed_actions: [REQUEST_REVIEW, RETURN_FOR_REVISION]
  - key: END
    type: END
```

Untuk parallel join, setiap cabang harus **secara eksplisit** mengarah ke `PARALLEL_JOIN`; YAML di atas disederhanakan demi keterbacaan.

---

## 14. Status, keputusan, dan transisi

### 14.1 Status workflow instance

`CREATED` → `RUNNING` → (`WAITING_REVISION` / `SUSPENDED` / `COMPLETED` / `REJECTED` / `CANCELLED` / `FAILED`).

`COMPLETED` menunjukkan workflow selesai secara normal; `outcome` seperti `APPROVED`/`VERIFIED` ditentukan berdasarkan definisi dan keputusan proses, lalu diterjemahkan ke status domain oleh modul asal.

### 14.2 Status task

`OPEN` → `CLAIMED` → `COMPLETED`, dengan state lain seperti `PAUSED`, `REASSIGNED`, `CANCELLED`, `EXPIRED` sesuai kebutuhan.

### 14.3 Keputusan task

`APPROVE`, `REJECT`, `VERIFY`, `RETURN_FOR_REVISION`, `REQUEST_REVIEW`, `ESCALATE`, `FORWARD`. Setiap node type memiliki **allowed decision set** dan tidak semua keputusan mengakhiri task; misalnya `REQUEST_REVIEW` dapat mem-pause task yang sedang aktif.

### 14.4 Pemetaan status bisnis

| Status WME | PR | Vendor Onboarding |
|---|---|---|
| `RUNNING` | `IN_APPROVAL` | `IN_VERIFICATION` |
| `WAITING_REVISION` | `REVISION_REQUIRED` | `REVISION_REQUIRED` |
| `COMPLETED + APPROVED` | `APPROVED` | — |
| `COMPLETED + VERIFIED` | — | `VERIFIED` atau `ACTIVE` sesuai kebijakan domain |
| `REJECTED` | `REJECTED` | `REJECTED` |
| `CANCELLED` | `CANCELLED` | `CANCELLED` |

---

## 15. Aturan rule engine dan mandatory gates

### 15.1 Condition DSL yang aman

```json
{
  "all": [
    { "field": "amount", "operator": "gte", "value": 500000000 },
    { "field": "currency", "operator": "eq", "value": "IDR" }
  ]
}
```

Daftar operator awal: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `not_in`, `is_null`. Gunakan tipe terdaftar; normalisasi mata uang bila membandingkan lintas-currency, atau larang aturan nominal lintas-mata uang tanpa konversi yang jelas.

### 15.2 Invariant wajib

1. Tidak boleh mencapai `COMPLETED` bila masih ada mandatory gate yang semestinya aktif tetapi belum selesai.
2. Task yang sudah diputuskan tidak boleh diselesaikan lagi.
3. Actor tidak boleh meng-approve dirinya sendiri ketika kebijakan melarangnya, termasuk melalui delegasi.
4. Redirect hanya boleh memilih edge/target sah dan tidak boleh membuat dead-end atau bypass wajib.
5. Ad-hoc blocking tidak boleh diabaikan saat menghitung completion.
6. Parallel join tidak boleh selesai sebelum syarat ALL/ANY/QUORUM terpenuhi.
7. Perubahan konteks yang mengubah required gates harus memicu re-evaluation dan kemungkinan restart approval.
8. Yang boleh melakukan approval adalah assignee/claimant/delegate yang sah pada waktu keputusan; bukan sekadar user yang mengetahui `task_id`.

---

## 16. Keandalan, keamanan, dan audit

### 16.1 Idempotency dan concurrency

- Sediakan `Idempotency-Key` pada `start`, `complete`, `resume`, `cancel`, dan `adhoc`.
- Gunakan transaksi database untuk keputusan task + perpindahan token + pembuatan task selanjutnya + event outbox.
- Gunakan optimistic lock (`lock_version`) atau row lock agar dua approver tidak saling menimpa.
- Jangan mengandalkan HTTP callback sekali kirim; gunakan retry + deduplication.
- Sediakan mekanisme **reconciliation** untuk memperbaiki selisih status instance dan status bisnis akibat kegagalan jaringan.

### 16.2 Otorisasi

- Workflow policy memeriksa actor yang sah, organisasi/role aktif, delegasi, konflik kepentingan, dan scope kandidat.
- Backend modul juga memeriksa actor boleh melihat transaksi asal. Akses task **tidak otomatis** mengizinkan membaca semua data sensitif transaksi.
- Semua override wajib menyimpan before/after, actor, alasan, correlation ID, dan waktu.
- Batasi informasi kandidat ke kebutuhan UI (misalnya nama/jabatan aktif), sesuai kontrol akses data pegawai.

### 16.3 Audit trail minimum

`INSTANCE_STARTED`, `TASK_CREATED`, `TASK_CLAIMED`, `TASK_REASSIGNED`, `DECISION_RECORDED`, `ROUTE_OVERRIDDEN`, `ADHOC_REQUESTED`, `ADHOC_COMPLETED`, `REVISION_REQUESTED`, `INSTANCE_RESUMED`, `INSTANCE_COMPLETED`, `INSTANCE_REJECTED`, `INSTANCE_CANCELLED`, `ADMIN_MIGRATION`.

Jejak runtime harus memungkinkan auditor menjawab: **siapa mengajukan, siapa seharusnya menerima menurut aturan, siapa yang sebenarnya menerima, siapa mengalihkan, mengapa, kapan, dan hasil akhirnya apa**.

---

## 17. Pengujian dan simulation checklist

| Kasus | Ekspektasi |
|---|---|
| PR dari unit yang berbeda | Resolver memilih kepala unit/divisi induk masing-masing. |
| Jabatan kepala unit kosong | Block/fallback sesuai policy, tidak silent skip. |
| Satu user memegang dua jabatan | SoD/self-approval dipastikan tetap berlaku. |
| Manual routing tanpa tujuan | Submit ditolak secara terarah. |
| Hybrid tanpa override | Default route digunakan. |
| Hybrid override ke target terlarang | Request ditolak server dengan `403/422`. |
| Ad-hoc Legal + Anggaran paralel | Resume hanya setelah join sesuai rule. |
| Reviewer selesai | Approval asal masih perlu diambil. |
| Redirect melewati mandatory gate | Ditolak atau engine mengembalikan jalur wajib. |
| Dua user menyelesaikan task bersamaan | Hanya satu perubahan state sah; satunya `409`. |
| Event outcome dikirim dua kali | Status bisnis diperbarui sekali. |
| Nominal PR berubah usai review | Policy restart/invalidasi approval diproses. |
| Restrukturisasi saat instance berjalan | Snapshot versi dan assignment audit tetap konsisten. |
| Ad-hoc meminta reviewer yang kembali menunjuk dirinya | Terdeteksi loop/depth/authorization. |
| Cancel setelah selesai | Ditolak kecuali ada lifecycle domain tersendiri. |

### 17.1 Workflow Simulator harus menampilkan

- Context input dan versi workflow yang sedang diuji.
- Daftar node yang akan dilewati dan mandatory gates.
- Jabatan/unit/user hasil resolver (serta warning fallback).
- Pilihan default dan daftar route sah.
- Scenario branch kondisi dan parallel join.
- Potensi self-approval, node tidak terjangkau, dead-end, loop, task tanpa assignee, dan konflik SLA.

---

## 18. Tahap implementasi yang disarankan

### Fase 1 — Core reusable engine (MVP)

- Master definition/version + publish.
- Sequential approval/verification.
- Resolver hierarki, jabatan, unit role, dan user.
- AUTO/MANUAL/HYBRID + scope kandidat.
- Task inbox, keputusan, revisi, audit.
- API preview/start/complete + outcome events.
- Integrasi PR sebagai pilot.

### Fase 2 — Dynamic dan Ad-hoc

- Conditional routes dan mandatory gates.
- Parallel fork/join.
- Request review, insert node, redirect, return/resume.
- Policy pembatasan, loop protection, delegasi, fallback.
- Integrasi Vendor Onboarding.

### Fase 3 — Operasional dan perluasan

- Visual flow builder yang lebih kaya dan simulator lanjutan.
- SLA/escalation, reminders, monitoring bottleneck.
- Workflow analytics, workflow template library, admin migrations.
- Integrasi kontrak, pembayaran, pengadaan, disposisi, dan lainnya.

---

## 19. Checklist wajib bagi setiap modul yang ingin memakai WME

Sebelum dianggap terintegrasi, developer modul harus memenuhi semuanya:

- [ ] Mendaftarkan `module_key`, `entity_type`, dan `workflow_key` yang stabil.
- [ ] Mengimplementasikan validasi submit dan `buildRoutingContext()` dari data server.
- [ ] Menentukan pemilik `origin_unit_id`, pemohon, serta atribut konteks dan versi revisi.
- [ ] Menggunakan preview untuk memilih tujuan jika mode MANUAL/HYBRID.
- [ ] Memanggil start dengan idempotency, menyimpan `workflow_instance_id`, dan menangani retry.
- [ ] Menampilkan status dan timeline workflow di halaman detail.
- [ ] Menggunakan `available-actions` WME untuk approval/verification/ad-hoc.
- [ ] Menghindari hardcode approver atau daftar unit tujuan di frontend modul.
- [ ] Mengimplementasikan handler event outcome yang idempotent dan terautentikasi.
- [ ] Menetapkan perilaku revisi dan resubmit (resume, restart, checkpoint).
- [ ] Menjaga status bisnis dan status workflow konsisten melalui reconciliation.
- [ ] Menyediakan deep link aman dari unified inbox ke detail transaksi.
- [ ] Menguji hierarki, jabatan kosong, delegasi, konflik kepentingan, dan perubahan context.
- [ ] Mendokumentasikan mapping status PR/vendor terhadap status WME.

---

## 20. Keputusan arsitektur yang perlu dikunci saat kickoff

Berikut beberapa keputusan yang memengaruhi implementasi dan harus ditetapkan bersama tim:

1. **Deployment:** WME sebagai modul dalam monolith modular atau layanan terpisah? Kontrak API/event tetap disarankan meski monolith.
2. **Organization source:** master organisasi/SDM mana yang otoritatif, termasuk historinya?
3. **Task assignment model:** task dikirim langsung ke user, ke pool unit/role untuk di-claim, atau kombinasi?
4. **Parallel semantics:** apakah `ANY` membatalkan task cabang lain secara otomatis, atau hanya menutup join dan menandai sisanya tidak diperlukan?
5. **Approval policy:** siapa saja yang boleh override/adhoc, apakah dibutuhkan persetujuan atasan untuk menambah node tertentu?
6. **Revisi materiil:** field apa yang bila berubah mengulang approval (nominal, kategori, perubahan item, unit asal, vendor)?
7. **Model notifikasi:** in-app/email/WA terpisah dari engine (direkomendasikan melalui event).
8. **Retention:** kebijakan penyimpanan audit dan lampiran bukti harus disesuaikan dengan ketentuan perusahaan yang berlaku.

---

## 21. Kesimpulan desain

Bentuk akhir yang direkomendasikan adalah:

> **Workflow Definition (template berversi) + Routing/Authorization Policy + Runtime Graph + Task Engine + Business Module Adapter.**

Template menetapkan jalur dan gerbang wajib; routing policy menentukan apakah sistem atau user memilih tujuan; runtime graph menyimpan alur aktual termasuk korektor yang ditambahkan; task engine menjalankan keputusan dan audit; sedangkan adapter bisnis membuat PR, Vendor Onboarding, Kontrak, dan modul lain dapat memakai workflow yang sama **tanpa meng-hardcode alur**.

Kaidah terakhir: **fleksibel dalam pemilihan pelaksana dan rute, tetapi ketat dalam kewenangan, mandatory gate, histori, dan konsistensi status.**
