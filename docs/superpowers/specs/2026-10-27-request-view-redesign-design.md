# Design: request-view — redesign Detail Purchase Request

**Tanggal:** 2026-10-27  
**Modul:** `request-view`  
**Status:** Disetujui untuk implementasi  
**Acuan visual:** mockup Detail Purchase Request (hero, KPI, tabs, sidebar proses)

## Ringkasan keputusan

| Topik | Keputusan |
|-------|-----------|
| Lingkup | Full UI redesign modul `request-view` mengikuti mockup |
| Header aksi | Hybrid: Kembali · Salin nomor · Cetak PR · Ubah · Proses Lanjutan |
| Tabs | SSOT: Ringkasan \| Daftar kebutuhan \| Persetujuan \| Riwayat aktivitas |
| Ringkasan | Info + preferensi + dokumen; **tanpa** tabel kebutuhan penuh; sidebar Status & proses + Aktivitas terbaru |
| Badge kedua | “Proses pengadaan” hanya jika `detail.proc_req.length > 0` |
| Kartu paket | `proc_req[0]`; buka via `useProcReqView('request-view')` |
| Pendekatan | Refactor in-place di orchestrator + CSS |
| API / RBAC | Tidak menambah action; reuse `data_list` + `request_get` |
| Di luar lingkup | Strip header app, form edit, approval decision, SQL baru |

## Arsitektur UI

1. Page head (judul + subtitle + aksi hybrid)
2. Hero (nomor, badge status + badge proses, judul, meta unit/pemohon/tanggal/kategori, kartu paket)
3. Empat KPI (total estimasi, pagu, selisih, tanggal dibutuhkan)
4. Tabs SSOT + footer Buat Procurement Requisition (guard existing)

## Data

- `proc_req`, `approval`, `aktivitas`, `dokumen`, `lingkup` dari `request_get`
- KPI selisih: `pagu - totalEstimasi`; pagu kosong/0 → tampil “—”
- Salin: clipboard + toast; Cetak: `window.print()`

## Guard (tidak berubah)

- Monitoring read-only (`from_module_id = request-monitoring`)
- `showEdit` / `menuItems` / `canBuatProcReq` sama seperti sebelumnya
