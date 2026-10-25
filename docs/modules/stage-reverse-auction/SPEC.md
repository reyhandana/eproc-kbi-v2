# SPEC: stage-reverse-auction

| Field | Nilai |
|-------|-------|
| Status | Implemented (menunggu eksekusi skrip 177) |
| Plan | `docs/plans/20-modul-tahap-terpisah.md` (gelombang C) |
| Requirement | FSD-4.2, FSD-5.7 (Reverse Auction / Lelang) |

## Tujuan Modul
Menu sendiri untuk tahap **Reverse Auction** (`tahap_kode = reverse_auction`): daftar lelang per paket, konfigurasi/buka/tutup lelang, dan leaderboard (nama peserta + waktu bid) yang diperbarui otomatis (polling). **UI modul ini hanya panitia** (`tim-pengadaan` / `developer`); kirim bid penyedia dilakukan lewat modul/kanal penyedia terpisah, bukan layar ini.

## Aktor
| `group_id` | Peran |
|------------|-------|
| `developer`, `tim-pengadaan` | Daftar, detail, konfigurasi (selama terjadwal), buka, tutup — **satu-satunya peran yang memakai UI modul ini** |
| `vendor` | Backend/RBAC `lelang_bid_submit` tetap ada; **tanpa UI bid di modul `stage-reverse-auction`** |
| `executive` | Baca saja: daftar dan detail (bila diberi akses modul) |

## Flow
1. **Daftar** (`lelang_list`): kartu ringkasan, filter tahun + status (belum/terjadwal/berjalan/selesai) + cari, urut server, paginasi, export CSV. Kolom bid menampilkan jumlah penawar/bid dan harga terendah. Aksi cepat selalu **Atur lelang**.
2. **Detail** (`lelang_get`, dipanggil berkala): konfigurasi (termasuk harga reserve), leaderboard dengan **nama vendor** dan kolom **waktu** bid, hitung mundur memakai jam server.
3. **Konfigurasi** (`lelang_konfigurasi`): format, harga pembuka, harga reserve (rahasia dari penyedia di kanal mereka), penurunan minimal (nominal/persen), jadwal, perpanjangan anti-sniping, visibilitas. Hanya saat belum ada atau `scheduled`.
4. **Buka / Tutup** (`lelang_buka`, `lelang_tutup`): terjadwal → berjalan → selesai. Lelang berjalan yang waktunya habis otomatis ditutup saat dibaca atau saat bid.
5. **Bid** (`lelang_bid_submit`, penyedia): tetap di server; UI kirim bid **bukan** di modul ini.

### Aturan server
- RBAC per action; `vendor_id` dari `vendor_user`; penyedia wajib terdaftar pada paket dan lolos evaluasi (bila hasil evaluasi ada).
- Leaderboard menampilkan satu baris per penyedia (bid terendahnya) dengan peringkat berurutan. Batas bid hanya dikirim ke penyedia pada mode `harga_penuh` (selain itu mengungkap harga terendah pesaing); server tetap memvalidasi.
- Penyedia dianggap lolos evaluasi bila ada hasil evaluasi paket dan ia termasuk; bila belum ada hasil evaluasi sama sekali, semua peserta diizinkan (perilaku bawaan `bidding`).
- Validasi penurunan minimal, jendela waktu, dan status hanya di server. Bid yang tiba setelah waktu habis menutup lelang lalu ditolak (penutupan tidak ikut rollback).
- **Buka/tutup tahap tetap di `paket`** (tutup tahap mensyaratkan lelang berstatus selesai).

## Tabel DB
### Ditulis
`lelang`, `lelang_bid`, `audit_log`.
> Dualitas: aksi lelang juga ada di modul `stage-bidding` (tidak diubah) dan tahap di `paket`. Logika modul ini: `_shared/eprocLelangService.ts` + `eprocLelangHelpers.ts` (salinan aturan murni dari `bidding/helpers.ts`, dengan tes).
### Dibaca
`paket`, `paket_tahap`, `md_tahap`, `tender_undangan`, `evaluasi_hasil`, `vendor`, `vendor_user`.

## Daftar option/action
| action_id | Deskripsi | Group |
|---|---|---|
| `data_list`, `lelang_list`, `lelang_get` | Buka / daftar / detail + leaderboard | developer, tim-pengadaan, vendor, executive |
| `lelang_konfigurasi` (log) | Konfigurasi | developer, tim-pengadaan |
| `lelang_buka` / `lelang_tutup` (log) | Buka / tutup | developer, tim-pengadaan |
| `lelang_bid_submit` (log) | Kirim bid | vendor |

Registrasi: `docs/database/script/177_register_reverse_auction_module.sql`.

## Dependensi Helper `_shared`
`eprocLelangService`, `eprocLelangHelpers` (+tes), `eprocTahapContext`, `fwModuleHelpers`, `eprocMdHelpers`.

## Bukan Tanggung Jawab Modul Ini
Buka/tutup tahap (`paket`), pembuatan ronde e-Bidding (`bidding`), penetapan pemenang (`penetapan`). Kanal realtime push belum ada (polling 4 detik).
