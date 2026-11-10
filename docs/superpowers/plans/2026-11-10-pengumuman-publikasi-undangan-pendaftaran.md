# Pengumuman — publikasi, undangan, pendaftaran Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tahap Pengumuman menampilkan publikasi (wajib di tender, saklar di metode lain), undangan otomatis bila bukan tender, dan pendaftaran berperiode sendiri beserta tabel pendaftar yang hanya bisa dilihat.

**Architecture:** Aturan murni ada di `apps/mod/_shared/eprocPengumumanGate.ts`. Form paket menyimpan `paket.pakai_publikasi`. Form `stage-pengumuman-edit` menyimpan periode pendaftaran. Portal apply dan tutup tahap memanggil helper yang sama. Tab `procurement-process` hanya merangkum dan membuka profil serta pratinjau dokumen.

**Tech Stack:** TypeScript, node:test + tsx, Knex, PostgreSQL, Vue 3 `<script setup>`, PrimeVue.

## Global Constraints

- `metode_kode === 'tender'` selalu `pakai_publikasi = true`. Tidak ada saklar di form.
- Metode lain default `false`. Saklar hanya di `procurement-paket-edit`.
- Undangan tidak punya saklar. Tampil dan wajib bila `metode_kode !== 'tender'`, termasuk `pengadaan-langsung`.
- Pendaftaran selalu tampil. Kolom `pendaftaran_mulai` dan `pendaftaran_batas_akhir` pada `paket_pengumuman`.
- Kedua tanggal kosong boleh disimpan. Salah satu saja ditolak. Batas akhir harus setelah mulai.
- Vendor boleh mendaftar bila tahap Pengumuman `ongoing`, sekarang di dalam periode (batas inklusif), publikasi yang dipakai sudah `diterbitkan`, dan bila bukan tender vendor itu punya undangan email `terkirim`.
- Tutup tahap ditolak bila periode belum lengkap, publikasi yang dipakai belum `diterbitkan`, atau bukan tender tanpa satu pun undangan `terkirim`. Tahap boleh ditutup saat periode masih berjalan dan belum ada pendaftar.
- Saklar tidak bisa dimatikan bila pengumuman pernah diterbitkan (`diterbitkan`, `ditarik`, atau `pengumuman_diterbitkan_pada` terisi). Menyalakan dari mati boleh selama tahap belum `closed` atau `skipped`.
- Tender tetap memakai saringan KBLI yang sudah ada. Bukan tender tidak ditolak dengan "hanya tender terbuka".
- Pesan untuk pengguna tanpa nama tabel. Tahap Kualifikasi tidak diubah.
- Skrip SQL tidak dijalankan sebelum user mengonfirmasi target dan nama skrip.
- Komentar satu baris di atas setiap fungsi bernama yang ditambah.

---

### Task 1: Helper gerbang

**Files:**
- Create: `apps/mod/_shared/eprocPengumumanGate.ts`
- Test: `apps/mod/_shared/eprocPengumumanGate.test.ts`

**Interfaces:**
- Consumes: tidak ada
- Produces:
  - `GATE_MSG` — pesan di bawah
  - `pakaiPublikasiEfektif(metodeKode: string, nilaiKlien: boolean): boolean`
  - `blokTampil(metodeKode: string, pakaiPublikasi: boolean): { publikasi: boolean; undangan: boolean; pendaftaran: boolean }`
  - `evaluasiPeriode(mulai: Date | null, batas: Date | null): { ok: boolean; alasan: string | null }`
  - `pernahDiterbitkan(status: string | null, diterbitkanPada: unknown): boolean`
  - `alasanUbahSaklar(input: UbahSaklarInput): string | null`
  - `alasanDaftar(input: DaftarInput): string | null`
  - `closeBlockers(input: TutupInput): string[]`

```ts
export const GATE_MSG = {
  PERIODE_SETENGAH: 'Isi tanggal mulai dan batas akhir pendaftaran.',
  PERIODE_URUT: 'Batas akhir pendaftaran harus setelah tanggal mulai.',
  PERIODE_KOSONG: 'Periode pendaftaran belum diisi.',
  PERIODE_BELUM: 'Periode pendaftaran belum dimulai.',
  PERIODE_LEWAT: 'Periode pendaftaran sudah berakhir.',
  PENGUMUMAN_BELUM: 'Pengumuman belum diterbitkan.',
  UNDANGAN_BELUM: 'Undangan belum terkirim.',
  TAHAP_BELUM: 'Tahap pengumuman belum berjalan.',
  TAHAP_SELESAI: 'Publikasi tidak dapat diubah karena tahap pengumuman sudah selesai.',
  SAKLAR_TERKUNCI: 'Publikasi tidak dapat dimatikan karena pengumuman sudah pernah diterbitkan.',
  TERBIT_DITOLAK: 'Pengumuman tidak diterbitkan untuk paket ini.',
} as const;

export type UbahSaklarInput = {
  metodeKode: string;
  nilaiLama: boolean;
  nilaiBaru: boolean;
  tahapStatus: string | null;
  pengumumanStatus: string | null;
  diterbitkanPada: unknown;
};

export type DaftarInput = {
  metodeKode: string;
  pakaiPublikasi: boolean;
  pengumumanStatus: string | null;
  pendaftaranMulai: Date | null;
  pendaftaranBatas: Date | null;
  undanganTerkirim: boolean;
  tahapStatus: string;
  now: Date;
};

export type TutupInput = {
  metodeKode: string;
  pakaiPublikasi: boolean;
  pengumumanStatus: string | null;
  pendaftaranMulai: Date | null;
  pendaftaranBatas: Date | null;
  adaUndanganTerkirim: boolean;
};
```

