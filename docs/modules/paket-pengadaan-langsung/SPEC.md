# SPEC: paket-pengadaan-langsung

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Requirement | Varian daftar paket per metode pengadaan |

## Tujuan Modul

Daftar paket pengadaan yang **dikunci** ke metode **Pengadaan Langsung** (`md_metode.metode_kode = pengadaan-langsung`). UI daftar sama dengan modul `paket` (Semua Pengadaan), tanpa tab metode. Detail, proses tahap, publish/batal/tender ulang dibuka di modul `paket`.

## Flow

1. User membuka menu **Pengadaan Langsung**.
2. Server list memaksa filter `metode_kode=pengadaan-langsung`.
3. Buat/ubah draft → `paket-edit`; detail → view paket; proses tahap → modul `paket` / `procurement-process`.

## Aktor

- `developer`, `tim-pengadaan` — daftar penuh
- `executive`, `pemeriksa-bast` — baca

## Tabel DB

| Operasi | Tabel |
|---------|--------|
| Dibaca | `paket`, `paket_detail`, `md_metode`, `struktur_organisasi` (filter) |
| Ditulis | — (mutasi lewat `paket` / `paket-edit`) |

Master terkait (seed skrip `321`):

- `md_metode` — kode `pengadaan-langsung`
- `md_metode_tahap` — penawaran_harga → klarifikasi_negosiasi → po_spk → kontrak
- `md_dokumen_metode` — contoh persyaratan

## Hubungan modul

- `paket` — detail & stage engine
- `paket-edit` — bentuk/ubah draft
- Master `md_metode` / `md_metode_tahap` — kunci filter + template tahap

## option/action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| data_list | data | list | Buka modul |
| paket_list | paket | list | Daftar (server memaksa metode_kode=pengadaan-langsung) |

## _shared

- `eprocPaketScopedModule`, `eprocPaketScope`, `eprocPaketService.paketListPage`
- UI list: `eproc-paket/EprocPaketListView.vue`

## Bukan tanggung jawab

- Orkestrasi tahap / dokumen paket (milik `paket`)
- CRUD master metode (milik `master-metode`)
