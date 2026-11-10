# Repositori dokumen paket Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambah tab Repositori di `procurement-paket-view` yang menampilkan seluruh berkas pengadaan satu paket sebagai penjelajah folder (Unit kerja dan tiap Vendor), dengan pratinjau berkas di panel kanan.

**Architecture:** Pohon folder tidak disimpan. Service membaca tabel berkas yang sudah ada, menyusun simpul folder/berkas murni, lalu Vue menggambar penjelajah baca-saja. Tab Dokumen yang ada tetap daftar resmi `paket_dokumen`; Repositori adalah arsip lintas tahap.

**Tech Stack:** Vue 3 `<script setup>`, PrimeVue, `AppFilePreview`, Fastify handler `procurement-paket-view.ts`, Knex/PostgreSQL, tes `node:test` lewat `tsx`.

## Global Constraints

- `module_id` Vue hanya `procurement-paket-view`. Jangan `module('modul-lain')`.
- Pratinjau memakai `AppFilePreview` (`viewer-default` lokal). Jangan kirim URL internal ke Microsoft/Google.
- Teks pengguna Bahasa Indonesia, tanpa nama tabel.
- Action baru wajib di `fw_actions` + grant `developer` dan grup yang sudah boleh `proc_req_get` (`tim-pengadaan`, `approver`, `executive`).
- Query pakai `hasTable` / `hasColumn`. Tabel yang belum ada tidak boleh menggagalkan detail.
- Berkas rahasia/HPS tetap tampil di repositori ini (pembaca adalah panitia yang sudah lolos RBAC modul). Jangan menambah endpoint publik.
- Tidak ada unggah, ganti nama, atau hapus dari tab ini.

---

## Analisis — info sejarah yang belum ada

Modul ini dimaksudkan sebagai arsip paket dari dibuat sampai pekerjaan selesai. Yang sudah tampil:

| Tab | Isi sekarang |
|---|---|
| Summary Pengadaan | Hanya bila status `selesai`: pemenang, nilai, kontrak ringkas, peringkat evaluasi |
| Item & Konsolidasi PR | Baris item dan PR sumber |
| Review | Keputusan review paket |
| Tahapan Pengadaan | Gantt jadwal dan status tahap, bukan hasil tahap |
| Vendor | Nama, NPWP, diundang, mendaftar, batang progres tahap |
| Dokumen | Hanya `paket_dokumen` + daftar persyaratan (bukan berkas yang diunggah penyedia) |
| Riwayat Aktivitas | Jejak status sejak PR |

Yang belum terlihat, dan **bukan** bagian rencana ini (supaya repositori tetap satu fitur):

1. Hasil tiap tahap: lulus/gugur kualifikasi, kehadiran aanwijzing, ronde bidding, skor evaluasi, putusan negosiasi, sanggah, penetapan.
2. Catatan tutup, lewati, dan tarik pengumuman.
3. Penetapan dan draf kontrak sebelum paket berstatus `selesai` (summary masih disembunyikan).
4. Nilai dan alasan gugur per penyedia (tab Vendor hanya menunjukkan sampai tahap mana).
5. Versi berkas (kolom versi ada, layar tidak menunjukkannya sebagai riwayat).

Rencana ini hanya menutup celah berkas: semua file pengadaan terkumpul di satu penjelajah.

## Pohon folder

Dua akar. Folder kosong tidak dikirim.

```text
Unit kerja
  Purchase Request / {nomor PR}
  Dokumen paket
  {nama tahap}          hanya tahap yang punya berkas panitia
Vendor
  {nama penyedia}
    Pendaftaran
    Penawaran
    Kualifikasi
    Aanwijzing
    Sanggah
```

Sumber berkas:

| Folder | Tabel | Kunci ke paket |
|---|---|---|
| Purchase Request | `request_dokumen` | `request_id` dari item sumber paket |
| Dokumen paket | `paket_dokumen` | `paket_id` (termasuk lampiran pengumuman) |
| Tahap Aanwijzing | `aanwijzing_berkas` | `aanwijzing` → `paket_tahap.paket_id` |
| Tahap Kualifikasi (panitia) | berkas pada `kualifikasi_dokumen` yang bukan milik satu vendor, bila ada | `kualifikasi` → `paket_tahap` |
| Tahap Beauty Contest | `beauty_contest_berkas` | sesi → `paket_tahap` |
| Vendor / Pendaftaran | `paket_apply_dokumen` + URL pakta pada `paket_apply` | `paket_apply.paket_id` |
| Vendor / Penawaran | `bidding_submission_dokumen` | submission → ronde → `paket_tahap` |
| Vendor / Kualifikasi | `kualifikasi_dokumen` milik peserta vendor | peserta → kualifikasi → tahap |
| Vendor / Aanwijzing | bukti presensi `aanwijzing_presensi_bukti_url` bila terisi | presensi → aanwijzing → tahap |
| Vendor / Sanggah | `sanggah_dokumen` | `sanggah.paket_id` |

