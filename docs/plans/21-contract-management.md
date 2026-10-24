# 21 — Contract Management (indeks)

**Goal:** Cluster modul pelaksanaan kontrak setelah tanda tangan. Rencana kerja lengkap: [`docs/superpowers/plans/2026-10-23-contract-management.md`](../superpowers/plans/2026-10-23-contract-management.md). Desain: [`docs/superpowers/specs/2026-10-23-contract-management-design.md`](../superpowers/specs/2026-10-23-contract-management-design.md).

**Batas:** penutupan pengadaan (PO/SPK, Agreement, Kick Off) ada di `contract-closure`. Modul `kontrak` retired (kode dihapus; skrip `292` belum dieksekusi). BAST dan pelaksanaan hidup di cluster `contract*`.

## `module_id`

| `module_id` | Peran | Fase |
|-------------|--------|------|
| `contract-closure` | Penutupan pengadaan — buat header `contract`, tanpa BAST (pengganti `kontrak`) | 0 |
| `contract` | Daftar dan detail hub pelaksanaan | 1 |
| `contract-bast` | Pemeriksaan, temuan, BAST (tahap paket BAST) | 0–1 |
| `contract-progress` | Milestone, laporan progres, verifikasi | 1 |
| `contract-payment` | Termin, syarat, tagihan, status bayar | 1–2 |
| `contract-warranty` | Garansi, klaim, retensi | 2 |
| `contract-vendor-eval` | Penilaian kinerja penyedia (rekap periode + jenis pekerjaan) | 3 |
| `contract-dashboard` | KPI portofolio (baca-saja) | 3 |

Logika bersama: `apps/mod/_shared/eprocContract*.ts` dan `eprocBast*.ts`. SPEC: `docs/modules/{module_id}/`. Skrip SQL: `docs/database/script/276`–`290`.
