# Design: dashboard — beranda tim pengadaan

**Tanggal:** 2026-10-27  
**Modul:** `dashboard`  
**Status:** Disetujui untuk implementasi  
**Acuan visual:** `apps/mod/vendor-dashboard/` (`VendorDashboardView` + `vendor-dashboard.css`)  
**Bukan acuan:** `dashboard-procurement` (analitik portofolio — tetap terpisah)

## Ringkasan keputusan

| Topik | Keputusan |
|-------|-----------|
| Siapa | First-load hanya `tim-pengadaan` (+ `developer` boleh buka). Grup lain tidak mendarat di sini. |
| Pendekatan | Ganti isi modul `dashboard` (bukan modul baru, bukan cabang per-grup di satu UI). |
| Pola UI | Sama dengan `vendor-dashboard`: sapaan, 4 KPI, beban kerja + perlu tindakan, daftar kerja, antrian approval, akses cepat, aktivitas. |
| Own-data | Paket dengan `paket_pic_user_id` = user login. Approval = tugas menunggu milik user. |
| Analitik | Tetap di `dashboard-procurement` (menu). Tidak digabung. |
| Demo UI | Tidak ada switch live/dummy di halaman (seperti vendor). Dummy hanya via API bila env mengizinkan. |
| Action | `data_list` + `stats_summary` (payload identik). |
| First-load lain | Grup yang sekarang jatuh ke fallback `dashboard` diarahkan ke beranda persona mereka. |

## Masalah

`dashboard` masih beranda generik FW (customer, order, heatmap, Chart.js). User `tim-pengadaan` mendarat di situ karena `first_load_module` kosong dan fallback aplikasi = `dashboard`. Itu bukan pekerjaan pengadaan.

`vendor-dashboard` sudah jadi pola beranda personal yang benar. Tim pengadaan butuh padanan itu, bukan salinan analitik `dashboard-procurement`.

## Pendekatan (yang dipilih)

Ganti isi `apps/mod/dashboard/` menjadi beranda PIC pengadaan. Set `fw_groups.meta.first_load_module = 'dashboard'` untuk `tim-pengadaan`. Grup lain yang belum punya first-load diarahkan ke modul persona agar pilihan “hanya pengadaan” tidak bocor lewat fallback.

Ditolak: modul baru `home-pengadaan` (tidak memperbaiki `dashboard`); satu file bercabang per grup (sulit dirawat).

## Pemetaan layar

| `vendor-dashboard` | Beranda `dashboard` |
|--------------------|---------------------|
| Eyebrow “Portal penyedia” | “Portal pengadaan” |
| Nama vendor + status | Nama user + nama unit (organisasi) |
| Undangan / tender aktif / dokumen / kontrak | Paket PIC saya / segera tenggat / pending approval / selesai tahun ini |
| Kelengkapan profil | Beban kerja PIC (pecahan status paket milik user) |
| Perlu tindakan | Tenggat lewat, tahap hampir habis, approval menunggu |
| Tender & aanwijzing | Paket prioritas PIC (maks. 8 baris) |
| Dokumen & legalitas | Antrian persetujuan saya (maks. 8 baris) |
| Akses cepat | Paket, Dashboard Pengadaan, Inbox, RUP |
| Aktivitas terakhir | Jejak paket / approval milik user (maks. 8) |

Kartu sapaan: judul “Selamat datang, {nama}”, aside tanggal hari ini. Tanpa kalender inline, tanpa chart, tanpa heatmap, tanpa berita/pengumuman.

## Arsitektur

```
Vue dashboard.vue
  → module('dashboard', 'stats'|'data', 'summary'|'list')
  → authorize
  → resolveTenantId
  → getProcurementHomeSummary (live | dummy)
       live: Knex paket / paket_detail / paket_tahap / organisasi / fw_users
             + listPendingForUser (eprocApproval — facade WME)
       dummy: dashboardDummy.ts (bentuk field identik)
  → DashboardHomeView (presentasi)
       emit open-module / open-process / open-inbox
  → shell: openModule / useProcurementProcess('dashboard')
```

Isolasi: Vue hanya `module('dashboard', …)`. Tidak impor handler modul lain. Tidak memanggil `module('dashboard-procurement', …)`.

### File