- [ ] **Step 1: Tulis tes yang gagal**

Isi `apps/mod/_shared/eprocPengumumanGate.test.ts`:

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GATE_MSG,
  alasanDaftar,
  alasanUbahSaklar,
  blokTampil,
  closeBlockers,
  evaluasiPeriode,
  pakaiPublikasiEfektif,
  pernahDiterbitkan,
} from './eprocPengumumanGate.js';

const now = new Date('2026-11-10T08:00:00Z');
const mulai = new Date('2026-11-01T00:00:00Z');
const batas = new Date('2026-11-20T00:00:00Z');

function daftar(over: Partial<Parameters<typeof alasanDaftar>[0]> = {}) {
  return alasanDaftar({
    metodeKode: 'tender',
    pakaiPublikasi: true,
    pengumumanStatus: 'diterbitkan',
    pendaftaranMulai: mulai,
    pendaftaranBatas: batas,
    undanganTerkirim: false,
    tahapStatus: 'ongoing',
    now,
    ...over,
  });
}

describe('pakaiPublikasiEfektif', () => {
  it('tender selalu menyala', () => {
    assert.equal(pakaiPublikasiEfektif('tender', false), true);
  });
  it('metode lain mengikuti klien', () => {
    assert.equal(pakaiPublikasiEfektif('tender-terbatas', false), false);
    assert.equal(pakaiPublikasiEfektif('penunjukan-langsung', true), true);
    assert.equal(pakaiPublikasiEfektif('pengadaan-langsung', false), false);
  });
});

describe('blokTampil', () => {
  it('tender hanya publikasi dan pendaftaran', () => {
    assert.deepEqual(blokTampil('tender', true), { publikasi: true, undangan: false, pendaftaran: true });
  });
  it('bukan tender selalu undangan; publikasi ikut saklar', () => {
    assert.deepEqual(blokTampil('pengadaan-langsung', false), { publikasi: false, undangan: true, pendaftaran: true });
    assert.deepEqual(blokTampil('tender-terbatas', true), { publikasi: true, undangan: true, pendaftaran: true });
  });
});

describe('evaluasiPeriode', () => {
  it('keduanya kosong lolos', () => {
    assert.deepEqual(evaluasiPeriode(null, null), { ok: true, alasan: null });
  });
  it('salah satu ditolak', () => {
    assert.equal(evaluasiPeriode(mulai, null).alasan, GATE_MSG.PERIODE_SETENGAH);
    assert.equal(evaluasiPeriode(null, batas).alasan, GATE_MSG.PERIODE_SETENGAH);
  });
  it('batas harus setelah mulai', () => {
    assert.equal(evaluasiPeriode(batas, mulai).alasan, GATE_MSG.PERIODE_URUT);
    assert.equal(evaluasiPeriode(mulai, mulai).alasan, GATE_MSG.PERIODE_URUT);
  });
});

describe('pernahDiterbitkan', () => {
  it('mengenali status dan cap waktu', () => {
    assert.equal(pernahDiterbitkan('diterbitkan', null), true);
    assert.equal(pernahDiterbitkan('ditarik', null), true);
    assert.equal(pernahDiterbitkan('draf', '2026-11-01'), true);
    assert.equal(pernahDiterbitkan('draf', null), false);
  });
});

describe('alasanUbahSaklar', () => {
  it('tender tidak bisa dimatikan', () => {
    assert.equal(alasanUbahSaklar({
      metodeKode: 'tender', nilaiLama: true, nilaiBaru: false, tahapStatus: 'pending',
      pengumumanStatus: null, diterbitkanPada: null,
    }), GATE_MSG.SAKLAR_TERKUNCI);
  });
  it('menolak mematikan setelah pernah terbit', () => {
    assert.equal(alasanUbahSaklar({
      metodeKode: 'tender-terbatas', nilaiLama: true, nilaiBaru: false, tahapStatus: 'ongoing',
      pengumumanStatus: 'ditarik', diterbitkanPada: null,
    }), GATE_MSG.SAKLAR_TERKUNCI);
  });
  it('menolak menyalakan bila tahap sudah selesai', () => {
    assert.equal(alasanUbahSaklar({
      metodeKode: 'penunjukan-langsung', nilaiLama: false, nilaiBaru: true, tahapStatus: 'closed',
      pengumumanStatus: null, diterbitkanPada: null,
    }), GATE_MSG.TAHAP_SELESAI);
  });
  it('boleh menyalakan saat tahap berjalan dan belum pernah terbit', () => {
    assert.equal(alasanUbahSaklar({
      metodeKode: 'penunjukan-langsung', nilaiLama: false, nilaiBaru: true, tahapStatus: 'ongoing',
      pengumumanStatus: 'draf', diterbitkanPada: null,
    }), null);
  });
});

