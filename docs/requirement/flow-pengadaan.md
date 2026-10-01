# Spesifikasi Implementasi: Flow Pengadaan

> **Instruksi untuk Claude Code**
> Dokumen ini adalah spesifikasi fitur alur pengadaan, dari RUP/Purchase Request sampai Pengadaan Selesai.
> Sebelum menulis kode:
> 1. Baca struktur codebase yang ada (framework, pola folder, konvensi penamaan, migration, auth/role, modul approval yang sudah ada).
> 2. Sesuaikan nama tabel, kolom, route, dan komponen dengan konvensi project. Nama di dokumen ini adalah **acuan**, bukan harga mati.
> 3. Jika sudah ada tabel/modul yang setara (misal `rup`, `purchase_request`, `approval`), **extend**, jangan duplikasi.
> 4. Kerjakan bertahap sesuai bagian **Rencana Implementasi** di bawah, dan jalankan test/cek di tiap tahap.
> 5. Jika ada keputusan yang ambigu dan berdampak besar (misal perubahan skema tabel existing), tanyakan dulu sebelum eksekusi.

---

## 1. Ringkasan Alur

```mermaid
flowchart TD
    RUP[RUP - Rencana Umum Pengadaan]
    PR[Purchase Request per Unit]
    APR[Approval PR berjenjang<br/>Unit → Atasan → Manajer → Direktorat]
    PROC[Procurement Request<br/>dibentuk Bagian Pengadaan]
    APROC[Approval Procurement Request<br/>Bagian Pengadaan]
    PKT[Paket Pengadaan]
    PROSES[Proses Pengadaan]
    KONTRAK[Kontrak]
    PELAKSANAAN[Pemenuhan / Pelaksanaan]
    TERIMA[Penerimaan]
    BAYAR[Pembayaran]
    DONE([Pengadaan Selesai])

    RUP -- menjadi PR --> PR
    RUP -- langsung --> PROC
    PR --> APR
    APR -- disetujui --> PROC
    PROC --> APROC
    APROC -- disetujui --> PKT
    PKT --> PROSES --> KONTRAK --> PELAKSANAAN --> TERIMA --> BAYAR --> DONE
```

| No | Tahap | Aktor | Output |
|----|-------|-------|--------|
| 1 | Sumber Kebutuhan | Perencana / Unit | RUP dan/atau Purchase Request (PR) |
| 2 | Approval PR (Unit s.d. Direktorat) | Atasan, Manajer, Direktur | PR berstatus *Disetujui* |
| 3 | Pembentukan Procurement Request | Bagian Pengadaan | Procurement Request (ProcReq) |
| 4 | Approval Procurement Request | Bagian Pengadaan | ProcReq berstatus *Disetujui* |
| 5 | Paket Pengadaan | Bagian Pengadaan | Paket (rincian, spesifikasi, nilai, metode, jadwal) |
| 6 | Proses Pengadaan | Bagian Pengadaan / Panitia | Pemenang / penyedia terpilih |
| 7 | Kontrak | Bagian Pengadaan, Penyedia | Kontrak ditandatangani |
| 8 | Pemenuhan / Pelaksanaan | Penyedia | Barang dikirim / pekerjaan dilaksanakan |
| 9 | Penerimaan | Unit / Tim Penerima | Berita acara penerimaan |
| 10 | Pembayaran | Keuangan | Pembayaran ke penyedia |
| — | Pengadaan Selesai | Sistem | Status akhir *Selesai* |

---

## 2. Detail Tiap Tahap

### Tahap 1 — Sumber Kebutuhan

**RUP (Rencana Umum Pengadaan)**
- Disusun sesuai rencana (tahunan/periode anggaran).
- Satu item RUP dapat:
  - **diteruskan menjadi Purchase Request**, atau
  - **langsung menjadi Procurement Request** (lewati tahap PR & approval PR).

**Purchase Request (PR) dari Unit**
- Diajukan oleh masing-masing unit (Unit A, B, C, …).
- PR boleh berasal dari RUP (`rup_id` terisi) atau non-RUP (`rup_id` null) — tandai jenisnya.

### Tahap 2 — Approval Purchase Request (berjenjang)

Urutan level approval:

1. **Pengajuan PR oleh Unit** — unit mengajukan sesuai kebutuhan.
2. **Approval atasan/unit** — atasan langsung atau kepala unit.
3. **Approval manajerial** — manajer sesuai kewenangan.
4. **Approval direktorat** — direktorat sesuai kewenangan.
5. **PR Disetujui** — dapat diproses lebih lanjut ke Tahap 3.