| File | Peran |
|------|--------|
| `apps/mod/dashboard/dashboard.ts` | Dispatch `data.list` / `stats.summary` |
| `apps/mod/dashboard/dashboardService.ts` | Facade live/dummy |
| `apps/mod/dashboard/dashboardSource.ts` | Resolve sumber (tanpa force demo di UI) |
| `apps/mod/dashboard/dashboardDummy.ts` | Tipe payload + data demo |
| `apps/mod/dashboard/dashboardServiceLive.ts` | Agregat own-data |
| `apps/mod/dashboard/helpers.ts` | Tenggat, perlu tindakan, label status, pecahan beban |
| `apps/mod/dashboard/helpers.test.ts` | Tes helper murni |
| `apps/mod/dashboard/dashboard.vue` | Orkestrator (pola vendor-dashboard.vue) |
| `apps/mod/dashboard/components/DashboardHomeView.vue` | Presentasi |
| `apps/mod/dashboard/dashboard.css` | Token `--dh-*` dari `--dv-*` vendor |
| `docs/modules/dashboard/SPEC.md` + `CHANGELOG.md` | Spec modul |
| `docs/database/script/378_dashboard_home_pengadaan_rbac.sql` | Action, grant, first-load |

Dihapus dari modul (tidak dipakai lagi): `CustomerHeatmap.vue`, `ContentFeedThumb.vue`, `dashboardLeaflet.js`, `dashboardContent.js`, `dashboardWelcomeData.ts`, `dashboardModel.ts` (tipe pindah ke dummy), Chart.js / `primevue/chart`.

Helper tenggat tidak diimpor dari `dashboard-procurement` (isolasi folder). Logika yang sama disalin ke `dashboard/helpers.ts` dan dites di sana.

## Kontrak payload

`data_list` dan `stats_summary` mengembalikan objek yang sama.

```ts
type ProcurementHomeSummary = {
  data_source: 'live' | 'dummy';
  is_dummy: boolean;
  profile: {
    display_name: string;
    unit_nama: string;
    last_login: string | null;
  };
  stats: {
    paket_pic: number;
    paket_pic_segera: number;
    perlu_tindakan: number;
    pending_approval: number;
    paket_selesai_tahun: number;
    nilai_hps_label: string;
  };
  beban_kerja: {
    percent: number;
    sections: Array<{ key: string; title: string; percent: number; complete: boolean; count: number }>;
  };
  perlu_tindakan: Array<{
    key: string;
    title: string;
    desc: string;
    badge: string;
    severity: 'danger' | 'warn' | 'info';
    module_id?: string;
  }>;
  paket_prioritas: Array<{
    paket_id: string;
    kode: string;
    judul: string;
    tahap: string;
    tenggat: string | null;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
  }>;
  antrian_approval: Array<{
    id: string;
    tipe_label: string;
    judul: string;
    created_at: string | null;
    deep_link: string;
  }>;
  aktivitas: Array<{
    title: string;
    desc: string;
    waktu: string;
    severity: 'success' | 'info' | 'warn';
  }>;
};
```

### Definisi angka

| Field | Definisi |
|-------|----------|
| `paket_pic` | Jumlah paket tenant dengan `paket_pic_user_id` = user dan status bukan `selesai` / `dibatalkan` / `tender_ulang` |
| `paket_pic_segera` | Subset `paket_pic` yang punya tenggat, dengan selisih hari 0…7 dari hari ini (termasuk yang sudah perlu tindakan hari ini) |
| `perlu_tindakan` | Jumlah paket PIC dengan tenggat ≤ hari ini (sama `isPerluTindakan` di plan dashboard-procurement) |
| `pending_approval` | Jumlah tugas menunggu milik user (`listPendingForUser`) |
| `paket_selesai_tahun` | Paket PIC `paket_status = 'selesai'` dengan tahun `paket_tanggal_selesai` bila ada, selain itu `created_at` = tahun berjalan |
| `nilai_hps_label` | Jumlah `paket_hps` paket PIC aktif, diformat ringkas Rupiah di server (contoh `Rp12,4 M`) |
| Tenggat baris | Tanggal selesai tahap `ongoing`; jika kosong, `paket_detail.paket_tanggal_selesai` |
| `beban_kerja.sections` | Empat ember PIC: Draft/siap, Berjalan, Evaluasi, Selesai tahun ini. `percent` = (jumlah terisi ember / total paket PIC termasuk selesai tahun ini) × 100 |
| `beban_kerja.percent` | Persen paket PIC aktif yang **bukan** perlu tindakan (0 bila tidak ada paket PIC) |
| `paket_prioritas` | Maks. 8 paket PIC aktif, urut `perlu_tindakan` desc lalu `tenggat` asc (null di akhir) |
| `antrian_approval` | Maks. 8 tugas pending user; `judul` = tipe + potongan `dokumen_id`; `deep_link` dari pemetaan tipe → `/m/{module}` |
| `aktivitas` | Maks. 8: gabungan `paket.updated_at` milik PIC dan tugas approval terbaru; label Bahasa Indonesia |

