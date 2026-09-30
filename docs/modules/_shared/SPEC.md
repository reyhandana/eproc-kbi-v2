# SPEC: _shared

| Field | Nilai |
|-------|-------|
| Status | Draft |
| Plan | `docs/plans/01-shared-helpers.md` |
| Requirement | Tech Spec §6.1 (Approval Engine & Audit), Plan 01 Task 1–3 |

## Tujuan Modul

Helper lintas modul di `apps/mod/_shared/` menyediakan layanan **tenant**, **audit**, **notifikasi**, **approval**, dan **feature flag** agar modul domain `eproc-*` tidak menduplikasi logika otorisasi, isolasi tenant, jejak audit, dan alur persetujuan.

Bukan `fw_modules` — tidak ada UI atau registrasi RBAC sendiri. Handler modul domain mengimpor helper TypeScript ini (diizinkan FW); helper **tidak** mengimpor handler `apps/mod/*`.

## Flow

### Approval (konsep)

1. Modul domain memanggil `startApproval` saat dokumen disubmit — **snapshot dokumen** dari pemanggil disimpan di `approval_instance_snapshot` (bukan salinan matrix).
2. Sistem memilih **alur master** (`md_alur` dari `master-alur-sistem`) lebih dulu: alur aktif tenant dengan `alur_flag` memuat tipe dokumen, cocok instansi pemohon (atau semua instansi) dan rentang nilai dokumen (`params.nilai`; min inklusif, max eksklusif). Spesifik menang (instansi, lalu punya rentang), tie-break dibuat paling lama. Bila tidak ada alur yang cocok → **fallback** ke matrix pertama untuk tenant + `approval_matrix_tipe_dokumen` (`orderBy('approval_matrix_id', 'asc')`); kolom `approval_matrix_kondisi` tetap belum dievaluasi. Logika di `_shared/eprocAlurResolver.ts`.
3. Sistem membuat baris `approval_tugas`: dari langkah alur (aktif, urut; tembusan bukan tugas; aksi `finish` memotong langkah berikutnya; `loop` dan langkah `Pilihan` ditolak 422; approver yang sama dengan pemohon dilewati) atau dari `approval_level` matrix (fallback). Approver langkah alur: `Jabatan` = pemegang jabatan; `Organisasi` = kepala unit; `Level`/`All Level` = kepala unit pada level itu di rantai induk unit pemohon. Bila skrip 119 sudah dijalankan, `approval_instance_alur_id` dan `approval_tugas_alur_level_id` terisi, dan ringkasan alur masuk `approval_instance_snapshot._alur`.
4. Approver memutuskan lewat `decideApproval` (`approve` | `reject` | `kembali` saja; nilai lain → 422) — update tugas **atomik** (`WHERE approval_tugas_status = 'menunggu'`); 0 baris = sudah diputuskan / race.
5. `startApproval` dan `decideApproval` berjalan dalam **transaksi**: pakai trx pemanggil bila `knex.isTransaction`, else `knex.transaction(...)`.
6. `startApproval` menolak bila sudah ada instance **non-terminal** (`menunggu` / `draft`) untuk tenant + tipe dokumen + `dokumen_id` yang sama (cek kode + partial unique index di DDL).
7. Instance `ditolak` / `dikembalikan` menandai sisa tugas `tertunda`/`menunggu` sebagai `dilewati`.
8. Delegasi aktif (`approval_delegasi`) mengizinkan aktor delegat memutuskan tugas pemilik.
9. Paket RUP (`plan_item`): `eprocPlanApproval.ts` — `submitPlanItemForApproval` (tipe `plan`, nilai = pagu), `syncPlanItemApproval` (lazy sync status paket dari instance terminal), `loadPlanApprovalTimeline`, konstanta `PLAN_ITEM_STATUS_SIAP` (`disetujui`); dipakai `plan`, `plan-approval`, `paket`, `request`. Juga `loadPlanAktivitas`/`describeAktivitas` (Aktivitas Terakhir dari `audit_log`) dan `eprocDetailRules.ts` (hari relatif, durasi, utilisasi, inisial) untuk halaman detail `plan` dan `plan-approval`.
9. Mode tautan publik + OTP (`approval_tautan_publik`) — `createPublicLink` menghasilkan token + OTP (OTP dikembalikan sekali; hash SHA-256 `tenant:otp:token` di DB). Kanal tugas → `public_otp`. Keputusan eksternal lewat `verifyPublicOtpAndDecide` atau route publik API tanpa JWT.

### Level group (MVP Plan 01)

Satu tugas per level `group`: assignee = anggota pertama `fw_group_has_users` menurut `user_id ASC` (lexicographic). Pola **claim-first** / **semua anggota** grup adalah Fase 2 — jangan diimplementasikan di Plan 01.

### Audit (konsep)

1. Modul domain memanggil `writeAudit` pada mutasi penting.
2. Helper menulis baris append-only ke `audit_log` dalam transaksi yang sama — gagal insert = gagalkan transaksi pemanggil.

### Status / state

