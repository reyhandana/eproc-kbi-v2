# SPEC: helpdesk-vendor

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — |
| Requirement | FSD-9.5 |

## Tujuan Modul

Daftar tiket milik penyedia yang sedang login, di section menu **Komunikasi** (di bawah Portal Vendor). Dari sini penyedia mengajukan tiket baru dan membuka tiket yang masih boleh diubah.

## Flow

1. Penyedia melihat tiketnya sendiri, termasuk draf.
2. Ajukan tiket membuka `helpdesk-edit`.
3. Ikon mata membuka `helpdesk-view`. Pensil hanya muncul bila isi tiket masih boleh diubah.
4. Akun yang belum tertaut ke penyedia melihat daftar kosong dan penjelasan, tanpa tombol ajukan.

### Status / state

Sama dengan `helpdesk`. Draf hanya terlihat di modul ini.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh bila akun tertaut ke penyedia |
| `vendor` | Daftar tiket sendiri |

## Requirement yang Dicakup

- FSD-9.5 — penyedia mengajukan tiket menurut kategori dan urgensi.

## Tabel DB

### Ditulis

Tidak ada. Simpan tiket ada di `helpdesk-edit`.

### Dibaca

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `helpdesk_tiket`, `helpdesk_kategori`, `helpdesk_balasan` | helpdesk | Daftar milik penyedia |
| `vendor`, `vendor_user` | vendor | Batasi ke penyedia login |
| `paket` | paket | Label tautan pengadaan |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `helpdesk-edit` | buka tab | `useHelpdeskEdit` |
| `helpdesk-view` | buka tab | `useHelpdeskView` |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar tiket sendiri | `developer`, `vendor` | 0 |
| `tiket_export` | `tiket` | `export` | Ekspor tiket sendiri | sama | 0 |

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| `fw:helpdesk-saved` | window | Muat ulang daftar |

## Dependensi Helper `_shared`

- `eprocHelpdeskService`, `eprocHelpdeskHelpers`, `eprocVendorHelpers`

## Bukan Tanggung Jawab Modul Ini

- Tindak lanjut tim pengadaan (`helpdesk`).
- Isi form dan unggah berkas (`helpdesk-edit`).
