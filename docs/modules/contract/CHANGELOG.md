# Changelog: contract

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — grup keu dihapus

### Removed

- Aktor `keu` dari lingkup baca portofolio. Grup luas: `developer`, `tim-pengadaan`, `executive`. Skrip `421`.

## 2026-10-24 — Form setup pindah

### Added

- Pensil daftar membuka `contract-edit` lewat `useContractEdit`.
- Event `fw:contract-saved` dengan `open_detail` memuat ulang daftar dan membuka profil.

### Changed

- Dialog ubah meta di daftar dihapus. Aktivasi tetap di menu daftar.

### Fixed

- (kosong)

### Removed

- Dialog meta pada `contract.vue`.

## 2026-10-24 — Daftar saja

### Added

- Klik baris membuka profil `contract-view` lewat `useContractView`. Deep-link dashboard (`contract_id` + `focus_at`) ikut membuka profil itu.
- Daftar memuat ulang saat profil mengirim `fw:contract-saved`.

### Changed

- Layar ini tidak lagi menampilkan detail inline. Dialog ubah meta dan aksi aktifkan tetap di daftar.

### Fixed

- (kosong)

### Removed

- `ContractDetailView` (pindah ke modul `contract-view`).

## 2026-10-24 — Verifikasi Fase 2–3

### Added

- Catatan uji manual cluster (belum dijalankan di browser: tabel `contract`, addendum, syarat termin, klaim garansi, penilaian, dan BAST masih kosong).

### Changed

- Uji unit helper cluster 111/111 lulus (addendum nilai, syarat tagihan butuh BAST disetujui, siklus klaim garansi, finalisasi penilaian, KPI dashboard). Rekap `vendor_score_summary` sudah memfilter `periode_mulai`/`periode_selesai` dan `contract_type`.
- Daftar uji manual saat ada data: (1) setujui addendum — `current_value` naik, `initial_value` tetap, penurunan di bawah yang sudah lunas ditolak; (2) tagihan dengan syarat BAST ditolak sebelum BAST disetujui, lolos setelah disetujui; (3) ajukan klaim garansi — PIC dapat notifikasi, selesaikan klaim, retensi tertahan bila klaim masih terbuka; (4) kunci penilaian — penyedia tidak dinonaktifkan, skor final tampil di dashboard portofolio.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Deep-link dashboard

### Added

- Tab kontrak membuka detail bila payload memuat `contract_id` dan `focus_at` (dari dashboard portofolio).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Tautan evaluasi

### Added

- Tab Evaluasi pada detail kontrak membuka modul `contract-vendor-eval` dengan `contract_id`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Tautan garansi

### Added

- Tab Garansi pada detail kontrak membuka modul `contract-warranty` dengan `contract_id`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Addendum

### Added

- Tabel `contract_amendment` dan action `amendment_list`, `amendment_submit`, `amendment_approve` pada modul `contract`. Skrip `docs/database/script/284_contract_amendment.sql` (belum dieksekusi).
- Tab Addendum: ajukan perubahan nilai dan tanggal selesai; setujui atau tolak. Persetujuan menggeser `current_value` dan jatuh tempo milestone/termin yang disebut. `initial_value` tetap. Riwayat progres, tagihan, pembayaran, BAST, dan `contract_version` tidak dihapus.
- Aturan murni `applyApprovedAmendment`: delta positif menaikkan nilai berjalan dan mengembalikan array histori yang sama.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Verifikasi Fase 1

### Added

- (kosong)

### Changed