**`approval_instance`:** `draft` → `menunggu` → `disetujui` | `ditolak` | `dikembalikan`

**`approval_tugas`:** `menunggu` → `disetujui` | `ditolak` | `dikembalikan` | `dilewati`

## Aktor

| `group_id` | Peran di helper ini |
|------------|---------------------|
| — | Bukan modul UI; semua grup bisnis yang punya action approval di modul domain mungkin menjadi approver lewat `approval_tugas` |

## Requirement yang Dicakup

- Tech Spec §6.0 — konvensi penamaan tabel/kolom domain
- Tech Spec §6.1 — katalog tabel `approval_*` dan `audit_log`
- Tech Spec §6.2 — kolom audit transaksional
- Plan 01 — shared helpers & approval engine

## Tabel DB

### Ditulis (milik helper `_shared`)

| Tabel | Fungsi |
|-------|--------|
| `approval_matrix` | Definisi matrix approval per tipe dokumen + kondisi (JSONB) |
| `approval_level` | Level/urutan dalam matrix (tipe + referensi jabatan/alur) |
| `approval_instance` | Instance approval per dokumen + snapshot dokumen pemanggil |
| `approval_tugas` | Tugas approval per user/urutan pada instance |
| `approval_tautan_publik` | Token + OTP hash untuk approval eksternal (Fase 2 aktif) |
| `approval_delegasi` | Delegasi approval antar user dalam rentang waktu |
| `audit_log` | Jejak audit append-only lintas entitas domain |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | framework | Resolve `tenant_id`, aktor audit, user approver |
| `instansi`, `organisasi`, `jabatan`, `user_jabatan`, `user_instansi` | `master-instansi` / `master-organisasi` / `master-user-instansi` | Konteks user + picklist jabatan/unit (`eprocStruktur`) |
| `fw-notifikasi` (via pola FW) | framework | Kirim notifikasi in-app (Task 2: `eprocNotify`) |
| `tenant_config` | `config-engine` | Feature flag per tenant (Task 3; sementara default) |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `usulan`, `paket`, `kontrak`, modul domain lain | konsumsi helper | Impor `eprocApproval` / `eprocAudit` dari handler — tulis/baca tabel `approval_*` / `audit_log` |
| `config-engine` | baca | `tenant_config` untuk `eprocFlags` (setelah Plan 04) |
| `fw-notifikasi` | tulis (via API/pola FW) | `eprocNotify` — bukan panggilan Vue lintas modul |

Tidak boleh: impor `{module_id}.ts` dari modul `eproc-*` lain ke helper `_shared`; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada — helper TypeScript, bukan dispatcher action |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| — | — | — | Bukan `fw_modules` | — | — |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Tugas approval baru | `fw-notifikasi` (via `eprocNotify`) | User di `approval_tugas` |
| Keputusan approval final | `fw-notifikasi` (opsional) | Pemohon / PIC dokumen |

## Helper `_shared` (Task 2–3)

| File | Fungsi |
|------|--------|
| `eprocTenant.ts` | `resolveTenantId(ctx)` dari `fw_users.meta` / sesi |
| `eprocAudit.ts` | `writeAudit(knex, { entity, id, action, before, after, userId })` |
| `eprocNotify.ts` | Wrapper notifikasi FW (insert/API sesuai pola existing) |
| `eprocApproval.ts` | `startApproval`, `decideApproval`, `listPendingForUser`, `createPublicLink`, `verifyPublicOtpAndDecide`, `getPublicApprovalInfo` |
| `eprocApprovalView.ts` | `loadApprovalTimeline(knex, tenantId, tipeDokumen, dokumenId)`, `loadRequestAktivitas`, `approvalStepsToAktivitas`, `mergeAktivitas` — tampilan riwayat persetujuan + aktivitas di detail (dipakai `plan`, `plan-approval`, `request-view`) |
| `eprocFlags.ts` | `defaultFlags()` / `loadFlags(knex, tenantId)` — baca `tenant_config` setelah Plan 04 |
| `eprocStruktur.ts` | `getStrukturUserContext`, `listStrukturJabatan`, `buildUserDomainContextForBoot`, `refreshUserInstansi`, `picklistInstansiForActor` — SSOT instansi/unit/jabatan (bukan `fw_users.meta`) |

## Konsumen Helper

Modul domain `eproc-*` yang membutuhkan submit/approve dokumen atau audit trail — minimal `usulan`, `paket`, `penetapan`, `kontrak`, dan modul lain yang Tech Spec §6.1 sebut memakai approval.

## Bukan Tanggung Jawab Modul Ini

- Registrasi `fw_modules` / RBAC (tidak ada modul UI `_shared`)
- Definisi matrix approval per tenant (dikelola modul konfigurasi / master data di fase berikutnya)
- UI daftar tugas approval (milik modul domain atau modul inbox terpisah)
- Halaman Vue khusus approval publik (MVP: route API + kirim OTP via `eprocNotify`/email stub)
- Log aktivitas framework `fw_log_activity` — `audit_log` adalah jejak domain bisnis terpisah
