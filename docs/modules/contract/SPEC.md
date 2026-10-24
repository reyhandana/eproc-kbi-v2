# SPEC: contract

| Field | Nilai |
|-------|-------|
| Status | Draft (Fase 0 fondasi — belum ada handler/UI) |
| Plan | `docs/superpowers/plans/2026-10-23-contract-management.md` |
| Design | `docs/superpowers/specs/2026-10-23-contract-management-design.md` |
| Requirement | `docs/requirement/contract_management.md` |

## Tujuan Modul

Modul **`contract`** adalah **hub pelaksanaan kontrak pasca penandatanganan**: daftar portofolio, detail kontrak dengan tab Ringkasan, dan deep-link ke modul sibling (`contract-progress`, `contract-payment`, `contract-bast`, dll.). Modul ini **bukan** penutupan pengadaan (PO/SPK/Agreement awal) — itu tetap di modul **`kontrak`**.

Masalah bisnis: setelah kontrak aktif, tim perlu satu titik masuk untuk memonitor progres, termin/pembayaran, pemeriksaan/BAST pelaksanaan, garansi, dan evaluasi vendor — tanpa mencampur alur closure pengadaan.

## Batas vs modul `kontrak`

| Aspek | `kontrak` | `contract` |
|-------|-----------|------------|
| Fase bisnis | Penutupan pengadaan (buat header, PO/SPK, Agreement, Kick Off, TTE, Legal handoff) | Pelaksanaan pasca tanda tangan |
| BAST | **Keluar** (pindah ke `contract-bast`, Task Fase 0) | Deep-link / tab ke `contract-bast` |
| Menu | Alur paket / penutupan | Manajemen Kontrak / pelaksanaan |
| `module_id` folder | `apps/mod/kontrak/` (tetap) | `apps/mod/contract/` (Fase 1) |

**Rename tabel (planned Fase 0, Task 0.2–0.3):** header `kontrak` → `contract`, `kontrak_versi` → `contract_version`, `kontrak_legal` → `contract_legal`; FK `kontrak_id` → `contract_id`. Kode runtime **masih** memakai nama lama sampai migrasi selesai — SPEC ini mendeskripsikan target.

## Flow (target Fase 1)

1. Kontrak header sudah ada (dibuat/diaktifkan dari penutupan `kontrak` atau transisi status → `active`).
2. Pengguna membuka **`contract`** — list + filter (unit, status, vendor, periode).
3. Detail hub: tab **Ringkasan** (header, nilai berjalan, PIC, milestone ringkas, KPI partial); tab lain deep-link atau embed sibling bila modul sudah hidup.
4. Modul sibling menangani operasi: progres, termin/tagihan, BAST pelaksanaan, garansi (F2), evaluasi vendor (F3).

### Status / state (header — target pasca migrasi)

`draft` → `pending_approval` → `active` → `suspended` \| `completed` → `closed` \| `terminated` \| `cancelled` \| `expired`

Mapping dari status lama `kontrak_status`: `berjalan` → `active`, `selesai` → `completed`, `dibatalkan` → `cancelled` (lihat design doc §3).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Setup/monitor pelaksanaan |
| `contract-owner` | PIC / awasi kontrak |
| `vendor` | Baca own-data + aksi di modul sibling |
| `executive` | Baca portofolio |

## Requirement yang Dicakup

- Contract Management requirement §1–19 (pelaksanaan; bukan PR/tender/evaluasi pengadaan)
- Design doc Fase 1: hub list/detail + integrasi sibling

## Tabel DB

### Ditulis (milik / perluasan Fase 0–1)

| Tabel | Fungsi | Catatan |
|-------|--------|---------|
| `contract` | Header pelaksanaan (rename dari `kontrak` + kolom baru) | Task 0.2 DDL |
| `contract_version` | Versioning dokumen | rename dari `kontrak_versi` |
| `contract_legal` | Jejak Legal | rename dari `kontrak_legal` |
| `contract_item`, `contract_milestone`, … | MVP Fase 1 | DDL terpisah |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `po_spk`, `agreement` | domain closure (`kontrak`) | Ringkasan penutupan di tab |
| `vendor`, `paket` | modul masing-masing | Konteks kontrak |
| `fw_users` | framework | PIC, audit |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `kontrak` | baca header/closure; tulis header saat penutupan | Tabel bersama `contract*`; **bukan** `module('kontrak')` dari Vue `contract` |
| `contract-progress` | sibling | `modulesStore.openModule` + `contract_id` |
| `contract-payment` | sibling | idem |
| `contract-bast` | sibling | idem |
| `contract-warranty`, `contract-vendor-eval`, `contract-dashboard` | sibling F2–F3 | idem |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue untuk data bisnis.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Belum ada (Fase 1) |

## Daftar option/action (planned Fase 1)

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka modul | `developer`, … | 0 |
| `contract_list` | `contract` | `list` | Daftar kontrak pelaksanaan | TBD | 0 |
| `contract_get` | `contract` | `get` | Detail hub + ringkasan KPI | TBD | 0 |

*(Registrasi RBAC dan action lengkap — Task Fase 1.)*

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Aktivasi / suspend / tutup kontrak | `fw-notifikasi` / audit | PIC, Tim Pengadaan (Fase 1) |

## Dependensi Helper `_shared` (planned)

- `eprocContractHelpers.ts`, `eprocContractService.ts` — list/summary, status matrix, aktivasi (design doc §7)
- `fwModuleHelpers`, `fwUserFacingErrors`, `eprocAudit`, `eprocNotify`

## Bukan Tanggung Jawab Modul Ini

- Penutupan pengadaan: insert kontrak dari penetapan, PO/SPK, Agreement awal, Kick Off, TTE closure — modul **`kontrak`**
- Submit/approve BAST closure pengadaan — **`contract-bast`** (pasca pemisahan)
- Buku besar / AP penuh; inventory/aset penuh
- PR, tender, bidding, evaluasi, penetapan

## Referensi kode (inventory Task 0.1)

Path yang masih merujuk `kontrak_id`, `.from('kontrak'`, `kontrak_versi`, `bast_submit`, atau `bast_approve` (baseline sebelum rename/pemisahan BAST):

**`docs/database/script/`:** `053_create_kontrak_tables.sql`, `044_insert_paket_stage_actions.sql`, `054_insert_kontrak_module.sql`, `075_seed_plan19_happy_path_mvp.sql`, `109_create_md_jenis_kontrak_tables.sql`, `161_alter_kontrak_spk_detail.sql`, `168_seed_dummy_alur_pengadaan.sql`, `180_seed_dummy_tahap_lengkap.sql`

**`apps/mod/`:** `kontrak/kontrak.ts`, `kontrak/kontrak.vue`, `kontrak/saya.ts`, `kontrak/components/KontrakSayaView.vue`, `master-jenis-kontrak/*`, `paket/stages/po_spk/*`, `paket/stages/agreement/index.ts`, `paket/stages/bast/index.ts`, `paket/components/stages/po_spk/SpkBody.vue`, `paket/proses-service.ts`, `paket-pekerjaan/stages/status/service.ts`, `procurement-process/stages/po_spk_kontrak.ts`, `procurement-process/stages/reset.ts`, `_shared/eprocPlanService.ts`, `_shared/eprocProcReqService.ts`, `_shared/eprocRequestService.ts`, `_shared/eprocSanggahService.ts`, `paket/stages/penetapan_pemenang/service.ts`

Daftar lengkap = output perintah inventory di Task 0.1 plan; dipakai checklist Task 0.2–0.3.