Kontrak, PO, dan BAST belum punya tabel berkas sendiri. Jangan membuat folder kosong untuk mereka.

## Bentuk simpul

```ts
type RepoNode = {
  id: string;
  jenis: 'folder' | 'berkas';
  nama: string;
  anak?: RepoNode[];
  url?: string;
  sumber?: string;
  diunggah_pada?: string | null;
};
```

`id` stabil: `folder:{jalur}` atau `berkas:{tabel}:{pk}`.

---

### Task 1: Penyusun pohon murni

**Files:**
- Create: `apps/mod/_shared/eprocPaketRepoTree.ts`
- Test: `apps/mod/_shared/eprocPaketRepoTree.test.ts`

**Interfaces:**
- Consumes: tidak ada
- Produces: `susunRepoTree(masukan: RepoMasukan): RepoNode[]`

```ts
export type RepoBerkas = {
  id: string;
  nama: string;
  url: string;
  sumber: string;
  diunggah_pada?: string | null;
};

export type RepoMasukan = {
  unit: { pr: { nomor: string; berkas: RepoBerkas[] }[]; paket: RepoBerkas[]; tahap: { nama: string; berkas: RepoBerkas[] }[] };
  vendor: { id: string; nama: string; pendaftaran: RepoBerkas[]; penawaran: RepoBerkas[]; kualifikasi: RepoBerkas[]; aanwijzing: RepoBerkas[]; sanggah: RepoBerkas[] }[];
};
```

- [ ] **Step 1: Tulis tes yang gagal**

```ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { susunRepoTree } from './eprocPaketRepoTree.ts';

test('folder kosong tidak muncul dan vendor terurut nama', () => {
  const tree = susunRepoTree({
    unit: {
      pr: [{ nomor: 'PR-2026-0001', berkas: [] }],
      paket: [{ id: 'd1', nama: 'HPS.pdf', url: '/f/hps.pdf', sumber: 'Dokumen paket' }],
      tahap: [{ nama: 'Aanwijzing', berkas: [] }],
    },
    vendor: [
      { id: 'b', nama: 'Beta', pendaftaran: [], penawaran: [], kualifikasi: [], aanwijzing: [], sanggah: [] },
      { id: 'a', nama: 'Alfa', pendaftaran: [{ id: 'a1', nama: 'SIUP.pdf', url: '/f/siup.pdf', sumber: 'Pendaftaran' }], penawaran: [], kualifikasi: [], aanwijzing: [], sanggah: [] },
    ],
  });
  assert.deepEqual(tree.map((n) => n.nama), ['Unit kerja', 'Vendor']);
  const unit = tree[0].anak ?? [];
  assert.deepEqual(unit.map((n) => n.nama), ['Dokumen paket']);
  const vendors = tree[1].anak ?? [];
  assert.deepEqual(vendors.map((n) => n.nama), ['Alfa']);
  assert.equal(vendors[0].anak?.[0].anak?.[0].jenis, 'berkas');
});
```

- [ ] **Step 2: Jalankan tes**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPaketRepoTree.test.ts`

Expected: FAIL, modul tidak ditemukan.

- [ ] **Step 3: Implementasi**

`susunRepoTree` membuat akar hanya bila ada anak. Urutkan vendor dengan `localeCompare(..., 'id')`. Berkas di dalam folder diurutkan nama. `id` folder = `folder:` + jalur (`unit`, `unit/pr/PR-2026-0001`, `vendor/{id}/pendaftaran`).

- [ ] **Step 4: Tes lulus**

Run perintah Step 2. Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocPaketRepoTree.ts apps/mod/_shared/eprocPaketRepoTree.test.ts
git commit -m "feat(procurement-paket-view): susun pohon repositori paket"
```

---

### Task 2: Action RBAC

**Files:**
- Create: `docs/database/script/491_procurement_paket_view_repo_list.sql`

**Interfaces:**
- Produces: `action_id = repo_list` pada modul `procurement-paket-view`

- [ ] **Step 1: Tulis skrip idempoten**

Header menyebut `DB_PG_SCHEMA`. Isi:

```sql
INSERT INTO {schema}.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
VALUES ('procurement-paket-view', 'repo_list', 'repo', 'list', 'Pohon berkas repositori paket', 0, NOW(), NOW())
ON CONFLICT (module_id, action_id) DO NOTHING;
```

Grant `fw_group_has_actions` untuk `developer`, `tim-pengadaan`, `approver`, `executive` dengan `WHERE EXISTS` grup. Jangan eksekusi sampai user mengonfirmasi target.

- [ ] **Step 2: Commit skrip**

```bash
git add docs/database/script/491_procurement_paket_view_repo_list.sql
git commit -m "feat(procurement-paket-view): daftarkan action repositori"
```

---

### Task 3: Pemungut berkas

**Files:**
- Create: `apps/mod/_shared/eprocPaketRepoService.ts`
- Test: `apps/mod/_shared/eprocPaketRepoService.test.ts` hanya untuk pemetaan baris → `RepoMasukan` bila query dipisah; bila loader butuh Knex, uji fungsi murni `barisKeMasukan`.

