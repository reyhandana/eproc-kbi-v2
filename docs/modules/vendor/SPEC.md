# SPEC: vendor

| Field | Nilai |
|-------|-------|
| Status | Implemented (Task 2 MVP) |
| Plan | `docs/plans/05-vendor.md` |
| Requirement | FSD-9.1–9.5, PRD 5.1; Tech Spec §6.1 / §6.2.1 / §7.1 (nama action mengikuti plan, bukan alias §7.1) |

## Tujuan Modul

Modul ini mengelola **siklus hidup penyedia** (vendor) yang sudah masuk operasional: profil & dokumen kualifikasi, verifikasi (model lain selain antrian onboarding utama), blacklist, penilaian kinerja, helpdesk, dan riwayat. Identitas login tetap `fw_users` (group `vendor`); badan usaha diikat lewat `vendor_user` (Tech Spec §6.2.1).

Modul ini adalah SSOT data vendor yang dibaca modul undangan/paket/kontrak lewat tabel domain — **bukan** lewat pemanggilan handler antar-modul.

### Manajemen Vendor — cakupan daftar (2026-10-23)

`vendor_list` menampilkan hanya **`active` / `deactivated` / `blacklisted`**. Penyedia **`onboarding`** (sudah daftar, dokumen belum lengkap) dan **`pending`** (Proses Verifikasi, termasuk pengajuan ditolak atau dikembalikan) hanya di **Onboarding Vendor** (`vendor-approval`). Usulan yang belum diajukan tetap di **Usulan Vendor**. Kolom kelengkapan (`kelengkapan_persen`) dihitung dari mesin onboarding yang sama dengan profil. KPI Nonaktif = `deactivated`. Entry baru → **`vendor-usulan-edit`**. Kolom `vendor_sumber`: `usulan` | `registrasi` | `admin`. Status pengajuan terpisah di `vendor_pengajuan_status`.

## Model verifikasi (2026-10-05)

Tombol dan alur verifikasi di Manajemen Vendor mengikuti `verification_model` pada Konfigurasi Mesin Pengadaan (`vendor_list` mengirim `summary.verification_model`, `vendor_get` mengirim `verification_model` + timeline `approval`):

| Model | Perilaku |
|-------|----------|
| `drt_simple` | Penyedia Menunggu Verifikasi punya tombol **Verifikasi** (konfirmasi → Aktif) dan **Tolak** (alasan wajib → Ditolak) di detail dan menu daftar. Aksi `vendor_verify`. |
| `compliance_review` | Tombol **Verifikasi Kepatuhan**: checklist 4 butir (dokumen, NPWP/NIB, bebas blacklist, pengurus/alamat); setuju wajib semua butir → Aktif (terverifikasi), tolak wajib alasan. Aksi `vendor_compliance_verify` (grup `tim-pengadaan`, `admin-master-data`, `developer`). |
| `staged_onboarding` | `vendor_submit` (dan `usulan_submit` dari unit) memulai approval (tipe `vendor_onboarding`); keputusan di modul **Onboarding Vendor** (`vendor-approval`). Setuju → Aktif, tolak → Ditolak, kembalikan → Draft. Bila pending tanpa instance (mis. diajukan saat model lain), `ensureVendorOnboardingWorkflow` saat buka profil/detail. |

Aksi lintas model ditolak server dengan pesan ramah (`assertVerificationModelIs`). Skrip: `148_insert_vendor_approval_module_dan_alur.sql`.

## Registrasi vendor mandiri (2026-10-05)

