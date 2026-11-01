# SPEC: vendor-usulan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Vendor usulan + onboarding (via vendor-approval) |
| Requirement | Tech Spec §6.2; alur usulan unit → onboarding → Manajemen Vendor |

## Tujuan Modul

Daftar dan aksi **usulan penyedia dari unit**. Data ditulis ke tabel `vendor` dengan `vendor_sumber = 'usulan'` dan status awal `onboarding`. Form ringkas di modul `vendor-usulan-edit`. Setelah diajukan (`usulan_submit`) status menjadi `pending` (Proses Verifikasi) dan pindah ke **Onboarding Vendor** (`vendor-approval`). Penyedia yang disetujui (`active`) baru tampil di **Manajemen Vendor**.

## Flow

1. Unit membuka daftar → **Usulkan penyedia** → form `vendor-usulan-edit` (identitas + PIC tanpa akun).
2. Simpan selama `onboarding` (atau pengajuan ditolak/dikembalikan).
3. **Ajukan** → `pending` + pengajuan `diajukan`.
4. Keputusan: setuju → `active` (muncul di manajemen); tolak atau kembalikan tetap `pending` dengan pengajuan `ditolak` / `dikembalikan`.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| `unit-pemohon` | Usulan milik sendiri |
| `tim-pengadaan` / `admin-master-data` | Semua usulan |

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor` | Baris usulan (`vendor_sumber`, PIC teks, status) |
| `vendor_verifikasi` / `vendor_riwayat` | Saat submit |
| `approval_*` | Via `startVendorOnboarding` |

### Dibaca

`fw_users` / `fw_group_has_users` (scope own-data unit).

## Hubungan modul

| Modul | Mekanisme |
|-------|-----------|
| `vendor-usulan-edit` | Form tab; event `fw:vendor-usulan-saved` |
| `vendor-approval` | Antrian onboarding setelah submit |
| `vendor` | Hanya menampilkan status managed (bukan draft/pending) |

## option/action

| action_id | Deskripsi | log |
|-----------|-----------|-----|
| `user_jabatan_list` | Penempatan jabatan aktif (konteks kerja) | 0 |
| `data_list` | Daftar usulan | 0 |
| `data_get` | Detail | 0 |
| `usulan_submit` | Ajukan onboarding | 1 |
| `usulan_delete` | Hapus draft | 1 |

## Konteks kerja actor (2026-10-28)

Modul internal unit: `user_jabatan_id` → `config_tenant_id` dari organisasi/instansi. Bukan `fw_users.meta.tenant_id`.

## Bukan tanggung jawab

Lengkapi dokumen/akun PIC penuh (`vendor-edit` / `penyedia-data`); keputusan approval (`vendor-approval`).
