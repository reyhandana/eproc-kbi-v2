# SPEC: paket-penunjukan

| Field | Nilai |
|-------|-------|
| Status | Implemented |
| Requirement | Varian daftar paket per metode pengadaan |

## Tujuan Modul

Daftar paket pengadaan yang **dikunci** ke metode **Penunjukan Langsung** (`md_metode.metode_kode = penunjukan-langsung`). UI daftar sama dengan modul `paket` (Semua Pengadaan), tanpa tab metode. Detail, proses tahap, publish/batal/tender ulang dibuka di modul `paket`.

## Aktor

- `developer`, `tim-pengadaan` — daftar penuh
- `executive`, `pemeriksa-bast` — baca

## Tabel DB

| Operasi | Tabel |
|---------|--------|
| Dibaca | `paket`, `paket_detail`, `md_metode`, `struktur_organisasi` (filter) |
| Ditulis | — (mutasi lewat `paket` / `paket-edit`) |

## Hubungan modul

- `paket` — detail & stage engine
- `paket-edit` — bentuk/ubah draft
- Master `md_metode` — kunci filter

## option/action

| action_id | option | action | Keterangan |
|-----------|--------|--------|------------|
| data_list | data | list | Buka modul |
| paket_list | paket | list | Daftar (server memaksa metode_kode=penunjukan-langsung) |

## _shared

- `eprocPaketScopedModule`, `eprocPaketScope`, `eprocPaketService.paketListPage`
- UI list: `eproc-paket/EprocPaketListView.vue`

## Bukan tanggung jawab

- Orkestrasi tahap / dokumen paket (milik `paket`)