Aturan:
- Level approval **dikonfigurasi** (tabel master), bukan hardcode. Jumlah level bisa bergantung pada nilai PR / kewenangan (matriks otorisasi).
- Setiap level bisa: **Setujui**, **Tolak**, atau **Kembalikan untuk revisi** (wajib catatan untuk tolak/revisi).
- Revisi mengembalikan PR ke pengaju; setelah diajukan ulang, approval dimulai lagi dari level 1 (atau sesuai konvensi project yang sudah ada).
- Semua aksi tercatat di log approval (siapa, kapan, level, aksi, catatan).

### Tahap 3 — Pembentukan Procurement Request (Bagian Pengadaan)

Bagian pengadaan membentuk ProcReq dari RUP dan/atau PR yang sudah disetujui. Tiga pola:

| Pola | Keterangan |
|------|------------|
| **A. RUP langsung** | 1 RUP → langsung dibuat Procurement Request. |
| **B. Konsolidasi** | Banyak PR yang disetujui (Unit A, B, C) → digabung menjadi **1** ProcReq. |
| **C. Pemecahan** | 1 PR yang disetujui (Unit X) → dipecah menjadi **beberapa** ProcReq. |

**Relasi PR ↔ ProcReq bersifat many-to-many.**
- Satu ProcReq bisa berasal dari satu atau beberapa PR.
- Satu PR bisa menghasilkan satu atau beberapa ProcReq.

Aturan konsolidasi/pemecahan:
- Hanya PR berstatus *Disetujui* yang bisa dipilih.
- Relasi dilakukan **di level item** (baris barang/jasa), menyimpan qty & nilai yang dialokasikan, agar pemecahan tepat.
- Validasi: total qty yang dialokasikan dari sebuah item PR **tidak boleh melebihi** qty item PR tersebut.
- Status PR: `Disetujui` → `Diproses Sebagian` (sebagian qty sudah dialokasikan) → `Diproses Penuh`.

### Tahap 4 — Approval Procurement Request (Bagian Pengadaan)

1. **Pengajuan ProcReq** — diajukan oleh staf bagian pengadaan.
2. **Review Bagian Pengadaan** — pemeriksaan kelengkapan dan kesesuaian.
3. **Persetujuan ProcReq** — disetujui oleh pejabat bagian pengadaan.
4. **ProcReq Disetujui** — diproses menjadi Paket Pengadaan.

Aksi dan logging sama dengan Tahap 2 (setujui / tolak / kembalikan + catatan).

### Tahap 5 — Paket Pengadaan

- Dibuat dari ProcReq yang telah disetujui.
- Berisi: rincian pengadaan, spesifikasi, nilai (HPS/pagu), metode pengadaan, jadwal.
- **Satu paket dapat berasal dari satu atau beberapa ProcReq** (relasi paket ↔ ProcReq many-to-many; bila project hanya butuh 1 paket per ProcReq, cukup one-to-many — konfirmasi dulu).

### Tahap 6–10 — Eksekusi Paket

| Tahap | Isi | Data minimum |
|-------|-----|--------------|
| 6. Proses Pengadaan | Pelaksanaan sesuai metode (e-purchasing, tender, penunjukan langsung, dll.) | metode, tanggal mulai/selesai, penyedia terpilih, dokumen |
| 7. Kontrak | Penyusunan & penandatanganan kontrak dengan penyedia | no. kontrak, tanggal, nilai, jangka waktu, file |
| 8. Pemenuhan / Pelaksanaan | Pengiriman barang / pelaksanaan pekerjaan | progres, tanggal kirim/pelaksanaan, dokumen pendukung |
| 9. Penerimaan | Pemeriksaan & penerimaan hasil | no. BA penerimaan, tanggal, qty diterima, hasil pemeriksaan |
| 10. Pembayaran | Pembayaran ke penyedia sesuai kontrak | no. dokumen bayar, tanggal, nilai, termin (bila ada) |

Setelah pembayaran lunas (seluruh termin) → status paket **Selesai** (barang/jasa diterima dan dibayar).

---

## 3. Status (State Machine)

### Purchase Request
```
DRAFT → DIAJUKAN → MENUNGGU_APPROVAL_L{n} → DISETUJUI → DIPROSES_SEBAGIAN → DIPROSES_PENUH
                 ↘ DIKEMBALIKAN (revisi) → DIAJUKAN
                 ↘ DITOLAK (final)
```

