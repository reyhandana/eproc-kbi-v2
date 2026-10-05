# SPEC: dashboard-vendor

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — (permintaan langsung user) |
| Requirement | Halaman utama grup `vendor` setelah login (desain mockup "Vendor Portal") |

## Tujuan Modul

Halaman ringkasan ("dashboard") yang ditampilkan pertama kali setelah user grup `vendor` login — menampilkan status kelengkapan profil penyedia, undangan/tender aktif, dokumen yang akan kedaluwarsa, kontrak berjalan, daftar tender & aanwijzing terbaru, daftar dokumen & legalitas, akses cepat ke modul terkait, dan aktivitas terakhir. Seluruh data bersifat **own-data** — vendor hanya melihat data miliknya sendiri (resolve `vendor_id` dari `vendor_user` berdasarkan user yang login).

## Flow

1. User grup `vendor` login → `fw_groups.meta.first_load_module = 'dashboard-vendor'` membuka modul ini sebagai tab awal (tidak bisa ditutup).
2. Modul memanggil `stats.summary` (atau `data.list` bila RBAC hanya mengizinkan itu) dengan `data_source=live` (default).
3. Handler resolve `tenant_id` (meta user) dan `vendor_id` (lewat `vendor_user`, shared helper `resolveVendorId`).
4. Bila `vendor_id` belum ada (user belum menyelesaikan registrasi penyedia) → tampilkan ringkasan kosong dengan ajakan melengkapi registrasi, bukan error.
5. UI menampilkan KPI, kelengkapan profil (reuse `evaluateForm` dari `_shared/eprocVendorFormRules.ts` — SSOT yang sama dengan form `vendor-edit`), daftar tindakan yang perlu dilakukan, tender/aanwijzing terbaru, dokumen & legalitas, akses cepat (navigasi tab ke `penyedia-data` / `tender` / `kontrak`), dan aktivitas terakhir (`vendor_riwayat`).

### Status / state

Tidak ada state transaksi sendiri — murni agregasi baca dari tabel vendor/tender/kontrak milik modul lain.

## Aktor

| `group_id` | Peran di modul ini |
|------------|---------------------|
| `developer` | Akses penuh (wajib) |
| `vendor` | Target utama — melihat ringkasan data miliknya sendiri (own-data, dipaksa di handler) |

## Requirement yang Dicakup

- Permintaan user: "buatkan module baru yaitu dashboard vendor, untuk kebutuhan setelah login vendor maka yang utama ditampilkan module tersebut" + mockup desain "Vendor Portal".

## Tabel DB

### Ditulis (milik modul ini)

Tidak ada — modul ini murni baca (read-only).

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `vendor`, `vendor_detail`, `vendor_user`, `vendor_dokumen`, `vendor_riwayat` | modul `vendor` / `vendor-edit` | Profil, kelengkapan, dokumen, aktivitas vendor yang login |
| `tender_undangan` | modul `tender` | Undangan tender milik vendor |
| `paket`, `paket_detail` | modul `paket` / `tender` | Judul, kode, jadwal paket yang diundang |
| `kontrak` | modul `kontrak` | Jumlah & nilai kontrak berjalan |
| `fw_groups.meta` | framework | `first_load_module = 'dashboard-vendor'` untuk grup `vendor` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor`, `tender`, `kontrak`, `paket` | baca tabel bersama | Knex langsung dari handler `dashboard-vendor.ts` — **bukan** memanggil handler modul lain |
| `penyedia-data`, `tender`, `kontrak` | navigasi UI | `modulesStore.openModule({ module_id, name, icon })` dari Vue — membuka tab modul lain, bukan memanggil API-nya |
| `vendor-edit` | navigasi UI | `useVendorEdit()` (composable shell `apps/web`) untuk tombol "Lanjutkan Pembaruan Data" |

Tidak boleh: impor `vendor.ts` / `tender.ts` / `kontrak.ts` lain, atau `module('vendor', …)` dari Vue modul ini.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|-----------------------|-----|
| `data_list` | Semua grup berhak | Ringkasan dashboard (sama dengan `stats_summary`, fallback bila `stats_summary` tidak di-grant) |
| `stats_summary` | Semua grup berhak | Ringkasan dashboard vendor (own-data) |

## Sumber data (live/dummy)

Mengikuti rule `fw/13-dashboard-data-source.md`: `dashboardVendorDummy.ts` (data contoh), `dashboardVendorServiceLive.ts` (query Knex), `dashboardVendorService.ts` (facade `resolveDashboardVendorDataSource`), `dashboardVendorSource.ts` (resolver + guard production). Dummy **mati otomatis** di `NODE_ENV=production` — hanya `live` yang aktif di deployment.

## Catatan implementasi

- Tahap pertama (saat ini): UI lengkap sesuai mockup + data **live** nyata untuk bagian yang skema tabelnya sudah tersedia (profil, undangan, tender, dokumen, kontrak, aktivitas). "Tahap" tender pada tabel "Tender & Aanwijzing Terbaru" belum dipetakan ke `paket_tahap` → `tahap.tahap_nama` (masih tanda `—`); dapat disempurnakan pada iterasi berikutnya.
- `first_load_module` untuk grup `vendor` diset lewat `UPDATE fw_groups SET meta = …` di skrip SQL — eksekusi manual oleh user (rule `17_sql-eksekusi-manual.md`).
