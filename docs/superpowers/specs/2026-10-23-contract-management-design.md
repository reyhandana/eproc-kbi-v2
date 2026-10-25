# Design: Contract Management (pasca penandatanganan)

| Field | Nilai |
|-------|-------|
| Tanggal | 2026-10-23 |
| Requirement | `docs/requirement/contract_management.md` |
| Status | Disetujui (brainstorming) |
| Plan implementasi | `docs/superpowers/plans/2026-10-23-contract-management.md` |

## 1. Ringkasan keputusan

| Topik | Keputusan |
|-------|-----------|
| Batas vs pengadaan | Hanya pelaksanaan **pasca tanda tangan**; PR/tender/bidding/evaluasi/penetapan di luar cakupan |
| Struktur modul | Beberapa `module_id` UI (cluster); tabel domain bersama; logika di `_shared` |
| Header data | Extend identitas kontrak yang ada; **rename tabel `kontrak` → `contract`** (+ anak `kontrak_*` → `contract_*`) |
| BAST | Satu tabel `bast` diperluas (penutupan & pelaksanaan, parsial/final); **modul/tahap BAST dipisah** dari `kontrak` → `contract-bast` |
| Pembayaran | App kelola syarat + tagihan + status; **pembayaran aktual sinkron dari keuangan** (`external_transaction_id` unik); stub dari Fase 1 |
| Lingkup plan | Detail penuh **Fase 0–3** |
| UI acuan | List/detail: rule 25 (`plan`); dashboard: `dev-ref-dashboard-customer`; form transaksi berat: rule 26 bila perlu |

## 2. Peta `module_id`

| `module_id` | Menu / peran | Fase utama |
|-------------|--------------|------------|
| `kontrak` | Penutupan pengadaan: buat `contract`, PO/SPK, Agreement, Kick Off, TTE — **tanpa BAST** | 0 (refactor) |
| `contract` | Daftar + detail hub pelaksanaan (tab Ringkasan + deep-link sibling) | 1 |
| `contract-progress` | Milestone, laporan progres, verifikasi | 1 |
| `contract-payment` | Termin, syarat, tagihan, status bayar (sinkron) | 1 |
| `contract-bast` | Pemeriksaan, temuan, BAST; target `md_tahap_module` untuk tahap BAST | 0–1 |
| `contract-warranty` | Garansi, klaim, retensi | 2 |
| `contract-vendor-eval` | Penilaian kinerja vendor | 3 |
| `contract-dashboard` | KPI portofolio & risiko | 3 (KPI ringkas boleh di `contract` F1) |

**Isolasi FW:** Vue hanya `module(MODULE_ID_sendiri, …)`. Navigasi antar modul lewat `modulesStore.openModule`. Handler boleh Knex ke tabel bersama; service domain di `apps/mod/_shared/eprocContract*.ts` / `eprocBast*.ts`.

## 3. Migrasi rename

| Lama | Baru |
|------|------|
| `kontrak` | `contract` (`contract_id`, `contract_nomor`, `contract_nilai`, `contract_status`, `contract_pola_penutupan`, …) |
| `kontrak_versi` | `contract_version` |
| `kontrak_legal` | `contract_legal` |
| FK `kontrak_id` di `po_spk`, `agreement`, `bast`, `kick_off`, seed, kode | `contract_id` |

Skrip idempoten di `docs/database/script/` (nomor ≥ **276**). Update semua referensi TypeScript/Vue/stage/seed. Modul folder `kontrak` **tetap** `module_id = kontrak` (penutupan); hanya nama tabel yang diganti.

**Mapping status lama → baru (header):**

| Lama | Baru (pelaksanaan) |
|------|---------------------|
| `draft` | `draft` |
| `berjalan` | `active` |
| `selesai` | `completed` (admin akhir → `closed` via aksi terpisah) |
| `dibatalkan` | `cancelled` |

Status tambahan: `pending_approval`, `suspended`, `terminated`, `expired`.

## 4. Kolom & tabel baru

### 4.1 Perluasan `contract`

Minimal: `contract_title`, `contract_type` (`barang`\|`jasa`\|`konstruksi`), `owner_unit_id`, `pic_user_id`, `progress_method`, `payment_method`, `initial_value`, `current_value`, periode garansi opsional, pajak/mata uang sesuai kebutuhan.

### 4.2 Fase 1 (MVP)

- `contract_item`
- `contract_milestone`
- `progress_report`, `progress_verification`
- `contract_payment_term`, `payment_term_requirement`
- `payment_request`, `payment_transaction` (UNIQUE `external_transaction_id` per tenant)
- `handover_request`, `handover_item`, `handover_inspection`, `inspection_finding`
- Perluasan `bast`: `bast_jenis` (`closure`\|`execution`), `bast_lingkup` (`partial`\|`final`\|…), `handover_request_id`, `bast_nomor` unik per tenant, versi/immutability
- `contract_document` (atau reuse pola lampiran yang sudah ada bila ada)
- Audit: `audit_log` + `writeAudit` / pola eproc existing; opsional `contract_activity` append-only bila kebutuhan timeline khusus

### 4.3 Fase 2

- `contract_amendment` (+ dampak ke milestone/termin/nilai)
- `contract_warranty`, `warranty_claim`
- Retensi / pelepasan jaminan (kolom atau tabel kecil)
- Requirement termin → referensi milestone / BAST / progres (validasi ketat)
- Stub hook gudang/aset (opsional)