### Procurement Request
```
DRAFT → DIAJUKAN → DIREVIEW → DISETUJUI → MENJADI_PAKET
                 ↘ DIKEMBALIKAN → DIAJUKAN
                 ↘ DITOLAK
```

### Paket Pengadaan
```
DIBUAT → PROSES_PENGADAAN → KONTRAK → PELAKSANAAN → PENERIMAAN → PEMBAYARAN → SELESAI
                                                                ↘ BATAL (dengan alasan, di tahap mana pun sebelum KONTRAK)
```

Aturan umum:
- Transisi status hanya lewat service/fungsi terpusat yang memvalidasi status asal → tujuan.
- Setiap transisi dicatat di tabel histori status.

---

## 4. Rancangan Data (acuan — sesuaikan dengan skema existing)

```text
rup                    (id, kode, tahun, nama_kegiatan, pagu, unit_id, status, ...)
rup_item               (id, rup_id, uraian, qty, satuan, harga_satuan, ...)

purchase_request       (id, no_pr, unit_id, rup_id NULL, jenis[RUP|NON_RUP], tanggal,
                        total_nilai, status, created_by, ...)
purchase_request_item  (id, pr_id, rup_item_id NULL, uraian, spesifikasi, qty, satuan,
                        harga_satuan, qty_teralokasi, ...)

procurement_request    (id, no_proc_req, sumber[RUP|PR], pola[LANGSUNG|KONSOLIDASI|PEMECAHAN],
                        total_nilai, status, created_by, ...)
procurement_request_item (id, proc_req_id, uraian, spesifikasi, qty, satuan, harga_satuan, ...)

-- relasi many-to-many level item
proc_req_item_source   (id, proc_req_item_id, pr_item_id NULL, rup_item_id NULL,
                        qty_alokasi, nilai_alokasi)

paket_pengadaan        (id, kode_paket, nama, metode, nilai_hps, jadwal_mulai, jadwal_selesai,
                        status, ...)
paket_proc_req         (paket_id, proc_req_id)

proses_pengadaan       (id, paket_id, metode, tgl_mulai, tgl_selesai, penyedia_id, ...)
kontrak                (id, paket_id, no_kontrak, tgl_kontrak, nilai, jangka_waktu, file, ...)
pelaksanaan            (id, kontrak_id, tanggal, progres_persen, keterangan, file, ...)
penerimaan             (id, kontrak_id, no_ba, tanggal, hasil, file, ...)
pembayaran             (id, kontrak_id, termin_ke, no_dokumen, tanggal, nilai, status, ...)

-- approval generik (dipakai PR & ProcReq)
approval_flow          (id, dokumen_tipe[PR|PROC_REQ], nama, aktif)
approval_flow_level    (id, flow_id, urutan, nama_level, role_id / jabatan_id,
                        nilai_min NULL, nilai_max NULL)
approval_log           (id, dokumen_tipe, dokumen_id, level_urutan, user_id, aksi
                        [SETUJU|TOLAK|KEMBALIKAN|AJUKAN], catatan, created_at)
status_history         (id, dokumen_tipe, dokumen_id, status_dari, status_ke, user_id, created_at)
```

Catatan:
- Gunakan soft delete dan kolom audit (`created_by`, `updated_by`, timestamps) sesuai konvensi project.
- Penomoran dokumen (`no_pr`, `no_proc_req`, `kode_paket`) memakai generator nomor yang sudah ada di project bila tersedia.

---

## 5. Hak Akses (Role)

| Role | Hak |
|------|-----|
| Perencana | CRUD RUP |
| Staf Unit | Buat & ajukan PR unitnya, lihat status |
| Atasan / Kepala Unit | Approval PR level unit |
| Manajer | Approval PR level manajerial |
| Direktur | Approval PR level direktorat |
| Staf Pengadaan | Buat ProcReq (langsung/konsolidasi/pemecahan), ajukan, buat paket, input proses s.d. kontrak |
| Pejabat Pengadaan | Review & approve ProcReq |
| Tim Penerima | Input penerimaan |
| Keuangan | Input pembayaran |
| Admin | Konfigurasi approval flow & master data |

Map ke sistem role/permission yang sudah ada di project.

---

## 6. Kebutuhan UI