Tombol **Registrasi Vendor** di halaman login membuka dialog (standar `AppFormDialog`) dengan dua tipe: **Badan Usaha** (nama & telp penanggung jawab, nama/alamat/telp perusahaan, email) dan **Perorangan** (nama & telp penanggung jawab, email); wajib menyetujui vendor policy dan terms & conditions (teks placeholder). Rute publik tanpa JWT: `GET /api/auth/vendor-register-config` (`enabled`, `captcha`) dan `POST /api/auth/register-vendor` (payload `_t/_r` + enkripsi seperti login, captcha login bila aktif, kolom perangkap bot `website`, rate limit `FW_VENDOR_REGISTER_RATE_MAX` default 5/jam/IP). Layanan `vendorSelfRegister` (satu transaksi): `fw_users` (username = email huruf kecil, password acak 12 karakter di-hash), **hanya grup `vendor`**, `vendor` status **Draft** (tipe badan/perorangan, kode VND-n), PIC utama, riwayat `registrasi`, audit tanpa password. Kredensial dikirim lewat email (nodemailer; env `FW_MAIL_ENABLED`, `FW_SMTP_*`, `FW_MAIL_FROM`, `FW_APP_NAME`, `FW_APP_URL`); bila email tidak aktif/gagal, password tampil **sekali** di layar. Setelah login, vendor hanya melihat menu grup `vendor`; ia melengkapi data lalu mengajukan verifikasi (sesuai model verifikasi aktif). **Email yang sama:** email dianggap terpakai bila cocok dengan username **atau** kolom email akun mana pun (tanpa membedakan huruf) → ditolak ("Email ini sudah terdaftar…"). Pengecualian **kirim ulang kredensial**: bila akunnya hasil registrasi mandiri (username = email), **belum pernah masuk**, penyedianya masih **Draft**, email aktif, dan sudah lewat jeda 10 menit (`resendEligibility`) → akun dan penyedia lama dipakai (tidak ada vendor ganda), password baru dibuat dan dikirim ke email itu, riwayat dicatat, data formulir baru diabaikan. Password baru **tidak pernah** ditampilkan di layar pada kirim-ulang (bila email gagal → pesan galat); di dalam jeda → pesan tunggu. Matikan fitur: `FW_VENDOR_SELF_REGISTER=false`. Tenant: `FW_PUBLIC_REGISTRATION_TENANT_ID` atau satu-satunya `tenant_config`.

## Pembaruan data oleh penyedia (2026-10-05)

Penyedia memperbarui datanya lewat modul `penyedia-data` (lihat `docs/modules/penyedia-data/SPEC.md`). Penyedia **Aktif** boleh mengubah data, termasuk identitas wajib dan pengurus. Simpan tidak mengubah status. Status **Proses Verifikasi** hanya setelah **Ajukan Verifikasi**. Bila sudah Proses Verifikasi dan ada dokumen yang diminta revisi, penyedia hanya boleh mengubah dokumen itu lalu mengajukan kembali. Status tidak berubah, dan baris verifikasi baru tidak dibuat.

## Flow

### Registrasi mandiri (`vendor_insert`)

1. Calon vendor mengisi formulir portal (akun + data badan usaha). UI daftar/detail memakai `EprocDomainCard` + `AppTable` (pola chrome `master-metode`).
2. Handler (Task 2) dalam **satu transaksi Knex**:
   - insert `fw_users` + assign group `vendor`;
   - insert `vendor` (+ opsional `vendor_detail` / dokumen awal);
   - insert `vendor_user` (peran `pic`, `vendor_user_utama = true`) menghubungkan `user_id` ↔ `vendor_id`.
3. Status awal `vendor_status = draft` (atau `pending` sesuai cabang model verifikasi).
4. Catat `vendor_riwayat` kejadian registrasi bila relevan.

### Verifikasi (3 model dari `loadFlags().verification_model`)

Flag dibaca dari `tenant_config` lewat `_shared/eprocFlags.loadFlags` — **bukan** memanggil action `config-engine` dari Vue.

| Model | Alur ringkas | Status target |
|-------|--------------|---------------|
| `drt_simple` | Admin/Tim verifikasi satu langkah (`vendor_verify`) → lolos atau tolak beralasan | `active` \| `rejected` |
| `compliance_review` | Draft → review kepatuhan → approval berjenjang → hasil akhir | `active` \| `blacklisted` \| `deactivated` \| `rejected` |
| `staged_onboarding` | Onboarding → `pending` → antrian koreksi/approval → terverifikasi atau ditolak | `active` \| `rejected` (via `pending`) |

MVP (Task 2): implementasikan `drt_simple` penuh. Model `compliance_review` / `staged_onboarding` mengembalikan **422** pesan user-facing *“Model verifikasi belum aktif untuk organisasi ini…”* (`assertVerificationModelActive`) — tidak ada alur setara draft→active sampai fase berikutnya.

