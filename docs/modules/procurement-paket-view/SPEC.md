# SPEC: procurement-paket-view

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Plan | `docs/requirement/flow-pengadaan.md` (Tahap 3–4) |
| Requirement | FSD detail paket; mockup Detail Paket Pengadaan |

## Tujuan Modul

Profil **baca** paket pengadaan (ProcReq) dalam tab multi-instance (`onmenu=0`). Dibuka dari daftar `procurement-request` atau modul lain lewat `useProcReqView({ proc_req_id })`. Layout: header + KPI + identitas + tab (Item & Konsolidasi PR, **Persetujuan**, Tahapan, **Vendor** + kartu Tim Pengadaan ber-avatar/jabatan, **Repositori**, Riwayat Aktivitas). Tab Persetujuan menampilkan alur stepper; slot form keputusan pejabat (sementara tautan ke `procurement-request-approval`). Tab Riwayat = perjalanan sejak PR. Tab Repositori adalah arsip baca-saja berkas paket: folder Unit kerja dan tiap penyedia, pratinjau berkas di kanan. Tab Tahapan menampilkan hasil tahap (tayang/ditarik, lolos/gugur, kehadiran, ronde, penilaian, sanggah, pemenang, kontrak) dan catatan lewati. Tombol Summary pada tiap baris membuka dialog rincian tahap itu. Tab Vendor menambah nilai evaluasi atau skor kualifikasi plus alasan gugur. Tab Summary muncul juga sebelum paket selesai bila penetapan, kontrak, atau evaluasi sudah ada (`sementara`).

Form ubah di `procurement-request-edit`.

## Flow

1. Daftar / modul lain memanggil `openProcReqView({ proc_req_id, proc_req_judul?, proc_req_nomor? })`.
2. Handler `proc_req_get` memuat bundel ProcReq + `riwayat` (PR sumber + paket) lewat `loadProcReqJourneyAktivitas`. Tab Repositori memanggil `repo_list` saat dibuka (bukan saat seluruh detail dimuat).
3. Tombol Ubah → `useProcReqEdit`; **Proses Pengadaan** (paket diumumkan ke atas, hak `procurement-process`) → `useProcurementProcess` membuka kertas kerja; PR Asal → `useRequestView`.
4. Proses Lanjutan → Ajukan / **Umumkan** (langsung|terjadwal) / Batalkan / Hapus (RBAC + matriks status) → event `fw:proc-req-saved` memuat ulang.

### Status / state

Baca semua status. Edit/ajukan hanya `draft` / `dikembalikan`. Label `pending` = Menunggu Persetujuan. Umumkan dari `disetujui` lewat `proc_req_publish` (sama dengan daftar).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `tim-pengadaan` | Baca + submit / hapus / batal |
| `approver` / `executive` | Baca (`data_list`, `proc_req_get`) |

## Requirement yang Dicakup

- Detail paket pengadaan dapat dibuka lintas modul
- Jejak konsolidasi item ↔ PR asal
- Riwayat aktivitas sejak fase PR

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `proc_req*` / `approval_*` | Hanya saat submit / delete / cancel (service bersama list) |

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `proc_req*` | domain ProcReq | Profil + anak |
| `request*` / audit | domain request | Riwayat perjalanan + PR asal |
| `md_*` / `organisasi` / `vendor` | master | Label |
| `paket_tahap` + jejak tahap (`paket_apply`, `kualifikasi_peserta`, `aanwijzing_presensi`, `bidding_*`, `evaluasi_hasil`, `negosiasi`, `penetapan`, `sanggah`, `contract`, `po_spk`) | domain tahap | Posisi penyedia pada tab Vendor |
| `request_dokumen`, `paket_dokumen`, `aanwijzing_berkas`, `aanwijzing` (notulen), `beauty_contest_berkas`, `paket_apply_dokumen`, URL pakta pada `paket_apply`, `bidding_submission_dokumen`, `kualifikasi_dokumen`, bukti `aanwijzing_presensi`, `sanggah_dokumen` | berkas pengadaan | Pohon tab Repositori |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `procurement-request` | dibuka dari daftar | `useProcReqView` |
| `procurement-request-edit` | tombol Ubah / Buat | `useProcReqEdit` + RBAC edit |
| `request-view` | tautan PR asal | `useRequestView` |
| `request-inbox` | tombol PR Masuk | `openModule('request-inbox')` |

Tidak boleh: impor handler modul lain, `module('procurement-request', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka profil | semua grup di atas | 0 |
| `proc_req_get` | `proc_req` | `get` | Bundel detail + riwayat sejak PR | semua | 0 |
| `proc_req_submit` | `proc_req` | `submit` | Ajukan dari profil | `developer`, `tim-pengadaan` | 1 |
| `proc_req_publish` | `proc_req` | `publish` | Umumkan (langsung / terjadwal) | `developer`, `tim-pengadaan` | 1 |
| `proc_req_delete` | `proc_req` | `delete` | Hapus dari profil | `developer`, `tim-pengadaan` | 1 |
| `proc_req_cancel` | `proc_req` | `cancel` | Batalkan dari profil | `developer`, `tim-pengadaan` | 1 |
| `repo_list` | `repo` | `list` | Pohon berkas repositori (baca) | grup yang boleh `proc_req_get` | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| Simpan form / submit | `fw:proc-req-saved` | Profil memuat ulang |

## Dependensi Helper `_shared`

- `eprocProcReqService.ts` — `dataList`, `procReqGet`, `procReqSubmit`, `procReqDelete`, `procReqCancel`
- `eprocProcReqApproval.ts` — `loadProcReqJourneyAktivitas`
- `eprocPaketRepoService.ts` — `repoList` (pohon repositori, tanpa unggah)

## Bukan Tanggung Jawab Modul Ini

- Daftar paginasi — `procurement-request`
- Wizard form — `procurement-request-edit`
- Keputusan approver — `procurement-request-approval`
- Pembentukan paket lelang (`paket`)