describe('alasanDaftar', () => {
  it('tender boleh di dalam periode bila sudah terbit', () => {
    assert.equal(daftar(), null);
  });
  it('menolak tahap, periode, dan publikasi', () => {
    assert.equal(daftar({ tahapStatus: 'pending' }), GATE_MSG.TAHAP_BELUM);
    assert.equal(daftar({ pendaftaranMulai: null, pendaftaranBatas: null }), GATE_MSG.PERIODE_KOSONG);
    assert.equal(daftar({ now: new Date('2026-10-01T00:00:00Z') }), GATE_MSG.PERIODE_BELUM);
    assert.equal(daftar({ now: new Date('2026-11-21T00:00:00Z') }), GATE_MSG.PERIODE_LEWAT);
    assert.equal(daftar({ pengumumanStatus: 'draf' }), GATE_MSG.PENGUMUMAN_BELUM);
  });
  it('batas akhir inklusif', () => {
    assert.equal(daftar({ now: batas }), null);
  });
  it('bukan tender butuh undangan terkirim; publikasi mati tidak butuh terbit', () => {
    assert.equal(daftar({
      metodeKode: 'pengadaan-langsung', pakaiPublikasi: false, pengumumanStatus: null, undanganTerkirim: true,
    }), null);
    assert.equal(daftar({
      metodeKode: 'tender-terbatas', pakaiPublikasi: false, pengumumanStatus: null, undanganTerkirim: false,
    }), GATE_MSG.UNDANGAN_BELUM);
  });
  it('bukan tender dengan publikasi nyala butuh terbit dan undangan', () => {
    assert.equal(daftar({
      metodeKode: 'penunjukan-langsung', pakaiPublikasi: true, pengumumanStatus: 'draf', undanganTerkirim: true,
    }), GATE_MSG.PENGUMUMAN_BELUM);
    assert.equal(daftar({
      metodeKode: 'penunjukan-langsung', pakaiPublikasi: true, pengumumanStatus: 'diterbitkan', undanganTerkirim: true,
    }), null);
  });
});

describe('closeBlockers', () => {
  it('tender tertutup bila periode lengkap dan sudah terbit', () => {
    assert.deepEqual(closeBlockers({
      metodeKode: 'tender', pakaiPublikasi: true, pengumumanStatus: 'diterbitkan',
      pendaftaranMulai: mulai, pendaftaranBatas: batas, adaUndanganTerkirim: false,
    }), []);
  });
  it('menolak periode kosong, belum terbit, dan tanpa undangan', () => {
    assert.deepEqual(closeBlockers({
      metodeKode: 'tender', pakaiPublikasi: true, pengumumanStatus: 'diterbitkan',
      pendaftaranMulai: null, pendaftaranBatas: null, adaUndanganTerkirim: false,
    }), [GATE_MSG.PERIODE_KOSONG]);
    assert.ok(closeBlockers({
      metodeKode: 'tender-terbatas', pakaiPublikasi: true, pengumumanStatus: 'draf',
      pendaftaranMulai: mulai, pendaftaranBatas: batas, adaUndanganTerkirim: false,
    }).includes(GATE_MSG.PENGUMUMAN_BELUM));
    assert.ok(closeBlockers({
      metodeKode: 'pengadaan-langsung', pakaiPublikasi: false, pengumumanStatus: null,
      pendaftaranMulai: mulai, pendaftaranBatas: batas, adaUndanganTerkirim: false,
    }).includes(GATE_MSG.UNDANGAN_BELUM));
  });
  it('lolos tanpa pendaftar meski periode masih berjalan', () => {
    assert.deepEqual(closeBlockers({
      metodeKode: 'penunjukan-langsung', pakaiPublikasi: false, pengumumanStatus: null,
      pendaftaranMulai: mulai, pendaftaranBatas: batas, adaUndanganTerkirim: true,
    }), []);
  });
});
```

- [ ] **Step 2: Jalankan tes dan pastikan gagal**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPengumumanGate.test.ts`

Expected: FAIL, modul `eprocPengumumanGate.js` tidak ditemukan.

- [ ] **Step 3: Tulis helper sampai tes lulus**

Buat `apps/mod/_shared/eprocPengumumanGate.ts` dengan tipe dan `GATE_MSG` persis seperti blok Interfaces. Implementasi:

