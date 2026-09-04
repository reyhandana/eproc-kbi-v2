# 02 — RBAC Groups E-Procurement

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** Mendaftarkan `fw_groups` aktor bisnis eProcurement dan siap di-assign ke modul pada plan berikutnya.

**Architecture:** Hanya mutasi tabel `fw_*` lewat SQL bernomor. Tidak ada modul UI baru — manajemen user tetap modul FW (`dev-module-user`, `dev-user-groups`, `user-group-management`).

**Tech Stack:** PostgreSQL, `docs/database/script/`.

## Global Constraints

Ikuti `00-overview.md`. Jangan buat tabel `users` domain. Vendor = group `vendor` di `fw_users`.

---

### Task 1: Seed groups

**Files:**
- Create: `docs/database/script/029_insert_eproc_groups.sql`
- Create: `docs/modules/rbac-eproc/SPEC.md` (dokumentasi matriks group, bukan module_id runtime)
- Create: `docs/modules/rbac-eproc/CHANGELOG.md`

**Interfaces:**
- Produces `group_id` (Tech Spec §7):

| group_id | Label |
|----------|-------|
| `admin-sistem` | Admin Sistem |
| `admin-master-data` | Admin Master Data |
| `unit-pemohon` | Unit Pemohon |
| `approver` | Approver |
| `tim-pengadaan` | Tim Pengadaan |
| `keu` | Keuangan (pluggable) |
| `kepatuhan` | Kepatuhan (pluggable) |
| `tim-pemeriksa` | Tim Pemeriksa |
| `legal` | Legal |
| `pemeriksa-bast` | Pemeriksa BAST |
| `vendor` | Vendor/Penyedia |
| `executive` | Executive |

- [ ] **Step 1:** INSERT `fw_groups` idempoten (`ON CONFLICT (group_id) DO NOTHING`). Pertahankan group `developer` bawaan FW.
- [ ] **Step 2:** Jangan hapus group sample FW.
- [ ] **Step 3:** SPEC tuliskan matriks group → modul (salin Tech Spec §7).
- [ ] **Step 4:** Verifikasi di `dev-user-groups` setelah `db:apply` (hanya jika user minta eksekusi SQL).

**Catatan:** Assignment `fw_group_has_modules` / `fw_group_has_actions` dibuat **per plan modul**, bukan digabung di sini.