Setiap keputusan verifikasi menulis `vendor_verifikasi` (`vendor_verifikasi_model`, `vendor_verifikasi_status`, `vendor_verifikasi_alasan`) dan memperbarui `vendor_status`.

### Own-data scoping

Untuk user ber-group `vendor`: resolve `vendor_id` dari `vendor_user` berdasarkan `ctx.currentUser.userId` (`resolveVendorId`). **Jangan** percaya `vendor_id` mentah dari client. `vendor_list` internal tidak untuk group `vendor`; vendor memakai `vendor_get` / update own-data.

### Entry bertab & daftar/detail standar

Daftar tetap di modul ini. Detail satu penyedia dibuka sebagai tab `vendor-profile-view` (`useVendorProfileView`). Tambah/ubah dibuka sebagai tab penuh modul `vendor-profile-edit`. Penyedia memakai aksi `vendor_*` (masuk tinjauan). Tim pengadaan memakai aksi `staff_*` (langsung tersimpan, versi dan riwayat tetap ada).

### Update profil (`vendor_update`)

Vendor (own-data) atau developer dapat mengubah profil/dokumen. **Kunci administrasi (FSD-9.1):** handler menolak update jika vendor terkait **paket berstatus berjalan**. Implementasi defensif Task 2:

- Jika tabel `paket` belum ada (`hasTable` false) → **lewati** cek (anggap tidak ada paket berjalan).
- Jika tabel ada dan kolom `vendor_id` + `paket_status` ada → tolak bila ada baris dengan `paket_status IN ('berjalan', 'evaluasi')`.
- Set status minimal ini didokumentasikan di `helpers.ts` (`PAKET_STATUS_BERJALAN`); diperluas setelah DDL Plan 09 final.

### Blacklist (`vendor_blacklist`)

- **Layar:** modul `vendor-blacklist` (sementara/permanen, alasan, bukti, cabut). Tombol Blacklist di detail penyedia membuka modul itu.
- **API lama** `vendor_blacklist` tetap ada (mode direct): menulis baris + `vendor_status = blacklisted`. Bila tanggal selesai kosong, jenis dianggap permanen.
- **Fase berikutnya:** mode **approval** (`TenantConfig.blacklist_mode` / approver) — **belum** di-assign RBAC `approver`; dicatat di sini agar tidak dilupakan.

### Penilaian kinerja (`vendor_skor_submit`)

Tim Pengadaan mengisi skor per indikator (JSONB, **nilai numerik 0–100**) + predikat setelah pekerjaan/kontrak; opsional tautan `paket_id` (UUID nullable **tanpa FK** sampai tabel `paket` ada). Agregat memperbarui `vendor.vendor_rating_rata` (`NUMERIC(5,2)` — cukup untuk skor 0–100).

### Helpdesk (`vendor_tiket_create` / `vendor_tiket_resolve`)

1. Vendor membuat tiket (`open`).
2. Admin master-data / Tim Pengadaan menindaklanjuti → `in_progress` → `resolved` / `closed`.
3. Notifikasi status tiket lewat `fw-notifikasi` (Task 2+).

### Hubungan ke usulan / paket

- `usulan` membaca `vendor` untuk undangan (`usulan_vendor`) — handler usulan, bukan proxy HTTP ke modul ini.
- `paket` / tender / bidding / kontrak merujuk `vendor_id` / resolve `vendor_user`.
- `vendor_skor` / `vendor_riwayat` boleh menyimpan `paket_id` UUID nullable **tanpa FK** ke `paket` (Plan 09).

### Status / state (`vendor_status`)

`onboarding` → `pending` (Proses Verifikasi) → `active`

Cabang samping: `deactivated` \| `blacklisted`

Pengajuan ditolak atau dikembalikan tetap `pending` (`vendor_pengajuan_status` `ditolak` / `dikembalikan`). Revisi dari penyedia aktif juga menjadi `pending`. Hanya `active` yang boleh ikut tender.

Nilai CHECK: `onboarding` \| `pending` \| `active` \| `deactivated` \| `blacklisted`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib) |
| `admin-master-data` | Lihat daftar/detail; verifikasi; resolve tiket |
| `tim-pengadaan` | Lihat daftar/detail; verifikasi; blacklist (MVP direct); skor; resolve tiket |
| `vendor` | Buka modul (own); get/insert/update own-data; buat tiket |
| `executive` | Baca daftar & detail (monitoring) |

