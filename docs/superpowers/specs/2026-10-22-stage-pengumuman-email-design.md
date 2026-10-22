# Design: stage-pengumuman-email

**Status:** Disetujui (chat 2026-10-22)  
**Keputusan:** Modal dari kertas kerja (A); SMTP sungguhan (B); tambah vendor → `paket_vendor` + undangan (B).

## Ringkas

Modul `stage-pengumuman-email` (`onmenu=0`) memisahkan kirim undangan/email dari form ubah pengumuman. Dibuka sebagai modal dari `PengumumanStage`. Penerima otomatis dari `paket_vendor`; PIC dapat menambah vendor (masuk `paket_vendor` + `tender_undangan`). Kirim memakai `sendMail` FW; status email per baris di `tender_undangan`.

## Batas

- Bukan menu daftar Procurement Stage (v1).
- Bukan RSVP lanjutan (v1 cukup status email).
- Bukan antrian retry massal.

## Action

| action_id | Keterangan |
|-----------|------------|
| `data_list` | Pintu RBAC |
| `email_get` | Paket + penerima + flag mail |
| `email_vendor_add` | Tambah ke paket_vendor + undangan |
| `email_kirim` | SMTP ke vendor_ids terpilih |
| `picklist_vendor` | Cari master vendor (bukan yang sudah di paket) |

## SQL

- Kolom status email pada `tender_undangan` (skrip baru).
- Registrasi modul + RBAC `developer` + `tim-pengadaan`.
