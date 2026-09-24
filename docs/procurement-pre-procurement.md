# E-Procurement — Pra Procurement (SSOT)

Dokumen ini selaras implementasi domain: **`plan`** (RUP/RKAT/RKAP), **`request`** (Purchase Request), **`paket`** (Procurement Request / paket pengadaan) + junction **`paket_request`**.

## Aturan bisnis

1. Tim Pengadaan boleh membentuk **paket dari `plan_item` saja** (tanpa Purchase Request).
2. **`request` boleh tanpa `plan_item_id`** (ikatan pagu mengikuti `plan_type` / `plan_binding`: `none` | `loose` | `strict` | `multiple`).
3. Satu **paket** boleh menggabungkan **banyak `request`** (`paket_request` N:M).
4. Satu **`request` boleh dipecah** ke **banyak paket** (tanpa unik 1:1).

Paket wajib punya sumber: `plan_item_id IS NOT NULL` **atau** ≥1 baris `paket_request`.

---

## 1. Plan (Procurement Planning / RUP)

**Modul:** `plan` · **Tabel:** `plan`, `plan_item`

Header `plan` = per tenant + tahun + tipe. Satu baris UI = satu **`plan_item`** (paket rencana: nama, pagu/saldo, jenis, metode, jadwal, PIC).

Status item: `draft` → `dikirim` → `final`.

---

## 2. Request (Purchase Request)

**Modul:** `request` (+ `request-edit`, `request-view`)  
**Tabel:** `request`, `request_detail`, `request_lingkup`, `request_lingkup_item`, `request_dokumen`, `request_tim`, `request_vendor`

Menjawab: *barang/jasa apa yang dibutuhkan?*  
FK opsional: `plan_item_id`, `prinsip_id`, `anggaran_id`.  
Setelah approval (`disetujui`) menjadi sumber (satu atau sebagian) pembentukan paket.

---

## 3. Paket (Procurement Request)

**Modul:** `paket` · **Tabel:** `paket`, `paket_detail`, `paket_tahap`, `paket_dokumen`, **`paket_request`**

Menjawab: *bagaimana kebutuhan diproses?* (metode, evaluasi, tahap).

Pembentukan (`paket_insert`):

- `request_ids[]` (0..N) dan/atau `plan_item_id`
- Materialisasi `paket_tahap` dari metode tetap seperti sebelumnya

---

## 4. Relationship

```
plan / plan_item
        |--(opsional)--> request --(N:M via paket_request)--\
        |                                                    --> paket --> tender/bidding/evaluasi --> penetapan --> kontrak --> PO
        \----------------(plan-only)------------------------/
```

---

## 5. Database (ringkas)

### plan / plan_item

Sesuai Tech Spec §6 — ex-`rencana` / `rencana_item` (prefiks kolom `plan_` / `plan_item_`).

### request*

Sesuai Tech Spec §6 — ex-`usulan*` (prefiks kolom `request_`).

### paket_request

```
paket_request_id
tenant_id
paket_id
request_id
paket_request_qty      -- opsional alokasi pecah
paket_request_nilai    -- opsional
created_by / created_at
UNIQUE (paket_id, request_id)
```

### paket

- `plan_item_id` nullable (jalur plan-only / referensi rencana)
- **Tidak** ada `usulan_id` / unik 1:1 ke request
- Sumber diikat lewat `paket_request` dan/atau `plan_item_id`

Migrasi live: `docs/database/script/114_*.sql` … `116_*.sql`.