```ts
/** Tender selalu memakai publikasi. Metode lain mengikuti nilai yang dikirim form. */
export function pakaiPublikasiEfektif(metodeKode: string, nilaiKlien: boolean): boolean {
  return metodeKode === 'tender' ? true : nilaiKlien === true;
}

/** Blok yang ditampilkan di tab Pengumuman. */
export function blokTampil(metodeKode: string, pakaiPublikasi: boolean) {
  const publikasi = metodeKode === 'tender' || pakaiPublikasi === true;
  return { publikasi, undangan: metodeKode !== 'tender', pendaftaran: true };
}

/** Pasangan tanggal pendaftaran. Kosong-kosong sah. Salah satu atau urutan terbalik ditolak. */
export function evaluasiPeriode(mulai: Date | null, batas: Date | null): { ok: boolean; alasan: string | null } {
  if (!mulai && !batas) return { ok: true, alasan: null };
  if (!mulai || !batas) return { ok: false, alasan: GATE_MSG.PERIODE_SETENGAH };
  if (batas.getTime() <= mulai.getTime()) return { ok: false, alasan: GATE_MSG.PERIODE_URUT };
  return { ok: true, alasan: null };
}

/** Pernah tayang: status terbit/tarik, atau cap waktu terbit tersimpan. */
export function pernahDiterbitkan(status: string | null, diterbitkanPada: unknown): boolean {
  if (status === 'diterbitkan' || status === 'ditarik') return true;
  return diterbitkanPada != null && String(diterbitkanPada).trim() !== '';
}

/** Alasan penolakan ubah saklar. Null bila boleh. */
export function alasanUbahSaklar(input: UbahSaklarInput): string | null {
  const baru = pakaiPublikasiEfektif(input.metodeKode, input.nilaiBaru);
  const lama = pakaiPublikasiEfektif(input.metodeKode, input.nilaiLama);
  if (baru === lama) return null;
  if (!baru && (input.metodeKode === 'tender' || pernahDiterbitkan(input.pengumumanStatus, input.diterbitkanPada))) {
    return GATE_MSG.SAKLAR_TERKUNCI;
  }
  if (baru && (input.tahapStatus === 'closed' || input.tahapStatus === 'skipped')) {
    return GATE_MSG.TAHAP_SELESAI;
  }
  return null;
}

/** Alasan vendor tidak boleh mendaftar. Null bila boleh. */
export function alasanDaftar(input: DaftarInput): string | null {
  if (input.tahapStatus !== 'ongoing') return GATE_MSG.TAHAP_BELUM;
  if (!input.pendaftaranMulai || !input.pendaftaranBatas) return GATE_MSG.PERIODE_KOSONG;
  if (input.now.getTime() < input.pendaftaranMulai.getTime()) return GATE_MSG.PERIODE_BELUM;
  if (input.now.getTime() > input.pendaftaranBatas.getTime()) return GATE_MSG.PERIODE_LEWAT;
  const publikasi = pakaiPublikasiEfektif(input.metodeKode, input.pakaiPublikasi);
  if (publikasi && input.pengumumanStatus !== 'diterbitkan') return GATE_MSG.PENGUMUMAN_BELUM;
  if (input.metodeKode !== 'tender' && !input.undanganTerkirim) return GATE_MSG.UNDANGAN_BELUM;
  return null;
}

/** Hambatan menutup tahap. Kosong bila syarat keras terpenuhi. */
export function closeBlockers(input: TutupInput): string[] {
  const out: string[] = [];
  const periode = evaluasiPeriode(input.pendaftaranMulai, input.pendaftaranBatas);
  if (!input.pendaftaranMulai || !input.pendaftaranBatas || !periode.ok) {
    out.push(periode.alasan && periode.alasan !== GATE_MSG.PERIODE_SETENGAH ? periode.alasan : GATE_MSG.PERIODE_KOSONG);
  }
  const publikasi = pakaiPublikasiEfektif(input.metodeKode, input.pakaiPublikasi);
  if (publikasi && input.pengumumanStatus !== 'diterbitkan') out.push(GATE_MSG.PENGUMUMAN_BELUM);
  if (input.metodeKode !== 'tender' && !input.adaUndanganTerkirim) out.push(GATE_MSG.UNDANGAN_BELUM);
  return out;
}
```

Bila `evaluasiPeriode` mengembalikan `PERIODE_URUT` atau `PERIODE_SETENGAH`, `closeBlockers` mendorong alasan itu, bukan `PERIODE_KOSONG`. Sesuaikan tes `periode kosong` agar hanya kasus dua tanggal null yang mengharapkan `PERIODE_KOSONG`. Kasus satu tanggal tidak wajib di `closeBlockers` karena simpan form sudah menolaknya.

- [ ] **Step 4: Jalankan tes dan pastikan lulus**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPengumumanGate.test.ts`

Expected: PASS, semua `it` hijau.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocPengumumanGate.ts apps/mod/_shared/eprocPengumumanGate.test.ts
git commit -m "$(cat <<'EOF'
feat(pengumuman): tambah helper gerbang publikasi dan pendaftaran

EOF
)"
```

---

### Task 2: Skrip kolom dan aksi dokumen

**Files:**
- Create: `docs/database/script/488_paket_pengumuman_pendaftaran.sql`

**Interfaces:**
- Consumes: nama kolom dan action dari spec
- Produces: `paket.pakai_publikasi`, `paket_pengumuman.pendaftaran_mulai`, `paket_pengumuman.pendaftaran_batas_akhir`, action `pengumuman_pendaftar_dokumen` pada modul `procurement-process`

- [ ] **Step 1: Tulis skrip idempoten**

Ikuti header skrip `484_paket_apply_pakta_dokumen.sql`: `DB_PG_SCHEMA` lewat `current_setting('app.schema')`, fallback `eproc`, objek dikualifikasi `format('%I.…')`. Jangan hardcode nama schema di isi SQL.

Isi:

1. `ALTER TABLE paket ADD COLUMN IF NOT EXISTS pakai_publikasi boolean NOT NULL DEFAULT false`.
2. Backfill tender:

```sql
UPDATE %I.paket p
SET pakai_publikasi = true
FROM %I.md_metode m
WHERE p.metode_id = m.metode_id
  AND m.metode_kode = 'tender'
  AND p.pakai_publikasi = false
```

3. `ALTER TABLE paket_pengumuman ADD COLUMN IF NOT EXISTS pendaftaran_mulai timestamptz NULL` dan `pendaftaran_batas_akhir timestamptz NULL`.
4. Komentar kolom: saklar publikasi paket; periode pendaftaran penyedia.
5. Insert `fw_actions` untuk `module_id = 'procurement-process'`, `action_id = 'pengumuman_pendaftar_dokumen'`, `option = 'pengumuman'`, `action = 'pendaftar_dokumen'`, `description = 'Dokumen pendaftaran penyedia pada tahap pengumuman'`, `log = 0`, `ON CONFLICT (module_id, action_id) DO NOTHING`.
6. Grant `fw_group_has_actions` untuk `developer` dan `tim-pengadaan` dengan `WHERE EXISTS` grup itu, `ON CONFLICT DO NOTHING`.

Jangan jalankan skrip. Eksekusi menunggu konfirmasi user (rule SQL).

