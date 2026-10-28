# SPEC: request-approval

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | 08b approval PR — inbox Purchase Request (`request`) |
| Requirement | FSD-3.2, FSD-3.3; Tech Spec §4 (Workflow Management Engine) |

## Tujuan Modul

Approver melihat **Purchase Request yang menunggu persetujuannya** di daftar inbox, lalu **Tinjau** membuka profil **`request-view`** (tab **Peninjauan** otomatis aktif) untuk menyetujui, memverifikasi, menolak, atau mengembalikan. Modul ini adalah **daftar + handler** keputusan (`approval_list` / `approval_get` / `approval_decide`); UI detail/keputusan hidup di `request-view`. Pembentukan tugas dan urutan langkah dilakukan **Workflow Management Engine** (`_shared/eprocApproval.ts` → `eprocWorkflowEngine.ts`) dengan definisi `PURCHASE_REQUEST_APPROVAL` (modul `workflow`). Logika get/decide bersama: `_shared/eprocRequestApprovalInbox.ts`.

`request_submit` di modul `request` yang memulai instance. Inbox ini yang memutuskan tugas milik user, lalu menyinkronkan `request_status` dan saldo pagu.

## Flow

1. Pemohon mengajukan Purchase Request di modul `request` (`request_submit`) → WME membuat `workflow_instances` + task OPEN/PENDING sesuai graph seed (Unit → Divisi → [opsional Anggaran] → gerbang Direktur); `request_status` menjadi `pending`. Bila ikatan pagu mengharuskan, saldo `plan_item` dicadangkan (`request_saldo_reserved`).
2. Approver membuka modul → halaman daftar standar UI (rule 25): breadcrumb, judul, 4 kartu ringkasan personal, filter + cari + Export CSV, tabel dengan urut server-side (`approval_list`).
3. **Tinjau** → `useRequestView('request-approval')` membuka `request-view` dengan payload `request_id`, `approval_tugas_id`, `initial_tab: 'peninjauan'`. Profil memuat PR + tab Peninjauan (form catatan + Tolak / Kembalikan / Setujui|Verifikasi).
4. Keputusan (`approval_decide` lewat action modul `request-view`, service `_shared`):
   - **Setujui** (`approve`) — catatan opsional; lanjut task berikutnya atau PR `disetujui` bila selesai. Pada node **HYBRID** (Kepala Divisi), UI menampilkan pilihan langkah berikutnya; opsi non-default dikirim sebagai `next_routing.selected_option_id`.
   - **Verifikasi** (`verify`) — sama seperti setuju untuk node `VERIFICATION` (label tombol dari WME).
   - **Kembalikan** — catatan wajib (≥ 3 karakter); PR `dikembalikan`; saldo tercadang dilepas.
   - **Tolak** — catatan wajib; PR `ditolak` (final); saldo tercadang dilepas.
5. Setelah sukses: event `fw:request-approval-decided` → daftar inbox memuat ulang; tab profil ditutup. `decideApproval` dan `syncRequestApproval` dalam **satu transaksi**. Jejak audit entitas `request` setelah transaksi.

### Status / state

Tugas WME: `OPEN`/`CLAIMED` → UI `menunggu`; terminal `COMPLETED` → UI `disetujui` (hasil keputusan disimpan di comment/outcome instance).

Purchase Request: `pending` → `disetujui` \| `ditolak` \| `dikembalikan`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `approver` | Aktor utama: daftar, detail, keputusan |
| `direksi` | Sama seperti `approver` (langkah Direktur) |
| `admin-sistem` | Akses modul (melihat tugas milik sendiri) |

Keputusan hanya oleh **assignee** tugas (engine juga memeriksa delegasi WME). Delegasi di UI belum didukung.

## Requirement yang Dicakup

- FSD-3.2 — Submit request masuk approval berjenjang; keputusan approver di inbox ini
- FSD-3.3 — Monitoring status tugas
- Tech Spec §4 — WME (`decideApproval` / `completeTask`, workflow key `PURCHASE_REQUEST_APPROVAL`)

## Tabel DB

### Ditulis (lewat engine `_shared`)

| Tabel | Fungsi |
|-------|--------|
| `workflow_tasks` / `workflow_instances` / terkait WME | Status keputusan + routing (via `decideApproval`) |
| `request` | Sinkron `request_status`, `approved_by`, `request_saldo_reserved` |
| `plan_item` | Lepas saldo pagu bila ditolak/dikembalikan dan sempat dicadangkan |
| `audit_log` | Jejak keputusan |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `request`, `request_detail`, `request_lingkup` | `request` | Header, deskripsi, ruang lingkup |
| `workflow_*` | WME / `workflow` | Timeline + tugas |
| `fw_users` | framework | Nama pemohon/approver |
| `md_metode` | master | Label metode di daftar/detail |
| `organisasi` | struktur | Nama unit |
| `plan_item` | `plan` | Saldo saat release |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `request-view` | buka profil + tab Peninjauan | `useRequestView` + payload `approval_tugas_id` / `initial_tab` (bukan `module('request-view')` dari Vue untuk data) |
| `request` | baca/tulis status PR | Knex + `_shared/eprocRequestApproval.ts` (bukan `module('request')`). Submit tetap `request_submit` |
| `workflow` | konfigurasi | Definisi `PURCHASE_REQUEST_APPROVAL` (nodes, edges, routing HYBRID) |
| `_shared/eprocApproval` | engine | `decideApproval`, `availableActionsForTugas` |
| `_shared/eprocRequestApprovalInbox` | get/decide | Dipakai handler `request-approval` dan `request-view` |
| `plan` | tulis saldo (tolak/kembali) | `releaseSaldoIfNeeded` ke `plan_item` |

Tidak boleh: impor handler modul lain; `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Bootstrap modul; return `{ ok: true }` | `developer`, `approver`, `direksi`, `admin-sistem` | 0 |
| `approval_list` | `approval` | `list` | Daftar tugas milik user + filter/summary | sama | 0 |
| `approval_get` | `approval` | `get` | Detail PR + timeline + `available_actions` + `next_routing` + `boleh_memutuskan` | sama | 0 |
| `approval_decide` | `approval` | `decide` | `keputusan` (`approve` \| `verify` \| `reject` \| `kembali`) + `catatan` + opsional `next_routing`; sinkron status + saldo | sama | 1 |

Registrasi: `docs/database/script/134_insert_request-approval_module.sql` (termasuk `data_list`).

## Event / Notifikasi

Belum ada notifikasi otomatis ke approver berikutnya. Keputusan menulis `audit_log` (`log=1` pada `approval_decide`).

## Dependensi Helper `_shared`

`eprocRequestApprovalInbox` (`approvalGet`, `approvalDecide`), `eprocApproval` (`decideApproval`, `availableActionsForTugas`), `eprocRequestApproval`, `eprocWorkflowEngine`, `eprocAudit`, `eprocMdHelpers`, `eprocStruktur`, `eprocTenant`, `fwModuleHelpers`, `fwUserFacingErrors`. Helper lokal: `request-approval-helpers.ts` (filter/sort daftar + re-export parse keputusan).

## Bukan Tanggung Jawab Modul Ini

- Form / ubah / ajukan Purchase Request — modul `request` + `request-edit` (`request_submit`)
- Profil PR + UI tab Peninjauan (form keputusan) — `request-view` (action `approval_*` di sana; service `_shared`)
- Mengatur definisi alur kerja — modul `workflow`
- Notifikasi ke approver berikutnya
- Tautan publik OTP — dinonaktifkan pada hard-cut WME
- Delegasi di UI