1. **RUP** — list, form, tombol *Teruskan ke PR* dan *Langsung jadi Procurement Request*.
2. **Purchase Request** — list per unit (filter status), form dengan item, tombol *Ajukan*; halaman detail menampilkan timeline approval.
3. **Inbox Approval** — daftar dokumen yang menunggu aksi user sesuai levelnya; aksi Setujui / Tolak / Kembalikan dengan modal catatan.
4. **Pembentukan Procurement Request** — wizard 3 pola:
   - A: pilih RUP → generate ProcReq.
   - B: pilih beberapa PR disetujui → pilih item → gabung.
   - C: pilih 1 PR → bagi item/qty ke beberapa ProcReq (tampilkan sisa qty real-time).
5. **Paket Pengadaan** — pilih ProcReq disetujui, isi rincian/spek/nilai/metode/jadwal.
6. **Detail Paket** — stepper tahap 6–10 dengan form per tahap dan upload dokumen.
7. **Tracking/Traceability** — dari satu PR bisa ditelusuri ke ProcReq, paket, kontrak, sampai pembayaran (dan sebaliknya).
8. **Dashboard ringkas** — jumlah dokumen per status per tahap.

---

## 7. Aturan Bisnis & Validasi (checklist)

- [ ] PR hanya bisa diedit saat `DRAFT` atau `DIKEMBALIKAN`.
- [ ] User hanya bisa approve pada level yang menjadi kewenangannya dan hanya saat dokumen berada di level itu.
- [ ] Penolakan & pengembalian wajib catatan.
- [ ] Hanya PR `DISETUJUI` / `DIPROSES_SEBAGIAN` yang bisa dipakai membentuk ProcReq.
- [ ] Qty alokasi per item PR ≤ sisa qty item tersebut (dicek di backend, dalam transaksi DB dengan lock baris).
- [ ] Status PR otomatis berubah menjadi `DIPROSES_SEBAGIAN` / `DIPROSES_PENUH` berdasarkan qty teralokasi.
- [ ] Jika ProcReq ditolak/dibatalkan, qty alokasi dikembalikan ke PR sumber.
- [ ] Hanya ProcReq `DISETUJUI` yang bisa masuk paket; satu ProcReq tidak boleh masuk dua paket aktif.
- [ ] Tahap 6–10 berurutan; tahap berikutnya tidak bisa diisi sebelum tahap sebelumnya selesai.
- [ ] Total pembayaran tidak boleh melebihi nilai kontrak.
- [ ] Setiap perubahan status tercatat di `status_history`.

---

## 8. Rencana Implementasi (kerjakan berurutan)

1. **Eksplorasi codebase** — identifikasi framework, modul terkait, sistem role, pola migration, dan modul approval existing. Laporkan temuan singkat sebelum lanjut.
2. **Skema database** — migration untuk tabel yang belum ada; seeder untuk master approval flow & level contoh.
3. **Engine approval generik** — service untuk ajukan/setujui/tolak/kembalikan + log, dipakai PR & ProcReq.
4. **Modul RUP & PR** — CRUD, pengajuan, integrasi approval berjenjang.
5. **Modul Procurement Request** — 3 pola pembentukan, validasi alokasi qty, approval bagian pengadaan.
6. **Modul Paket Pengadaan** — pembuatan dari ProcReq, lalu tahap 6–10 dengan state machine.
7. **Traceability & dashboard.**
8. **Test** — unit test untuk state machine & validasi alokasi qty; feature test alur end-to-end:
   - RUP → ProcReq langsung → Paket → Selesai.
   - 3 PR → konsolidasi → 1 ProcReq → Paket.
   - 1 PR → pemecahan → 3 ProcReq (sisa qty benar).
   - PR ditolak di level manajer; PR dikembalikan lalu diajukan ulang.
9. **Ringkasan akhir** — daftar file yang dibuat/diubah, migration yang perlu dijalankan, dan hal yang perlu dikonfirmasi.

---

## 9. Pertanyaan Terbuka (konfirmasi ke user bila tidak bisa disimpulkan dari codebase)

- Apakah jumlah level approval PR bergantung pada nilai PR (matriks otorisasi)? Berapa batas nilainya?
- Apakah 1 Paket boleh berisi beberapa ProcReq, atau cukup 1 ProcReq = 1 Paket?
- Metode pengadaan apa saja yang dipakai (e-purchasing, tender, penunjukan langsung, pengadaan langsung, dll.)?
- Apakah pembayaran mendukung termin?
- Apakah perlu notifikasi (email/in-app) saat dokumen masuk ke inbox approval?