- [ ] **Step 2: Cek isi skrip**

Run: `rg -n "pakai_publikasi|pendaftaran_mulai|pendaftaran_batas_akhir|pengumuman_pendaftar_dokumen" docs/database/script/488_paket_pengumuman_pendaftaran.sql`

Expected: keempat nama muncul.

- [ ] **Step 3: Commit**

```bash
git add docs/database/script/488_paket_pengumuman_pendaftaran.sql
git commit -m "$(cat <<'EOF'
feat(pengumuman): skrip saklar publikasi dan periode pendaftaran

EOF
)"
```

---

### Task 3: Simpan periode dan tolak terbit

**Files:**
- Modify: `apps/mod/_shared/eprocPengumumanHelpers.ts` (`PengumumanValues`, `parsePengumuman`)
- Modify: `apps/mod/_shared/eprocPengumumanService.ts` (`pengumumanGet`, `pengumumanSimpan`, `pengumumanTerbitkan`)
- Modify: `apps/mod/stage-pengumuman-edit/components/PengumumanEditForm.vue`
- Modify: `apps/mod/stage-pengumuman-edit/stage-pengumuman-edit.vue` (tombol Terbitkan sekitar baris 414)
- Modify: `apps/mod/stage-pengumuman-edit/pengumuman-edit-service.ts` (return `paket` sekitar baris 82)

**Interfaces:**
- Consumes: `evaluasiPeriode`, `GATE_MSG.TERBIT_DITOLAK`, `pakaiPublikasiEfektif`
- Produces: payload simpan memuat `pendaftaran_mulai` dan `pendaftaran_batas_akhir`; `pengumumanGet` mengembalikan `pakai_publikasi` dan `metode_kode`

- [ ] **Step 1: Perluas nilai simpan**

Di `PengumumanValues` tambah `pendaftaran_mulai: Date | null` dan `pendaftaran_batas_akhir: Date | null`.

Di `parsePengumuman`, parse `p.pendaftaran_mulai` dan `p.pendaftaran_batas_akhir` dengan `parseWaktuOpt` yang sudah ada. Panggil `evaluasiPeriode`. Bila `!ok`, `throw errValidate(alasan)`. Jangan memakai `validatePeriode` untuk pasangan pendaftaran. Periode tayang (`mulai` / `batas_akhir`) tetap seperti sekarang.

- [ ] **Step 2: Tolak terbit bila publikasi mati**

Di `pengumumanTerbitkan`, setelah `assertBerjalan`, baca `paket.pakai_publikasi` dan `md_metode.metode_kode` lewat `paket_id` tahap. Bila `!pakaiPublikasiEfektif(kode, pakai_publikasi === true)`, `throw errValidate(GATE_MSG.TERBIT_DITOLAK)` sebelum `cekKelengkapan`.

`toView` di `eprocPengumumanService.ts` menambah `pendaftaran_mulai: p.pendaftaran_mulai ?? null` dan `pendaftaran_batas_akhir: p.pendaftaran_batas_akhir ?? null`. `bisa.terbitkan` menjadi false bila `!pakaiPublikasiEfektif(...)`.

`pengumuman-edit-service.ts` `pengumumanGet`: select `paket.pakai_publikasi` dan masukkan ke objek `paket` yang dikembalikan (`metode_kode` sudah ada di situ).

- [ ] **Step 3: Form**

Di `PengumumanEditForm.vue`:

- `form.pendaftaran_mulai` dan `form.pendaftaran_batas_akhir`.
- `seedForm` membaca `src.pendaftaran_mulai` / `src.pendaftaran_batas_akhir`.
- `toPayload` mengirim keduanya sebagai ISO atau string kosong.
- Blok materi (judul, uraian, periode tayang, kontak) dibungkus `v-if="pakaiPublikasi"`.
- `pakaiPublikasi` = `props.paket?.metode_kode === 'tender' || props.paket?.pakai_publikasi === true`.
- Dua `DatePicker` periode pendaftaran selalu tampil, label "Mulai pendaftaran" dan "Batas akhir pendaftaran".
- Petunjuk undangan (`needsUndangan`) diganti: tampil bila `metode_kode !== 'tender'`.

Di induk form, sembunyikan tombol **Terbitkan** dan **Tarik** bila `pakaiPublikasi` false. **Simpan** tetap ada.

- [ ] **Step 4: Jalankan tes helper**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPengumumanGate.test.ts`

Expected: PASS. Perubahan form tidak punya tes Vue.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocPengumumanHelpers.ts apps/mod/_shared/eprocPengumumanService.ts apps/mod/stage-pengumuman-edit/components/PengumumanEditForm.vue apps/mod/stage-pengumuman-edit/stage-pengumuman-edit.vue apps/mod/stage-pengumuman-edit/stage-pengumuman-edit.ts
git commit -m "$(cat <<'EOF'
feat(pengumuman): simpan periode pendaftaran dan kunci terbit

EOF
)"
```

---

### Task 4: Saklar publikasi di form paket

**Files:**
- Modify: `apps/mod/_shared/eprocProcReqService.ts` (`procReqGet` sekitar baris 1223, builder `header` sekitar baris 1325)
- Modify: `apps/mod/procurement-paket-edit/procurement-paket-edit.vue` (state form + kartu metode)

**Interfaces:**
- Consumes: `pakaiPublikasiEfektif`, `alasanUbahSaklar`
- Produces: `procReqGet` menambah `metode_kode` dan `pakai_publikasi`; simpan menulis `paket.pakai_publikasi`