### 4.4 Fase 3

- `vendor_performance_criterion` (config org) atau JSON kriteria di tenant_config
- `vendor_performance_review`, `vendor_performance_score`

### 4.5 Prinsip data

1. Progres resmi = laporan **terverifikasi** saja.
2. Bobot milestone aktif = 100% untuk model berbobot.
3. Progres ≠ BAST ≠ pembayaran.
4. Keuangan: `NUMERIC(18,2)`; dokumen final immutable.
5. Vendor own-data via `vendor_user` → `vendor_id` → `contract.vendor_id`.

## 5. Alur bisnis

```text
penetapan → kontrak (buat contract + PO/SPK/Agreement)
         → active → setup milestone & termin
         → laporan progres → verifikasi
         → [handover → inspeksi → BAST] (contract-bast)
         → syarat termin → tagihan → approve → sync payment
         → … loop …
         → (F2) garansi / addendum
         → (F3) evaluasi vendor → closed
```

**Tahap paket:** `md_tahap_module` untuk kode tahap BAST → `contract-bast`. Tahap `kontrak` / `po_spk` / `agreement` tetap → `kontrak`.

## 6. RBAC

Grup (baru atau reuse) + **`developer` penuh** wajib:

| `group_id` (usulan) | Hak utama |
|---------------------|-----------|
| `tim-pengadaan` | Setup kontrak pelaksanaan, monitor |
| `contract-owner` | PIC / awasi pelaksanaan |
| `vendor` | Progres, tagihan, ajukan pemeriksaan (own-data) |
| `pengawas-teknis` | Verifikasi progres, inspeksi |
| `pemeriksa-bast` | Approve/reject BAST (sudah ada) |
| `keuangan` | Verifikasi tagihan, terima sync bayar |
| `penilai-vendor` | Evaluasi (F3) |
| `executive` | Baca |

Akses transaksi sensitif difilter **per kontrak / unit / penugasan** di service, bukan hanya membership grup.

## 7. `_shared` & handler

| Artifact | Tanggung jawab |
|----------|----------------|
| `eprocContractHelpers.ts` + tes | Status matrix, sort whitelist, format kode, bobot milestone |
| `eprocContractService.ts` | CRUD header, list/summary, aktivasi, tutup |
| `eprocContractProgressService.ts` | Milestone, laporan, verifikasi |
| `eprocContractPaymentService.ts` | Termin, tagihan, sync payment |
| `eprocBastService.ts` (+ helpers) | Handover, inspeksi, BAST; dipindah/dieliminasi dari handler `kontrak` untuk BAST |
| `eprocContractWarrantyService.ts` | F2 |
| `eprocContractVendorEvalService.ts` | F3 |
| `eprocContractDashboardService.ts` | F3 (+ partial KPI F1 di contract get) |

Handler `apps/mod/{module_id}/{module_id}.ts` = `authorize` + dispatch tipis.

## 8. UX detail kontrak (`contract`)

Header tetap: nomor/judul, vendor, status, nilai berjalan, periode, PIC, aksi per role.

Tab: Ringkasan | Progres | Termin & Pembayaran | Pemeriksaan & BAST | Garansi | Evaluasi | Addendum | Dokumen | Riwayat — tab yang belum punya modul (F2/F3) menampilkan empty/coming atau deep-link setelah modul hidup.

Sibling modules: list operasional + buka detail/`contract` hub dengan konteks `contract_id`.

## 9. Fase rilis

| Fase | Deliverable |
|------|-------------|
| **0** | Rename DB+kode; pecah BAST dari `kontrak` → `contract-bast`; relink tahap; SPEC dasar |
| **1** | `contract`, `contract-progress`, `contract-payment`, pemeriksaan+BAST lengkap MVP, dokumen, audit, notifikasi inti |
| **2** | Addendum, dependency termin, garansi/retensi, notifikasi lanjut, stub keuangan/gudang |
| **3** | Evaluasi vendor, dashboard portofolio, rekap lintas kontrak |

## 10. Bukan tanggung jawab

- Buku besar / AP penuh (hanya sync ID + status bayar)
- Inventory/aset penuh (hook opsional)
- Memblokir vendor otomatis dari skor evaluasi
- TTE PKI eksternal (tetap internal seperti sekarang bila ada)

## 11. Risiko & mitigasi

| Risiko | Mitigasi |
|--------|----------|
| Rename `kontrak` menyentuh banyak file/seed | Satu skrip migrasi + checklist grep; Task 0 terpisah; uji seed plan 19 |
| Dua UI (`kontrak` vs `contract`) membingungkan | Menu: penutupan di alur paket; pelaksanaan di "Manajemen Kontrak"; SPEC batas tulis jelas |
| `bast` closure vs execution | Kolom `bast_jenis` + validasi status terpisah; UI `contract-bast` filter default execution |

## 12. Self-review

- [x] Tidak ada TBD kritis untuk keputusan arsitektur
- [x] Selaras requirement §1–19 dan pilihan brainstorming
- [x] Scope Fase 0–3 tercakup; eksekusi di plan terpisah
- [x] Nama modul/tabel konsisten (`contract-*`, tabel `contract`)