## Requirement yang Dicakup

- FSD-9.1 — Registrasi & profil; kunci update saat paket berjalan
- FSD-9.2 — Tiga model verifikasi (`verification_model`)
- FSD-9.3 — Blacklist (MVP direct; approval = fase berikutnya)
- FSD-9.4 — Penilaian kinerja (`vendor_skor`)
- FSD-9.5 — Helpdesk (`vendor_tiket`)
- PRD 5.1 — Vendor management inti MVP
- Tech Spec §6.2.1 — `fw_users` + `vendor_user`; transaksi registrasi

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `vendor` | Entitas badan usaha / individu penyedia | `tenant_id` |
| `vendor_detail` | Perluasan 1:1 (NIB, akta, pengurus, rekening, KBLI, …) | `tenant_id` |
| `vendor_user` | Penghubung `vendor` ↔ `fw_users` | `tenant_id`; UNIQUE `(vendor_id, user_id)` |
| `vendor_dokumen` | Dokumen kualifikasi | `tenant_id` |
| `vendor_verifikasi` | Jejak keputusan verifikasi per model | `tenant_id` |
| `vendor_blacklist` | Periode & alasan blacklist | `tenant_id` |
| `vendor_skor` | Skor kinerja (+ `paket_id` nullable tanpa FK) | `tenant_id` |
| `vendor_tiket` | Tiket helpdesk | `tenant_id` |
| `vendor_riwayat` | Riwayat kejadian (+ `paket_id` nullable tanpa FK) | `tenant_id` |
| `vendor_alamat` | Alamat kantor/gudang (satu per tipe) | `tenant_id`; UNIQUE `(vendor_id, tipe)` |
| `vendor_pengurus` | Manajerial: pengurus dan pemilik | `tenant_id` |
| `vendor_bank` | Rekening pembayaran | `tenant_id` |
| `vendor_pengalaman` | Pengalaman kerja | `tenant_id` |