- [ ] **Step 1: Simpan di server**

Setelah `metodeId` tervalidasi di fungsi yang membangun `header` (sekitar baris 1297–1348), baca `metode_kode`. Hitung:

```ts
const nilaiKlien = params.pakai_publikasi === true || params.pakai_publikasi === 'true';
const pakai = pakaiPublikasiEfektif(metodeKode, nilaiKlien);
```

Bila `existing`, baca `pakai_publikasi` lama (anggap `false` bila kolom belum ada). Cari tahap kode `pengumuman` pada paket itu untuk `paket_tahap_status`. Cari `paket_pengumuman` untuk `pengumuman_status` dan `pengumuman_diterbitkan_pada`. Bila `alasanUbahSaklar(...)` tidak null, `throw errValidate(alasan)`.

Tulis `header.pakai_publikasi = pakai` hanya bila `await knex.schema.hasColumn('paket', 'pakai_publikasi')`.

Di `procReqGet` return (sekitar baris 1223) tambahkan `metode_kode` dari query metode yang sudah ada, dan `pakai_publikasi: row.pakai_publikasi === true`.

- [ ] **Step 2: Saklar di Vue**

Tambah `form.pakai_publikasi` boolean, default `false`. Saat muat header, isi dari `header.pakai_publikasi`. Saat ganti metode ke `tender`, set `true`. Saat ganti ke metode lain dari tender, set `false`.

Kirim `pakai_publikasi: form.pakai_publikasi` pada payload simpan.

Di kartu metode, tampilkan `ToggleSwitch` berlabel "Gunakan publikasi pengumuman" hanya bila metode terpilih bukan `tender`. Teks bantuan: "Undangan tetap dikirim. Publikasikan juga bila penyedia di luar undangan perlu melihat pengumuman."

- [ ] **Step 3: Tes helper tetap hijau**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPengumumanGate.test.ts`

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/_shared/eprocProcReqService.ts apps/mod/procurement-paket-edit/procurement-paket-edit.vue
git commit -m "$(cat <<'EOF'
feat(paket): saklar publikasi untuk metode selain tender

EOF
)"
```

---

### Task 5: Gerbang daftar di portal penyedia

**Files:**
- Modify: `apps/mod/_shared/eprocPaketPekerjaan/helpers.ts` (`ApplyInput`, `resolveApplyState`, `visiblePengumumanUntukPenyedia`)
- Modify: `apps/mod/_shared/eprocPaketPekerjaan/helpers.test.ts`
- Modify: `apps/mod/_shared/eprocPaketPekerjaan/service.ts` (`baseQuery` / `loadPaketRow`, `applyStateOf`, `loadKeikutsertaan`)

**Interfaces:**
- Consumes: `alasanDaftar`
- Produces: `resolveApplyState` memakai periode pendaftaran dan undangan, bukan periode tayang dan bukan tolak "hanya tender terbuka" untuk metode undang

- [ ] **Step 1: Ubah tes portal yang sudah ada**

Di `dasar()` pada `helpers.test.ts`, tambah field baru dan jangan lagi mengandalkan `mulai` / `batasAkhir` sebagai jendela apply:

```ts
metodeKode: 'tender',
pakaiPublikasi: true,
pendaftaranMulai: new Date('2026-10-01T00:00:00Z'),
pendaftaranBatas: new Date('2026-10-10T00:00:00Z'),
undanganTerkirim: false,
tahapStatus: 'ongoing',
```

Ganti harapan:

- `metodeTerbuka: false` pada tender tidak lagi otomatis `METODE_TERTUTUP` bila `metodeKode` tetap `'tender'`. Hapus baris itu.
- Tambah kasus `metodeKode: 'tender-terbatas'`, `pakaiPublikasi: false`, `undanganTerkirim: false` → `GATE_MSG.UNDANGAN_BELUM`.
- Tambah kasus yang sama dengan `undanganTerkirim: true` → `boleh: true`. KBLI tidak memblokir metode ini.
- `pengumumanStatus: 'ditarik'` pada tender tetap menolak (`PENGUMUMAN_BELUM` dari `GATE_MSG`, bukan teks lama "belum diterbitkan atau sudah ditarik", bila helper portal mendelegasikan ke `alasanDaftar`).
- `now` sebelum `pendaftaranMulai` → `GATE_MSG.PERIODE_BELUM`. Setelah `pendaftaranBatas` → `GATE_MSG.PERIODE_LEWAT`.
- `punyaTahapPengumuman: false` tetap boleh tanpa periode, seperti tes yang ada.

Perbarui `VisiblePengumumanInput` dengan `pakaiPublikasi`. Aturan tampil:

- Tanpa tahap pengumuman: tender + KBLI cocok, atau `diundang`.
- Dengan tahap: tender + `pakaiPublikasi` + status `diterbitkan` + KBLI cocok, atau `diundang`.
- Bukan tender yang tidak diundang tidak tampil.
- Diundang tampil meskipun publikasi mati atau belum terbit.

Ubah tes visibilitas yang sekarang menyembunyikan semua baris bila status bukan `diterbitkan`, termasuk yang `diundang: true`.