`profile.unit_nama` dari `getStrukturUserContext` (`organisasi_nama`); jika kosong, fallback `meta.organisasi_id` → `organisasi.organisasi_nama`; jika tidak, “—”. Kegagalan struktur tidak menggagalkan beranda.

## Navigasi UI

| Aksi | Mekanisme |
|------|-----------|
| Klik baris paket / “Lihat semua” paket | `useProcurementProcess('dashboard')` atau `openModule('paket')` |
| Klik baris approval | `openModule` ke `module_id` hasil pemetaan tipe yang sama dengan `dashboard-procurement` (`request` → `request`, `plan` → `plan`, `paket` → `paket`, dst.) |
| Akses cepat Paket | `openModule('paket', …)` |
| Akses cepat Dashboard Pengadaan | `openModule('dashboard-procurement', …)` |
| Akses cepat Inbox | `openModule('inbox', …)` |
| Akses cepat RUP | `openModule('plan', …)` |

Tidak ada tombol “Lengkapi profil”. Kartu beban kerja tidak membuka form.

## RBAC dan first-load

### Action

| action_id | option | action | Group |
|-----------|--------|--------|-------|
| `data_list` | `data` | `list` | `developer`, `tim-pengadaan` |
| `stats_summary` | `stats` | `summary` | `developer`, `tim-pengadaan` |

Modul tetap `onmenu=0`, `onview=tab-no-close`, aktif. Nama: “Dashboard”. Deskripsi: “Beranda pekerjaan tim pengadaan.”

Grant `dashboard` yang sebelumnya diberikan ke semua grup (skrip 377) **ditarik** kecuali `developer` dan `tim-pengadaan`, supaya grup lain tidak membuka beranda pengadaan lewat tab/shortcut.

### First-load (idempoten, tidak menimpa nilai yang sudah terisi)

| group_id | first_load_module |
|----------|-------------------|
| `tim-pengadaan` | `dashboard` |
| `unit-pemohon` | `dashboard-permintaan` (hanya jika kosong) |
| `approver` | `dashboard-permintaan` (hanya jika kosong) |
| `keu` | `inbox` (hanya jika kosong) |
| `kepatuhan` | `inbox` (hanya jika kosong) |
| `legal` | `inbox` (hanya jika kosong) |
| `penilai-vendor` | `inbox` (hanya jika kosong) |
| `admin-sistem` | `inbox` (hanya jika kosong) |
| `vendor` | tidak diubah (`vendor-dashboard`) |
| `executive` | tidak diubah (`dashboard-eksekutif`) |
| `developer` | tidak diubah (boleh tetap fallback `dashboard`) |

Setelah skrip: login ulang.

## Error dan empty

- Tanpa `data_list` / `stats_summary`: `AppPageAlert` “Anda tidak memiliki izin untuk melihat dashboard ini.”
- Gagal API: `formatUserFacingError` di `AppPageAlert`, bukan toast.
- Tenant hilang: `errValidate` sesi organisasi.
- Daftar kosong: teks ramah (“Belum ada paket yang menjadi tanggung jawab Anda.” / “Tidak ada tindakan yang perlu dilakukan saat ini.” / “Tidak ada antrian persetujuan.” / “Belum ada aktivitas.”).
- Dummy di production: tetap `ERR_VALIDATE_422` lewat resolver sumber yang ada.

## Tes

- `helpers.test.ts`: `resolveTenggat`, `hariRelatif`, `isPerluTindakan`, `isSegera` (0–7 hari), `formatNilaiHpsRingkas`, pecahan `bebanKerjaSections`.
- Dummy: objek memenuhi tipe `ProcurementHomeSummary` (dicek tes bentuk field wajib).
- Tidak menambah tes E2E browser di rencana ini.

## Di luar lingkup

- Chart, filter tahun/organisasi, daftar prioritas berhalaman (`dashboard-procurement`).
- Mutasi paket, approval decide, unggah dokumen.
- Mengubah `vendor-dashboard` atau `dashboard-eksekutif`.
- Mengganti `DEFAULT_HOME_MODULE_ID` di `fwStartupModule.js` (tetap `dashboard`; yang berubah adalah isi + first-load grup).
- Commit otomatis.

## Dokumentasi modul

Saat implementasi: `docs/modules/dashboard/SPEC.md` + `CHANGELOG.md` (rule 22). Spec modul merujuk desain ini.
