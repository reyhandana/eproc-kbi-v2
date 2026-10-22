# SPEC: stage-pengumuman-email

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Design | `docs/superpowers/specs/2026-10-22-stage-pengumuman-email-design.md` |

## Tujuan Modul

Kirim **undangan/email** tahap Pengumuman ke penyedia paket. Dibuka sebagai **modal** dari `procurement-process` (tombol **Kirim Undangan**). Penerima otomatis dari `paket_vendor`; PIC dapat menambah vendor (ikut masuk `paket_vendor` + `tender_undangan`). Pengiriman memakai SMTP FW (`sendMail`).

## Flow

1. PIC di tahap Pengumuman (metode terbatas/penunjukan) → **Kirim Undangan**.
2. Modal memuat daftar penerima + draft subjek/isi.
3. Opsional: cari & tambah vendor master → `email_vendor_add`.
4. Pilih penerima → **Kirim ke terpilih** → `email_kirim` (SMTP per alamat).
5. Status per baris: `belum` / `terkirim` / `gagal`.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Penuh |
| `tim-pengadaan` | Penuh |

## Tabel DB

| Peran | Tabel |
|-------|--------|
| Baca | `paket`, `md_metode`, `paket_vendor`, `vendor`, `tender_undangan` |
| Tulis | `paket_vendor`, `tender_undangan` (status email) |

## Option / Action

| action_id | Keterangan |
|-----------|------------|
| `data_list` | Pintu RBAC |
| `email_get` | Konteks + penerima |
| `email_vendor_add` | Tambah vendor paket |
| `email_kirim` | SMTP ke terpilih |
| `picklist_vendor` | Cari master vendor |

## SQL

- `242_tender_undangan_email_status.sql`
- `243_insert_stage-pengumuman-email_module.sql`

## Batas

- Bukan form isi pengumuman (`stage-pengumuman-edit`).
- Bukan menu daftar Procurement Stage (v1).
- Memerlukan `FW_MAIL_ENABLED` + SMTP di `apps/api/.env`.