- [ ] **Step 2: Jalankan tes dan pastikan gagal**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPaketPekerjaan/helpers.test.ts`

Expected: FAIL pada field atau harapan baru.

- [ ] **Step 3: Selaraskan helper dan query**

`resolveApplyState`:

1. Tolak `sudahApply`, status paket di luar `published`/`berjalan`, vendor nonaktif, blacklist — pesan lama.
2. Bila `metodeKode === 'tender'` dan `!kbliCocok`, tolak `PP_MSG.KBLI`.
3. Jangan panggil `PP_MSG.METODE_TERTUTUP`.
4. Bila `punyaTahapPengumuman`, kembalikan `alasanDaftar(...)` (bungkus jadi `{ boleh: alasan === null, alasan }`).
5. Tanpa tahap, `{ boleh: true, alasan: null }` setelah saringan di atas.

`applyStateOf` mengisi field baru dari baris: `pakai_publikasi`, `pendaftaran_mulai`, `pendaftaran_batas_akhir`, status tahap pengumuman, dan `undanganTerkirim`.

`baseQuery` select menambah `p.pakai_publikasi`, `pg.pendaftaran_mulai`, `pg.pendaftaran_batas_akhir`, dan subquery status `paket_tahap` untuk kode `pengumuman`. Bungkus dengan `hasColumn` agar lingkungan tanpa skrip 488 tidak jatuh: bila kolom belum ada, anggap `pakai_publikasi` false untuk non-tender dan true untuk tender, periode null.

`loadKeikutsertaan` select `tender_undangan_email_status` bila kolom ada. `undanganTerkirim` hanya bila status itu `terkirim` untuk vendor yang sedang membuka, bukan sekadar ada baris undangan.

- [ ] **Step 4: Jalankan tes**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPaketPekerjaan/helpers.test.ts ../mod/_shared/eprocPengumumanGate.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocPaketPekerjaan/helpers.ts apps/mod/_shared/eprocPaketPekerjaan/helpers.test.ts apps/mod/_shared/eprocPaketPekerjaan/service.ts
git commit -m "$(cat <<'EOF'
feat(paket-pekerjaan): daftar ulang memakai periode pendaftaran

EOF
)"
```

---

### Task 6: Ringkasan tahap, tutup tahap, dan dokumen pendaftar

**Files:**
- Modify: `apps/mod/procurement-process/stages/pengumuman.ts`
- Modify: `apps/mod/procurement-process/procurement-process.ts`

**Interfaces:**
- Consumes: `closeBlockers`, `blokTampil`, `alasanDaftar`, `GATE_MSG`
- Produces: `pengumuman_ringkas` menambah `pakai_publikasi`, `blok`, `pendaftaran`, `pendaftar`; action `pengumuman_pendaftar_dokumen`

- [ ] **Step 1: Ganti syarat tutup**

Di `pengumumanRingkas` dan `validateClose`, hapus cabang lama "tender umum wajib terbit / terbatas wajib email" yang menulis string sendiri. Bangun `TutupInput` dari metode, `paket.pakai_publikasi`, status pengumuman, dua tanggal pendaftaran, dan `loadUndanganRingkas(...).terkirim > 0`. `close_blockers` = `closeBlockers(input)`. `validateClose` melempar `errValidate` pada blocker pertama.

`aksi.can_close` tetap `paket aktif && tahap ongoing`. Blocker ditampilkan sebagai peringatan, sama seperti sekarang.

- [ ] **Step 2: Payload ringkas**

Tambahkan:

```ts
pakai_publikasi: pakaiPublikasiEfektif(metodeKode, row.pakai_publikasi === true),
blok: blokTampil(metodeKode, pakaiPublikasiEfektif(...)),
pendaftaran: {
  mulai, batas_akhir,
  pintu: alasanDaftar({ ... undanganTerkirim: true }) 
  // untuk label pintu panitia, undanganTerkirim diisi adaUndanganTerkirim agar alasan yang tampil adalah periode/publikasi/tahap, bukan "vendor ini"
},
pendaftar: [ /* paket_apply status diajukan, semua baris, urut nama */ ]
```

Tiap pendaftar: `paket_apply_id`, `vendor_id`, `vendor_nama`, `vendor_email`, `didaftar_pada` dari `paket_apply.created_at`. Jangan ikut status `dibatalkan`.

Select kolom baru lewat `hasColumn`, sama seperti portal.

- [ ] **Step 3: Action dokumen**

Di `procurement-process.ts` tambah case `pengumuman_pendaftar_dokumen` yang memanggil fungsi baru `pengumumanPendaftarDokumen` di `stages/pengumuman.ts`.

Fungsi itu: validasi UUID `paket_id` dan `paket_apply_id`, pastikan apply milik paket dan status `diajukan`, lalu kembalikan array `{ id, nama, url }`. `nama` dari `persyaratan_nama` atau `dokumen_nama`. `url` dari `dokumen_url`, atau `vendor_dokumen.vendor_dokumen_url` bila url apply kosong dan `vendor_dokumen_id` terisi. Lewati jenis `pernyataan` yang tidak punya url.

- [ ] **Step 4: Tes helper**

Run: `cd apps/api && npx tsx --test ../mod/_shared/eprocPengumumanGate.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/procurement-process/stages/pengumuman.ts apps/mod/procurement-process/procurement-process.ts
git commit -m "$(cat <<'EOF'
feat(procurement-process): ringkas pendaftar dan syarat tutup pengumuman

EOF
)"
```

---

### Task 7: Tab Pengumuman

**Files:**
- Modify: `apps/mod/procurement-process/components/stages/PengumumanStage.vue`
- Modify: `apps/mod/_shared/eprocPengumumanStageConfig.js` (`evaluateCloseChecklist`)

**Interfaces:**
- Consumes: payload Task 6, `useVendorProfileView`, `AppFilePreview`
- Produces: tiga blok dan tabel sesuai spec layar