**Interfaces:**
- Consumes: `susunRepoTree`
- Produces: `repoList(knex, ctx, params) => RepoNode[]`

- [ ] **Step 1: Fungsi murni `barisKeMasukan`**

Terima hasil query yang sudah dinormalisasi `{ kelompok, vendor_id, vendor_nama, nomor_pr, tahap_nama, berkas }[]` dan kembalikan `RepoMasukan`. Tes: dua berkas PR nomor sama masuk satu folder; berkas tanpa url dibuang.

- [ ] **Step 2: `repoList`**

`paket_id` wajib UUID. Setiap sumber di atas dibungkus `hasTable`. Gabungkan ke array normal, panggil `barisKeMasukan`, lalu `susunRepoTree`. Return array simpul (bukan `{ result: ... }`).

URL pakta: dua berkas bila `paket_apply_pakta_draft_url` dan `paket_apply_pakta_url` terisi, nama "Pakta draf" dan "Pakta basah".

- [ ] **Step 3: Handler**

Di `apps/mod/procurement-paket-view/procurement-paket-view.ts` tambah case `repo_list` yang memanggil `repoList`. Authorize sudah terjadi lewat `action_id`.

- [ ] **Step 4: Tes murni lulus**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPaketRepoService.test.ts`

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocPaketRepoService.ts apps/mod/_shared/eprocPaketRepoService.test.ts apps/mod/procurement-paket-view/procurement-paket-view.ts
git commit -m "feat(procurement-paket-view): muat pohon berkas paket"
```

---

### Task 4: Penjelajah di tab

**Files:**
- Create: `apps/mod/procurement-paket-view/components/RepoExplorer.vue`
- Modify: `apps/mod/procurement-paket-view/procurement-paket-view.vue`
- Modify: `apps/mod/procurement-paket-view/procurement-paket-view.css`

**Interfaces:**
- Consumes: `RepoNode[]` dari `module('procurement-paket-view', 'repo', 'list', { proc_req_id })`
- Produces: tab `repositori`

- [ ] **Step 1: Komponen**

Layout `doc-split`: kiri pohon, kanan `AppFilePreview`.

Perilaku:

- Breadcrumb jalur folder (`Unit kerja / Dokumen paket`).
- Klik folder membuka isinya (bukan panel baru).
- Klik berkas memilihnya dan mengisi pratinjau (`url`, `nama`).
- Berkas pertama dalam folder terbuka terpilih saat folder dibuka.
- Kotak cari menyaring nama berkas di folder yang sedang dibuka.
- Kosong: "Belum ada berkas pada paket ini."
- Tinggi induk pratinjau `min-height: 24rem` dan `flex: 1`.

Ikon folder `pi pi-folder`, berkas `pi pi-file`. Jangan salin skrip viewer ke modul.

- [ ] **Step 2: Pasang tab**

Tambah `{ id: 'repositori', label: 'Repositori', icon: 'pi pi-folder-open' }` setelah Dokumen di `BASE_TABS`. Muat pohon saat tab dibuka pertama kali, bukan saat seluruh detail dimuat. Error lewat `Message`, bukan toast ganda.

- [ ] **Step 3: Cek layar**

Buka detail paket yang punya `paket_dokumen` atau berkas pendaftaran. Folder Unit kerja atau Vendor muncul, klik berkas menampilkan pratinjau, folder kosong tidak ada.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/procurement-paket-view/components/RepoExplorer.vue apps/mod/procurement-paket-view/procurement-paket-view.vue apps/mod/procurement-paket-view/procurement-paket-view.css
git commit -m "feat(procurement-paket-view): tab repositori berkas"
```

---

### Task 5: Dokumentasi

**Files:**
- Modify: `docs/modules/procurement-paket-view/SPEC.md`
- Modify: `docs/modules/procurement-paket-view/CHANGELOG.md`

- [ ] **Step 1: SPEC**

Tambah action `repo_list`. Tabel dibaca: daftar sumber di bagian "Sumber berkas". Tulis bahwa tab Dokumen tetap daftar `paket_dokumen`, Repositori adalah arsip folder Unit kerja dan Vendor, baca-saja.

- [ ] **Step 2: CHANGELOG**

Entri Added tanggal hari ini.

- [ ] **Step 3: Commit**

```bash
git add docs/modules/procurement-paket-view/SPEC.md docs/modules/procurement-paket-view/CHANGELOG.md
git commit -m "docs(procurement-paket-view): catat tab repositori"
```

---

## Self-review

- Celah berkas tercakup Task 3–4. Hasil tahap, catatan tutup, dan summary sebelum selesai sengaja di luar rencana.
- Tidak ada unggah. Tidak ada tabel baru selain registrasi action.
- Nama fungsi `susunRepoTree`, `barisKeMasukan`, `repoList` sama di semua task.