- Checklist smoke manual (belum dijalankan di UI: `eproc.contract` masih 0 baris, jadi tidak ada kontrak draf untuk diaktifkan). Tes unit helper lulus; tidak ada perbaikan kode. Laporan: `.superpowers/sdd/task-1.6-report.md`.
- Jalur yang harus dicoba pengguna, berurutan, pada satu kontrak milik penyedia A:
  1. **Aktifkan** — dari modul `kontrak` pastikan ada baris `draft` atau `pending_approval`, lalu di Pelaksanaan Kontrak pilih Proses Lanjutan → Aktifkan kontrak. Status menjadi aktif.
  2. **Milestone** — tab Progres membuka `contract-progress`. Simpan dua milestone aktif (bobot 60 dan 40), lalu Simpan bobot. Jumlah selain 100% ditolak.
  3. **Progres** — sebagai penyedia, Ajukan laporan pada milestone 60%. Sebagai pengawas, Simpan verifikasi dengan keputusan Diterima. Laporan yang sudah diputuskan tidak disunting di tempat; koreksi lewat Ajukan versi baru.
  4. **Serah terima** — tab Pemeriksaan & BAST: Ajukan serah terima bertipe parsial, Jadwalkan → Mulai inspeksi → Catat hasil diterima (tanpa temuan blocker terbuka).
  5. **BAST** — Ajukan BAST dari serah terima yang sudah diterima (lingkup parsial, jenis pelaksanaan), lalu Setujui. Dokumen yang disetujui terkunci. Persetujuan penutupan yang menandai kontrak selesai; persetujuan pelaksanaan tidak.
  6. **Termin** — tab Termin & Pembayaran: Tambah termin yang jumlahnya tidak melebihi nilai berjalan kontrak.
  7. **Tagihan** — Ajukan tagihan pada termin itu, lalu sebagai keuangan Simpan keputusan Setujui. Syarat yang belum terpenuhi (termasuk BAST) hanya menjadi catatan, belum mengunci persetujuan.
  8. **Sinkron bayar** — pada tagihan disetujui, Simpan sinkron sekali dengan ID transaksi eksternal unik dan status lunas. Ulangi ID yang sama pada **tagihan lain** → ditolak (“sudah terhubung ke tagihan lain”). ID yang sama pada **tagihan yang sama** memperbarui baris (bukan ditolak).
  9. **Own-data penyedia** — akun grup `vendor` tanpa grup luas (`developer`, `tim-pengadaan`, `executive`, `keu`) hanya melihat kontrak `vendor_id`-nya. Kontrak penyedia lain tidak muncul di daftar maupun detail. Akun itu tidak bisa mengaktifkan atau mengubah header.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Dokumen, riwayat, dan deep-link hub

### Added

- Action `document_list` dan `document_upsert`: meta dokumen (jenis, nama, tautan http(s), versi, final) pada `contract_document`, dengan jejak audit. Dokumen final tidak dapat diubah.
- Tab Dokumen: daftar plus dialog tambah/ubah. Tab Riwayat: agregat `audit_log` entitas kontrak dan anaknya, dengan filter jenis.
- Skrip `docs/database/script/283_contract_document_actions.sql` (belum dieksekusi).
- Notifikasi tenggat milestone (dekat 7 hari atau terlambat) saat milestone disimpan, bila tanggal jatuh tempo berubah.

### Changed

- Deep-link Progres, Termin & Pembayaran, dan Pemeriksaan & BAST memakai `ready: true` dan payload `contract_id`.
- Mutasi sensitif progres, pembayaran, dan BAST sudah memanggil `writeAudit`; tidak diubah selain notifikasi tenggat.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Deep-link progres

### Changed

- Tab Progres di detail kontrak membuka modul `contract-progress` (`ready: true`).

### Added

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — Hub list dan detail (Task 1.1)

### Added

- Modul `contract`: daftar (filter, tabel lazy, status Indonesia, paginasi) dan detail hub (hero, KPI stub, tab Ringkasan, deep-link progres/pembayaran/BAST, placeholder garansi/evaluasi, dokumen, riwayat).
- `eprocContractService`: `contract_list` + summary, `contract_get`, `contract_activate`, `contract_update_meta`, picklist vendor/unit; own-data vendor dan PIC.
- Aturan murni: whitelist urutan, matriks status, parse meta.
- Registrasi RBAC `docs/database/script/280_insert_contract_module.sql` (belum dieksekusi).

### Changed

- SPEC diselaraskan dengan action dan batas modul yang sudah diimplementasi.

### Fixed

- Deep-link tab Progres dan Termin & Pembayaran: `ready: false` sampai modul sibling ada (review Task 1.1).

### Removed

- (kosong)

## 2026-10-24 — Fase 0 fondasi (Task 0.1)

### Added

- `SPEC.md` — stub hub pelaksanaan Contract Management; batas vs modul `kontrak`; rename tabel planned; inventory referensi kode `kontrak*`; link plan `docs/superpowers/plans/2026-10-23-contract-management.md` dan design doc.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
