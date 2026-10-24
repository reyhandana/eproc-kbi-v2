# 21 — Contract Management (indeks)

**Goal:** Cluster modul pelaksanaan kontrak setelah tanda tangan. Rencana kerja lengkap: [`docs/superpowers/plans/2026-10-23-contract-management.md`](../superpowers/plans/2026-10-23-contract-management.md). Desain: [`docs/superpowers/specs/2026-10-23-contract-management-design.md`](../superpowers/specs/2026-10-23-contract-management-design.md).

**Refactor list/view/edit (2026-10-24):** [`docs/superpowers/plans/2026-10-24-contract-list-view-edit.md`](../superpowers/plans/2026-10-24-contract-list-view-edit.md) — pola rule 28; `kontrak` diganti `contract-closure`; preview dokumen di detail.

**Batas:** penutupan pengadaan (PO/SPK, Agreement, Kick Off) ada di `contract-closure`. Modul `kontrak` **retired** (kode dihapus; RBAC dicabut skrip `292`). BAST dan pelaksanaan hidup di cluster `contract*`.

## `module_id`

| `module_id` | Peran | onmenu | Fase |
|-------------|--------|--------|------|
| `contract-closure` | Penutupan pengadaan — buat header `contract` (pengganti `kontrak`) | 1 | 0 |
| `contract` | Daftar hub pelaksanaan | 1 | 1 |
| `contract-view` | Profil / detail kontrak + pratinjau dokumen | 0 | 1 |
| `contract-edit` | Form ubah meta kontrak (tab penuh) | 0 | 1 |
| `contract-bast` | Pemeriksaan, temuan, BAST (tahap paket) | 1 | 0–1 |
| `contract-bast-view` | Detail BAST | 0 | 1 |
| `contract-progress` | Milestone, laporan progres, verifikasi | 1 | 1 |
| `contract-payment` | Termin, syarat, tagihan, status bayar | 1 | 1–2 |
| `contract-warranty` | Garansi, klaim, retensi (+ dialog) | 1 | 2 |
| `contract-vendor-eval` | Daftar penilaian kinerja penyedia | 1 | 3 |
| `contract-vendor-eval-edit` | Form penilaian (tab penuh) | 0 | 3 |
| `contract-dashboard` | KPI portofolio (baca-saja) | 1 | 3 |

Logika bersama: `apps/mod/_shared/eprocContract*.ts` dan `eprocBast*.ts`. SPEC: `docs/modules/{module_id}/`. Skrip SQL: `276`–`290` (CM inti) + `291`–`296` (list/view/edit + closure).