Kolom kunci: Tech Spec §6.1; audit `created_by` / `updated_by` / `approved_by` / `created_at` / `updated_at` → `fw_users.user_id` (kecuali `vendor_user` mengikuti §6.2.1 + audit minimal yang ada di DDL). Unique NPWP: `(tenant_id, vendor_npwp)` bila NPWP diisi (partial unique index).

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` / `fw_group_has_users` / `fw_groups` | framework | Registrasi user + group `vendor`; FK audit; RBAC |
| `tenant_config` | `config-engine` | `loadFlags().verification_model` (dan nanti blacklist mode) |
| `paket` | `paket` (Plan 09) | Cek “paket berjalan” untuk kunci `vendor_update` — belum ada di Task 1 |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flags | `loadFlags(knex, tenantId)` → `tenant_config` |
| `usulan` | dibaca | Handler usulan SELECT `vendor` untuk undangan |
| `tender` / `bidding` | dibaca | Resolve `vendor_user` / `vendor_id` di handler mereka |
| `kontrak` | dibaca | Pemenang → `vendor_id` |
| `paket` | dibaca / tulis silang nanti | `paket_id` di skor/riwayat; kunci update profil |
| `fw-notifikasi` | tulis peristiwa | Status verifikasi, tiket (Task 2+) |
| `_shared` | baca | `eprocFlags`, `eprocTenant`, error user-facing |
| `vendor-user` | tulis silang | Admin pairing lintas vendor lewat modul `vendor-user` (tabel `vendor_user` yang sama); tab PIC di `vendor-edit` tetap untuk entry per vendor |
| `vendor-blacklist` | tulis silang | Layar daftar hitam menulis `vendor_blacklist` + status penyedia; profil membuka tab itu |
| `vendor-profile-view` | baca / aksi profil | Tab detail; event `fw:vendor-saved` memuat ulang daftar |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada di Task 1. Modul tetangga baca tabel `vendor` / `vendor_user` langsung dari handler mereka. Proxy picklist opsional bisa ditambah di fase UI bila perlu. |

## Daftar option/action

Nama `action_id` mengikuti **plan Task 2** (bukan alias Tech Spec §7.1 seperti `vendor_score_submit` / `helpdesk_ticket_*`).

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | `developer`, `admin-master-data`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `vendor_list` | `vendor` | `list` | Daftar vendor (internal) | `developer`, `admin-master-data`, `tim-pengadaan`, `executive` | 0 |
| `vendor_get` | `vendor` | `get` | Detail vendor (own-data untuk group `vendor`) | `developer`, `admin-master-data`, `tim-pengadaan`, `vendor`, `executive` | 0 |
| `vendor_insert` | `vendor` | `insert` | Registrasi (trx user+vendor+vendor_user) | `developer`, `vendor` | 1 |
| `vendor_update` | `vendor` | `update` | Ubah profil/dokumen (kunci bila paket berjalan) | `developer`, `vendor` | 1 |
| `vendor_submit` | `vendor` | `submit` | Ajukan verifikasi (draft/ditolak → pending) | `developer`, `admin-master-data`, `tim-pengadaan`, `vendor` | 1 |
| `vendor_delete` | `vendor` | `delete` | Hapus vendor draft (ditolak bila sudah dipakai) | `developer`, `admin-master-data`, `tim-pengadaan` | 1 |
| `vendor_verify` | `vendor` | `verify` | Keputusan verifikasi | `developer`, `admin-master-data`, `tim-pengadaan` | 1 |
| `vendor_blacklist` | `vendor` | `blacklist` | Blacklist MVP direct | `developer`, `tim-pengadaan` | 1 |
| `vendor_skor_submit` | `vendor_skor` | `submit` | Submit skor kinerja | `developer`, `tim-pengadaan` | 1 |
| `vendor_tiket_create` | `vendor_tiket` | `create` | Buat tiket helpdesk | `developer`, `vendor` | 1 |
| `vendor_tiket_resolve` | `vendor_tiket` | `resolve` | Tindak lanjut / tutup tiket | `developer`, `admin-master-data`, `tim-pengadaan` | 1 |
| `vendor_blast_send` | `vendor_blast` | `send` | Pemberitahuan massal (flag `blast_vendor_enabled`) | `developer`, `tim-pengadaan`, `admin-sistem` | 1 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Verifikasi lolos/tolak | `fw-notifikasi` + `log=1` | PIC vendor; jejak admin |
| Blacklist | `fw-notifikasi` + `log=1` | PIC vendor |
| Tiket dibuat / di-resolve | `fw-notifikasi` + `log=1` | Vendor ↔ tim internal |
| Insert/update/skor | `fw_log_activity` (`log=1`) | Audit |

Task 2: notifikasi opsional lewat `eprocNotify` pada verifikasi, blacklist, dan resolve tiket (gagal notifikasi tidak menggagalkan aksi utama).

## Dependensi Helper `_shared`

- `EprocDomainCard.vue` — chrome Card list/detail (pola `master-metode`)
- `eprocFlags.ts` — `loadFlags` / `verification_model`
- `eprocTenant.ts` — `resolveTenantId`
- `fwUserFacingErrors.ts` — `errValidate` / pesan domain
- `eprocVendorService.ts` / `eprocVendorHelpers.ts` — service dan helper vendor (dipakai `vendor` dan `vendor-edit`)

## Bukan Tanggung Jawab Modul Ini

- Undangan vendor ke usulan/paket — `usulan` / `paket`
- Submit harga, ronde bidding, evaluasi pemenang — `bidding` / `evaluasi`
- Orkestrasi tahap paket — `paket`
- Blast massal vendor (FSD-9.6) — fase konfigurabel terpisah
- Dashboard portal beranda vendor penuh (FSD-9.7) — ringkas di UI modul / fase dashboard
- Membuat tabel `paket` / `usulan`
- Layar daftar hitam (jenis, bukti, cabut) — modul `vendor-blacklist`. Aksi `vendor_blacklist` di modul ini tetap ada.
- Layar detail satu penyedia — modul `vendor-profile-view`. Aksi `vendor_get` di modul ini tetap ada untuk kompatibilitas.
- Mode blacklist ber-approval + assign group `approver` (fase berikutnya)