- [ ] **Step 1: Selaraskan checklist tutup di klien**

`evaluateCloseChecklist` harus membaca `pakai_publikasi` dan `metode_kode`, bukan hanya `needsUndangan`. Butir:

- info: periode pendaftaran terisi (`pendaftaran.mulai` dan `batas_akhir`)
- Butir terpisah: "Periode pendaftaran terisi" (selalu), "Pengumuman diterbitkan" (hanya bila `blok.publikasi`), "Undangan terkirim" (hanya bila `blok.undangan`).

Jangan menandai tutup sebagai selesai hanya karena periode masih berjalan. Checklist ini informasi dialog; penolakan keras tetap dari `close_blockers` server.

- [ ] **Step 2: Susun ulang template**

Ganti `showPengumuman` / `showUndangan` yang memakai `needsPengumumanPublik` / `needsUndangan` dengan `ringkas.blok`.

Urutan di bawah hero:

1. Blok publikasi bila `blok.publikasi` — status, nomor, judul, periode tayang, tombol **Ubah Pengumuman**.
2. Blok undangan bila `blok.undangan` — KPI dan tabel cuplikan yang sudah ada, tombol **Kirim Undangan**.
3. Blok pendaftaran selalu — periode, teks pintu dari `pendaftaran.pintu` atau "Sedang menerima pendaftaran" bila `pintu` null dan tahap `ongoing`.
4. Tabel semua `pendaftar`. Kosong: "Belum ada penyedia yang mendaftar."

Aksi baris:

- **Lihat profil** memanggil `useVendorProfileView('procurement-process')` dengan `vendor_id`.
- **Lihat dokumen** memanggil `module('procurement-process', 'pengumuman', 'pendaftar_dokumen', { paket_id, paket_apply_id })`. Hasil ditampilkan di `AppModalDialog`: daftar kiri, `AppFilePreview` kanan, `viewer-default` lokal. Pilih berkas pertama saat daftar termuat. Tanpa url: teks "Berkas ini tidak dapat dipratinjau."

Hero **Buka Tahap** / **Tutup Tahap** tidak dipindah.

- [ ] **Step 3: Cek tipe modul**

Run: `cd apps/api && npx tsc --noEmit --pretty false`

Bila terlalu lama atau gagal di file yang tidak disentuh, catat hanya error di file tugas ini dan perbaiki.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/procurement-process/components/stages/PengumumanStage.vue apps/mod/_shared/eprocPengumumanStageConfig.js
git commit -m "$(cat <<'EOF'
feat(procurement-process): tampilkan publikasi, undangan, dan pendaftar

EOF
)"
```

---

### Task 8: Dokumentasi modul

**Files:**
- Modify: `docs/modules/procurement-process/SPEC.md` bagian Tahap Pengumuman
- Modify: `docs/modules/procurement-process/CHANGELOG.md`
- Modify: `docs/modules/stage-pengumuman-edit/SPEC.md`
- Modify: `docs/modules/stage-pengumuman-edit/CHANGELOG.md`
- Modify: `docs/modules/paket-pekerjaan/SPEC.md` bila ada kalimat apply hanya untuk tender terbuka
- Modify: `docs/modules/paket-pekerjaan/CHANGELOG.md`

- [ ] **Step 1: Tulis perilaku yang berubah**

SPEC `procurement-process`: tiga blok, saklar, periode, tabel lihat-saja, syarat tutup, action `pengumuman_pendaftar_dokumen`, dan kalimat bahwa Kualifikasi tidak diubah.

SPEC `stage-pengumuman-edit`: periode pendaftaran selalu ada; materi dan terbitkan hanya bila publikasi dipakai.

CHANGELOG tiap modul: tanggal 2026-11-10, bagian Changed.

- [ ] **Step 2: Commit**

```bash
git add docs/modules/procurement-process/SPEC.md docs/modules/procurement-process/CHANGELOG.md docs/modules/stage-pengumuman-edit/SPEC.md docs/modules/stage-pengumuman-edit/CHANGELOG.md docs/modules/paket-pekerjaan/SPEC.md docs/modules/paket-pekerjaan/CHANGELOG.md
git commit -m "$(cat <<'EOF'
docs(pengumuman): catat publikasi, undangan, dan pendaftaran

EOF
)"
```

---

## Catatan eksekusi

Setelah Task 2, tanyakan user sebelum menjalankan `./script/run-pg-sql.sh docs/database/script/488_paket_pengumuman_pendaftaran.sql`. Sebut host, database, dan schema dari `apps/api/.env`. Jangan menjalankan di giliran yang sama dengan pertanyaan.

Verifikasi manual setelah skrip jalan dan API dimuat ulang:

1. Paket tender: tidak ada saklar; tab menampilkan publikasi dan pendaftaran, tanpa undangan.
2. Paket terbatas baru: saklar mati; tab menampilkan undangan dan pendaftaran. Nyalakan saklar, simpan, blok publikasi muncul.
3. Simpan periode di form pengumuman tanpa menerbitkan. Portal menolak daftar dengan alasan periode atau pengumuman.
4. Terbitkan (bila saklar nyala) dan, bila bukan tender, kirim satu undangan. Vendor yang terkirim dapat mendaftar di dalam periode. Vendor lain tidak.
5. Tabel pendaftar hanya berisi yang sudah mengajukan. Lihat profil membuka tab profil. Lihat dokumen mempratinjau berkas.
6. Tutup tahap tanpa pendaftar tetap berhasil bila syarat periode, publikasi, dan undangan terpenuhi.
