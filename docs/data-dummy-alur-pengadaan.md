# Data dummy alur pengadaan (untuk uji)

Seed berantai RUP → Permintaan (PR) → Procurement Request → Paket → Tahapan → Penyedia. Semua skrip idempoten; berkas memakai tautan contoh `/storage/dummy/*` (tidak ada file fisik).

## Urutan eksekusi (rule 23: konfirmasi dulu)
`120` akun dummy → `123/135/140/142` RUP + permintaan "Dummy PR 1..10" → `145` pemetaan tahap → `146` ProcReq + 2 paket awal → `164–166` skema modul → **`167` penyedia** → **`168` alur pengadaan**

```
./script/run-pg-sql.sh docs/database/script/167_seed_dummy_penyedia.sql
./script/run-pg-sql.sh docs/database/script/168_seed_dummy_alur_pengadaan.sql
```

## Akun login (password = password akun `integra`)
| Akun | Peran | Catatan |
|---|---|---|
| `dummy.vendor-alfa` | Penyedia | KBLI 62011+62021; apply S2–S6; **pemenang S5** |
| `dummy.vendor-beta` | Penyedia | KBLI 62011; diundang pada S3 |
| `dummy.vendor-gamma` | Penyedia | KBLI 62011+47411; apply S2–S6; **pemenang S6**, mengajukan sanggah S5 |
| `dummy.vendor-delta` | Penyedia | KBLI 41011 — sengaja tidak cocok (tidak melihat paket TI) |
| `dummy.vendor-epsilon` | Penyedia | KBLI 62011; apply S3–S6 |
| `dummy.vendor-zeta` | Penyedia | status `pending` (uji approval) |
| `dummy.staf-tdr`, `dummy.pp`, `dummy.kasub-tdr` | Panitia (tim-pengadaan) | mengelola tahap di Paket › Detail Proses |

## Skenario paket (metode Tender terbuka)
| Paket | Posisi | Yang bisa diuji |
|---|---|---|
| S1 Furnitur Ruang Rapat | Pengumuman berjalan (periode aktif) | Apply penyedia (wizard persyaratan + pakta); belum ada yang apply |
| S2 Layanan Kebersihan | Aanwijzing berlangsung | Kehadiran (Alfa menunggu verifikasi, Gamma hadir), forum final, pertanyaan belum dijawab, berkas |
| S3 Lisensi Perangkat Lunak | Pemasukan SPH berjalan | Ronde, penawaran tersegel, Alfa lengkap, Gamma revisi, Epsilon belum mengirim |
| S4 Audit Sistem Informasi | Evaluasi teknis berjalan | Matriks penilaian draf (Epsilon belum dinilai) |
| S5 Pemeliharaan AC | Masa sanggah berjalan | Hasil evaluasi, negosiasi, penetapan (Alfa), sanggah Gamma + dokumen |
| S6 Perangkat Jaringan | PO/SPK berjalan | Kontrak draf + PO/SPK + termin + dokumen SPK (pemenang Gamma) |

Rantai hulu tiap paket: `Paket Uji Sn` ← ProcReq `Dummy ProcReq Sn` ← permintaan `Dummy PR n` ← RUP (plan item). Paket awal dari skrip 146 (draft, published) tetap ada.
