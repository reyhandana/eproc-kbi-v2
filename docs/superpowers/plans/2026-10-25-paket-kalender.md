# Kalender Pengadaan (`paket-kalender`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambah modul `paket-kalender` di menu Procurement (setelah Laporan & Rekap) yang menampilkan paket `published` dan `berjalan` sebagai Gantt satu tahun, kolom per minggu, satu garis berwarna per tahap.

**Architecture:** Logika tanggal, urutan, dan legenda murni di `helpers.ts` (dites tanpa DB). Handler hanya otorisasi, query Knex, dan `listResponse`. Chart adalah komponen CSS lokal yang menyalin pola `TahapGantt`, tanpa mengimpor `procurement-paket-view`. Klik judul membuka detail lewat `useProcReqView`.

**Tech Stack:** Vue 3 `<script setup>`, PrimeVue `Select` / `Button` / `IconField`, Fastify dispatcher, Knex/PostgreSQL, `node:test` + `tsx`.

**Spec:** `docs/superpowers/specs/2026-10-25-paket-kalender-design.md`

## Global Constraints

- `module_id` = `paket-kalender` = folder = `{id}.ts` / `{id}.vue`. Kolom `fw_modules.module` = `PaketKalender`.
- Vue hanya `module('paket-kalender', …)`. Jangan impor file `apps/mod/{modul-lain}/`. Boleh impor `apps/mod/_shared` dan composable `apps/web`.
- Tidak ada tabel baru, tidak ada tulis, tidak ada notifikasi, tidak ada library Gantt, tidak ada perubahan `TahapGantt`.
- Status paket hanya `published` dan `berjalan`. Tahun memotong batang, tidak menyembunyikan baris.
- Sumbu: minggu Senin yang beririsan dengan 1 Jan–31 Des. Posisi batang terhadap rentang minggu itu. Irisan tampilan dibatasi tahun kalender, inklusif.
- Tanggal kalender memakai zona `Asia/Jakarta` (`toYmd`).
- Warna = identitas tahap. `pending` pudar, `ongoing`/`closed` solid, `skipped` garis miring. Kode tak dikenal kelas `lain`.
- Respons daftar: `listResponse(rows, total, 1, 200)`. `result` larik, `total` di root. Maksimum 200 baris setelah urut.
- Menu `011;Procurement;ti ti-building/`, `sort_order` 22, ikon `ti ti-calendar-time`, `onmenu=1`, `onview=tabpanel`.
- Grup: `developer`, `tim-pengadaan`, `executive`, `admin-sistem`, dengan `WHERE EXISTS` pada `fw_groups`.
- SQL: `docs/database/script/310_insert_paket-kalender_module.sql`. Jangan dieksekusi sebelum user mengonfirmasi target `postgres@127.0.0.1:5432/integra_app` schema `eproc`.
- Teks pengguna Bahasa Indonesia, tanpa nama tabel. Galat halaman lewat `AppPageAlert`.
- Komentar satu baris di atas fungsi bernama dan state utama.
- Jangan mengubah file rules frozen `00`–`16`. Jangan commit `.env`.

## File map

| Path | Peran |
|------|--------|
| `apps/mod/paket-kalender/helpers.ts` | Tahun, minggu, irisan, warna, urutan, susun baris |
| `apps/mod/paket-kalender/helpers.test.ts` | Tes murni |
| `docs/database/script/310_insert_paket-kalender_module.sql` | Registrasi modul + RBAC |
| `apps/mod/paket-kalender/paket-kalender.ts` | Handler `data_list` |
| `apps/mod/paket-kalender/paket-kalender.css` | Token dan kisi Gantt |
| `apps/mod/paket-kalender/components/PaketKalenderGantt.vue` | Chart dari props |
| `apps/mod/paket-kalender/paket-kalender.vue` | Halaman filter + muat API |
| `docs/modules/paket-kalender/SPEC.md` | Spesifikasi modul |
| `docs/modules/paket-kalender/CHANGELOG.md` | Entri Added |
| `apps/api/package.json` | Glob tes `paket-kalender` |

---

### Task 1: Helper tanggal dan susunan baris

**Files:**
- Create: `apps/mod/paket-kalender/helpers.ts`
- Test: `apps/mod/paket-kalender/helpers.test.ts`

**Interfaces:**
- Consumes: tidak ada
- Produces:
  - `KALENDER_LIMIT = 200`
  - `KALENDER_MSG.TAHUN`, `KALENDER_MSG.TENANT`
  - `resolveKalenderTahun(raw: unknown, now?: Date): number` — lempar `Error('INVALID_TAHUN')`
  - `toYmd(v: unknown): string | null`
  - `buildWeeks(tahun: number): { start: string; end: string }[]`
  - `clipRange(mulai: unknown, selesai: unknown, tahun: number): { start: string; end: string } | null`
  - `tampilanStatus(status: unknown): 'fade' | 'solid' | 'hatch'`
  - `warnaTahap(kode: unknown): string`
  - `legendItems(rows): { tahap_kode, tahap_nama, warna, urutan }[]`
  - `barPercents(axisStart: string, axisDays: number, seg: { start: string; end: string }): { left: number; width: number }`
  - `assembleKalenderRows(paket: KalenderPaketIn[], tahap: KalenderTahapIn[], limit?: number): { rows: KalenderRow[]; total: number }`
  - `KalenderRow`: `paket_id`, `paket_kode`, `paket_judul`, `paket_status`, `metode_nama`, `tahapan[]` dengan `mulai`/`selesai` string `YYYY-MM-DD` atau `null`

- [ ] **Step 1: Tulis tes yang gagal**

Buat `apps/mod/paket-kalender/helpers.test.ts`:

```ts
/**
 * Tes murni kalender paket: minggu, irisan tahun, tampilan tahap, urutan.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assembleKalenderRows,
    barPercents,
    buildWeeks,
    clipRange,
    legendItems,
    resolveKalenderTahun,
    tampilanStatus,
    toYmd,
    warnaTahap,
} from './helpers.js';

describe('resolveKalenderTahun / toYmd', () => {
    it('kosong memakai tahun Jakarta dari now', () => {
        assert.equal(resolveKalenderTahun('', new Date('2026-06-01T00:00:00+07:00')), 2026);
    });
    it('menerima angka dan spasi', () => {
        assert.equal(resolveKalenderTahun(' 2026 '), 2026);
        assert.equal(resolveKalenderTahun(2026), 2026);
    });
    it('menolak di luar 2000–2100 dan pecahan', () => {
        assert.throws(() => resolveKalenderTahun('1999'), /INVALID_TAHUN/);
        assert.throws(() => resolveKalenderTahun('2101'), /INVALID_TAHUN/);
        assert.throws(() => resolveKalenderTahun('2026.5'), /INVALID_TAHUN/);
    });
    it('menjadikan tengah malam UTC sebagai tanggal Jakarta', () => {
        assert.equal(toYmd('2025-12-31T17:00:00.000Z'), '2026-01-01');
        assert.equal(toYmd('2026-03-15'), '2026-03-15');
        assert.equal(toYmd(''), null);
    });
});

describe('buildWeeks', () => {
    it('2026 dimulai Senin 29 Des 2025 dan menutup 31 Des', () => {
        const weeks = buildWeeks(2026);
        assert.equal(weeks[0].start, '2025-12-29');
        assert.equal(weeks[0].end, '2026-01-04');
        assert.equal(weeks[weeks.length - 1].start, '2026-12-28');
        assert.equal(weeks[weeks.length - 1].end, '2027-01-03');
        assert.equal(weeks.length, 53);
        for (const w of weeks) {
            const [y, m, d] = w.start.split('-').map(Number);
            assert.equal(new Date(Date.UTC(y, m - 1, d)).getUTCDay(), 1);
            const [ey, em, ed] = w.end.split('-').map(Number);
            const endUtc = Date.UTC(ey, em - 1, ed);
            const startUtc = Date.UTC(y, m - 1, d);
            assert.equal(Math.round((endUtc - startUtc) / 86_400_000), 6);
        }
        for (let i = 1; i < weeks.length; i++) {
            const [y, m, d] = weeks[i - 1].end.split('-').map(Number);
            const next = new Date(Date.UTC(y, m - 1, d));
            next.setUTCDate(next.getUTCDate() + 1);
            const ymd = next.toISOString().slice(0, 10);
            assert.equal(weeks[i].start, ymd);
        }
    });
});

describe('clipRange', () => {
    it('memotong di tepi tahun', () => {
        assert.deepEqual(clipRange('2025-11-01', '2026-02-01', 2026), { start: '2026-01-01', end: '2026-02-01' });
        assert.deepEqual(clipRange('2026-12-20', '2027-02-01', 2026), { start: '2026-12-20', end: '2026-12-31' });
        assert.equal(clipRange('2025-01-01', '2025-06-01', 2026), null);
    });
    it('satu tanggal menjadi satu hari; akhir sebelum awal menempel ke awal', () => {
        assert.deepEqual(clipRange('2026-03-01', null, 2026), { start: '2026-03-01', end: '2026-03-01' });
        assert.deepEqual(clipRange(null, '2026-03-01', 2026), { start: '2026-03-01', end: '2026-03-01' });
        assert.deepEqual(clipRange('2026-05-10', '2026-05-01', 2026), { start: '2026-05-10', end: '2026-05-10' });
        assert.equal(clipRange(null, null, 2026), null);
    });
});

describe('tampilan dan warna', () => {
    it('memetakan status ke pudar, solid, atau garis miring', () => {
        assert.equal(tampilanStatus('pending'), 'fade');
        assert.equal(tampilanStatus('ongoing'), 'solid');
        assert.equal(tampilanStatus('closed'), 'solid');
        assert.equal(tampilanStatus('skipped'), 'hatch');
        assert.equal(tampilanStatus('aneh'), 'fade');
    });
    it('kode dikenal punya kelas; yang lain jatuh ke lain', () => {
        assert.equal(warnaTahap('pengumuman'), 'pengumuman');
        assert.equal(warnaTahap('penawaran_harga'), 'bidding');
        assert.equal(warnaTahap('prakualifikasi'), 'kualifikasi');
        assert.equal(warnaTahap('tidak-ada'), 'lain');
    });
});

describe('legendItems / barPercents / assembleKalenderRows', () => {
    it('legenda urut urutan minimum dan memakai nama tahap', () => {
        const items = legendItems([
            { tahapan: [{ tahap_kode: 'bidding', tahap_nama: 'Bidding', urutan: 3 }, { tahap_kode: 'pengumuman', tahap_nama: 'Pengumuman', urutan: 1 }] },
            { tahapan: [{ tahap_kode: 'pengumuman', tahap_nama: 'Pengumuman', urutan: 9 }] },
        ]);
        assert.deepEqual(items.map((x) => x.tahap_kode), ['pengumuman', 'bidding']);
        assert.equal(items[0].warna, 'pengumuman');
    });
    it('persen batang dihitung dari sumbu minggu', () => {
        const pct = barPercents('2025-12-29', 371, { start: '2026-01-01', end: '2026-02-01' });
        assert.ok(Math.abs(pct.left - (3 / 371) * 100) < 0.001);
        assert.ok(Math.abs(pct.width - (32 / 371) * 100) < 0.001);
    });
    it('mengurutkan tanggal awal, menaruh yang kosong di bawah, dan memotong limit', () => {
        const out = assembleKalenderRows(
            [
                { paket_id: 'b', paket_kode: 'B', paket_judul: 'Beta', paket_status: 'published', metode_nama: 'Tender' },
                { paket_id: 'a', paket_kode: null, paket_judul: 'Alfa', paket_status: 'berjalan', metode_nama: null },
                { paket_id: 'c', paket_kode: 'C', paket_judul: 'Cahya', paket_status: 'published', metode_nama: 'PL' },
            ],
            [
                { paket_id: 'b', tahap_kode: 'bidding', tahap_nama: 'Bidding', mulai: '2026-04-01', selesai: '2026-04-10', paket_tahap_status: 'pending', urutan: 2 },
                { paket_id: 'b', tahap_kode: 'pengumuman', tahap_nama: 'Pengumuman', mulai: '2026-03-01T00:00:00+07:00', selesai: null, paket_tahap_status: 'closed', urutan: 1 },
                { paket_id: 'a', tahap_kode: 'aanwijzing', tahap_nama: 'Aanwijzing', mulai: null, selesai: null, paket_tahap_status: 'pending', urutan: 1 },
            ],
            2,
        );
        assert.equal(out.total, 3);
        assert.deepEqual(out.rows.map((r) => r.paket_id), ['b', 'c']);
        assert.equal(out.rows[0].tahapan[0].tahap_kode, 'pengumuman');
        assert.equal(out.rows[0].tahapan[0].mulai, '2026-03-01');
        assert.equal(out.rows[0].metode_nama, 'Tender');
        assert.equal(out.rows[1].metode_nama, '');
        assert.equal(out.rows[1].tahapan.length, 0);
    });
});
```

- [ ] **Step 2: Jalankan tes dan pastikan gagal**

Run: `npx tsx --test ../mod/paket-kalender/helpers.test.ts` dari `apps/api`

Expected: FAIL, modul `./helpers.js` tidak ditemukan.

- [ ] **Step 3: Tulis `helpers.ts`**

```ts
/**
 * Aturan murni kalender paket: tahun, minggu Senin, irisan jadwal, urutan baris.
 */

/** Batas baris yang dikirim ke layar. */
export const KALENDER_LIMIT = 200;

/** Pesan validasi untuk pengguna. */
export const KALENDER_MSG = {
    TAHUN: 'Tahun tidak valid. Isi tahun antara 2000 dan 2100.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
} as const;

/** Zona kalender bisnis. */
const TZ = 'Asia/Jakarta';

/** Kelas warna stabil per kode tahap. Kode mirip berbagi kelas. */
const WARNA: Record<string, string> = {
    pengumuman: 'pengumuman',
    aanwijzing: 'aanwijzing',
    kualifikasi: 'kualifikasi',
    prakualifikasi: 'kualifikasi',
    pascakualifikasi: 'kualifikasi',
    bidding: 'bidding',
    penawaran_harga: 'bidding',
    beauty_contest: 'beauty_contest',
    klarifikasi_negosiasi: 'negosiasi',
    negosiasi: 'negosiasi',
    evaluasi: 'evaluasi',
    penetapan_pemenang: 'penetapan',
    masa_sanggah: 'sanggah',
    kontrak: 'kontrak',
    reverse_auction: 'lelang',
};

/** Header paket sebelum disusun. */
export type KalenderPaketIn = {
    paket_id: string;
    paket_kode: string | null;
    paket_judul: string;
    paket_status: string;
    metode_nama: string | null;
};

/** Satu tahap mentah dari query. */
export type KalenderTahapIn = {
    paket_id: string;
    tahap_kode: string;
    tahap_nama: string;
    mulai: unknown;
    selesai: unknown;
    paket_tahap_status: string;
    urutan: number;
};

/** Tahap yang dikirim ke layar, tanggal sudah YYYY-MM-DD. */
export type KalenderTahapOut = {
    tahap_kode: string;
    tahap_nama: string;
    mulai: string | null;
    selesai: string | null;
    paket_tahap_status: string;
    urutan: number;
};

/** Satu baris kalender. */
export type KalenderRow = {
    paket_id: string;
    paket_kode: string;
    paket_judul: string;
    paket_status: string;
    metode_nama: string;
    tahapan: KalenderTahapOut[];
};

/** Tahun 2000–2100; kosong = tahun Jakarta dari `now`. */
export function resolveKalenderTahun(raw: unknown, now: Date = new Date()): number {
    const s = String(raw ?? '').trim();
    const year = s === '' ? Number(toYmd(now)?.slice(0, 4)) : Number(s);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
        throw new Error('INVALID_TAHUN');
    }
    return year;
}

/** Tanggal kalender Jakarta `YYYY-MM-DD`, atau null. String tanpa waktu dipakai apa adanya. */
export function toYmd(v: unknown): string | null {
    if (v == null || v === '') return null;
    if (typeof v === 'string') {
        const s = v.trim();
        const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
        if (plain) return `${plain[1]}-${plain[2]}-${plain[3]}`;
    }
    const d = v instanceof Date ? v : new Date(String(v));
    if (Number.isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}

/** Tambah hari pada tanggal UTC murni (bebas DST). */
function addDays(ymd: string, n: number): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
    dt.setUTCDate(dt.getUTCDate() + n);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

/** Senin pada atau sebelum tanggal. */
function mondayOnOrBefore(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const dow = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1)).getUTCDay();
    const back = dow === 0 ? 6 : dow - 1;
    return addDays(ymd, -back);
}

/** Selisih hari b - a pada tanggal YYYY-MM-DD. */
function diffDays(a: string, b: string): number {
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    const ua = Date.UTC(ay, (am ?? 1) - 1, ad ?? 1);
    const ub = Date.UTC(by, (bm ?? 1) - 1, bd ?? 1);
    return Math.round((ub - ua) / 86_400_000);
}

/** Minggu Senin–Minggu yang beririsan dengan tahun kalender. */
export function buildWeeks(tahun: number): { start: string; end: string }[] {
    const dec31 = `${tahun}-12-31`;
    let cursor = mondayOnOrBefore(`${tahun}-01-01`);
    const out: { start: string; end: string }[] = [];
    while (cursor <= dec31) {
        out.push({ start: cursor, end: addDays(cursor, 6) });
        cursor = addDays(cursor, 7);
    }
    return out;
}

/**
 * Irisan jadwal dengan tahun. Satu sisi kosong = satu hari.
 * Akhir sebelum awal = satu hari pada tanggal mulai.
 */
export function clipRange(mulai: unknown, selesai: unknown, tahun: number): { start: string; end: string } | null {
    const a = toYmd(mulai);
    const b = toYmd(selesai);
    if (!a && !b) return null;
    let start = a ?? b!;
    let end = b ?? a!;
    if (a && b && b < a) {
        start = a;
        end = a;
    }
    const y0 = `${tahun}-01-01`;
    const y1 = `${tahun}-12-31`;
    if (end < y0 || start > y1) return null;
    if (start < y0) start = y0;
    if (end > y1) end = y1;
    return { start, end };
}

/** Kelas ketebalan batang menurut status tahap. Status lain dianggap belum mulai. */
export function tampilanStatus(status: unknown): 'fade' | 'solid' | 'hatch' {
    const s = String(status ?? '').trim().toLowerCase();
    if (s === 'ongoing' || s === 'closed') return 'solid';
    if (s === 'skipped') return 'hatch';
    return 'fade';
}

/** Sufiks kelas warna. Kode tak dikenal → `lain`. */
export function warnaTahap(kode: unknown): string {
    const k = String(kode ?? '').trim().toLowerCase();
    return WARNA[k] ?? 'lain';
}

/** Legenda dari tahap yang muncul, urut `urutan` terkecil. */
export function legendItems(
    rows: { tahapan?: { tahap_kode?: string; tahap_nama?: string; urutan?: number }[] }[],
): { tahap_kode: string; tahap_nama: string; warna: string; urutan: number }[] {
    const map = new Map<string, { tahap_kode: string; tahap_nama: string; warna: string; urutan: number }>();
    for (const row of rows) {
        for (const t of row.tahapan ?? []) {
            const kode = String(t.tahap_kode ?? '').trim();
            if (!kode) continue;
            const urutan = Number(t.urutan ?? 0);
            const prev = map.get(kode);
            if (!prev || urutan < prev.urutan) {
                map.set(kode, {
                    tahap_kode: kode,
                    tahap_nama: String(t.tahap_nama || kode),
                    warna: warnaTahap(kode),
                    urutan,
                });
            }
        }
    }
    return [...map.values()].sort((x, y) => x.urutan - y.urutan || x.tahap_nama.localeCompare(y.tahap_nama, 'id'));
}

/** Posisi batang dalam persen sumbu (hari inklusif). */
export function barPercents(
    axisStart: string,
    axisDays: number,
    seg: { start: string; end: string },
): { left: number; width: number } {
    const days = Math.max(axisDays, 1);
    const leftDays = diffDays(axisStart, seg.start);
    const dur = diffDays(seg.start, seg.end) + 1;
    return { left: (leftDays / days) * 100, width: (dur / days) * 100 };
}

/** Tanggal paling awal pada tahap yang punya mulai atau selesai. */
function earliest(tahapan: KalenderTahapOut[]): string | null {
    let best: string | null = null;
    for (const t of tahapan) {
        const y = t.mulai ?? t.selesai;
        if (!y) continue;
        if (!best || y < best) best = y;
    }
    return best;
}

/** Gabung paket + tahap, urut, lalu potong `limit`. `total` = jumlah sebelum potong. */
export function assembleKalenderRows(
    paket: KalenderPaketIn[],
    tahap: KalenderTahapIn[],
    limit: number = KALENDER_LIMIT,
): { rows: KalenderRow[]; total: number } {
    const byId = new Map<string, KalenderTahapOut[]>();
    for (const t of tahap) {
        const list = byId.get(t.paket_id) ?? [];
        list.push({
            tahap_kode: String(t.tahap_kode ?? ''),
            tahap_nama: String(t.tahap_nama ?? ''),
            mulai: toYmd(t.mulai),
            selesai: toYmd(t.selesai),
            paket_tahap_status: String(t.paket_tahap_status ?? 'pending'),
            urutan: Number(t.urutan ?? 0),
        });
        byId.set(t.paket_id, list);
    }
    const rows: KalenderRow[] = paket.map((p) => {
        const tahapan = (byId.get(p.paket_id) ?? []).slice().sort((a, b) => a.urutan - b.urutan);
        return {
            paket_id: p.paket_id,
            paket_kode: p.paket_kode ?? '',
            paket_judul: p.paket_judul,
            paket_status: p.paket_status,
            metode_nama: p.metode_nama ?? '',
            tahapan,
        };
    });
    rows.sort((a, b) => {
        const ea = earliest(a.tahapan);
        const eb = earliest(b.tahapan);
        if (ea && eb && ea !== eb) return ea < eb ? -1 : 1;
        if (ea && !eb) return -1;
        if (!ea && eb) return 1;
        return a.paket_judul.localeCompare(b.paket_judul, 'id');
    });
    return { rows: rows.slice(0, Math.max(0, limit)), total: rows.length };
}
```

- [ ] **Step 4: Jalankan tes dan pastikan lulus**

Run: `npx tsx --test ../mod/paket-kalender/helpers.test.ts` dari `apps/api`

Expected: PASS, semua `it` hijau. Bila jumlah minggu 2026 bukan 53, perbaiki tes agar mengunci Senin 2025-12-29 dan minggu yang memuat 2026-12-31, lalu samakan `buildWeeks` — jangan longgarkan “beririsan dengan 1 Jan dan 31 Des”.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/paket-kalender/helpers.ts apps/mod/paket-kalender/helpers.test.ts
git commit -m "$(cat <<'EOF'
test(paket-kalender): kunci minggu, irisan tahun, dan urutan baris

EOF
)"
```

Commit hanya bila user meminta commit di sesi ini. Jika tidak, lewati langkah commit dan lanjut.

---

### Task 2: Registrasi SQL

**Files:**
- Create: `docs/database/script/310_insert_paket-kalender_module.sql`

**Interfaces:**
- Consumes: tidak ada
- Produces: `fw_modules.module_id = paket-kalender`, action `data_list` (`data` / `list`, `log = 0`)

- [ ] **Step 1: Tulis skrip**

Isi file persis berikut:

```sql
-- =============================================================================
-- 309 — Registrasi modul paket-kalender (Kalender Pengadaan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Menu: 011;Procurement, sort 22 (setelah Laporan & Rekap)
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/310_insert_paket-kalender_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES (
            'paket-kalender',
            'PaketKalender',
            'Kalender Pengadaan',
            'Jadwal paket yang sudah diumumkan dan sedang berjalan, per minggu.',
            '011;Procurement;ti ti-building/',
            'ti ti-calendar-time',
            1, 1, 'tabpanel', 22, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (
            'paket-kalender', 'data_list', 'data', 'list', 'Daftar kalender paket berjalan', 0, NOW(), NOW()
        )
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'executive', 'admin-sistem']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'paket-kalender', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'paket-kalender'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
```

- [ ] **Step 2: Jangan eksekusi**

Tampilkan target `postgres@127.0.0.1:5432/integra_app` schema `eproc` dan path skrip, lalu berhenti sampai user menjawab ya / jalanin / apply / eksekusi. Jangan menjalankan `run-pg-sql.sh` di langkah yang sama dengan pertanyaan itu.

- [ ] **Step 3: Commit file saja**

```bash
git add docs/database/script/310_insert_paket-kalender_module.sql
git commit -m "$(cat <<'EOF'
feat(paket-kalender): daftarkan modul kalender di menu Procurement

EOF
)"
```

Lewati commit bila user belum meminta.

---

### Task 3: Handler `data_list`

**Files:**
- Create: `apps/mod/paket-kalender/paket-kalender.ts`
- Test: `apps/mod/paket-kalender/helpers.test.ts` (tetap lulus; tidak ada tes DB)

**Interfaces:**
- Consumes: `resolveKalenderTahun`, `assembleKalenderRows`, `KALENDER_LIMIT`, `KALENDER_MSG`, tipe `KalenderPaketIn` / `KalenderTahapIn`
- Produces: `export default` objek `FwNodeModule` dengan `handle`. Kunci `data.list` mengembalikan `listResponse(rows, total, 1, 200)`.

- [ ] **Step 1: Tulis handler**

```ts
/**
 * Handler kalender paket — baca jadwal paket yang sudah diumumkan atau sedang berjalan.
 */
import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assembleKalenderRows,
    KALENDER_LIMIT,
    KALENDER_MSG,
    resolveKalenderTahun,
    type KalenderPaketIn,
    type KalenderTahapIn,
} from './helpers.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi, pesan tanpa nama kolom. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(KALENDER_MSG.TENANT);
    }
}

/** Daftar kalender: filter status + kata kunci, susun di memori, potong 200. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    let tahun: number;
    try {
        tahun = resolveKalenderTahun(params.tahun);
    } catch {
        throw errValidate(KALENDER_MSG.TAHUN);
    }
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();

    let q = knex('paket as p')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where('p.tenant_id', tenantId)
        .whereIn('p.paket_status', ['published', 'berjalan'])
        .select(
            'p.paket_id',
            'p.paket_kode',
            'p.paket_judul',
            'p.paket_status',
            'm.metode_nama',
        );
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);
    const paketRows = (await q) as KalenderPaketIn[];

    const ids = paketRows.map((p) => p.paket_id);
    let tahapRows: KalenderTahapIn[] = [];
    if (ids.length) {
        tahapRows = (await knex('paket_tahap as pt')
            .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'pt.tahap_id')
            .whereIn('pt.paket_id', ids)
            .select(
                'pt.paket_id',
                't.tahap_kode',
                't.tahap_nama',
                'pt.paket_tahap_mulai as mulai',
                'pt.paket_tahap_selesai as selesai',
                'pt.paket_tahap_status',
                'pt.paket_tahap_urutan as urutan',
            )) as KalenderTahapIn[];
    }

    const { rows, total } = assembleKalenderRows(paketRows, tahapRows, KALENDER_LIMIT);
    // Tahun ikut di tiap baris agar layar tidak bergantung pada jam klien untuk sumbu.
    const withYear = rows.map((r) => ({ ...r, tahun }));
    return listResponse(withYear, total, 1, KALENDER_LIMIT);
}

/** Modul Node kalender paket. */
const paketKalenderModule = {
    /** Otorisasi lalu dispatch. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        if (`${option}.${action}` === 'data.list') {
            return dataList(knex, ctx, params ?? {});
        }
        throw new Error(`ERR_ACTION_404: ${actionId}`);
    },
};

export default paketKalenderModule;
```

`tahun` pada tiap baris adalah tambahan agar komponen bisa menggambar sumbu tanpa argumen terpisah. Halaman tetap mengirim `tahun` yang sama di request. Jangan jadikan `tahun` alasan untuk menyaring baris.

- [ ] **Step 2: Tes helper tetap lulus**

Run: `npx tsx --test ../mod/paket-kalender/helpers.test.ts` dari `apps/api`

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add apps/mod/paket-kalender/paket-kalender.ts
git commit -m "$(cat <<'EOF'
feat(paket-kalender): sajikan jadwal paket published dan berjalan

EOF
)"
```

Lewati bila user belum meminta commit.

---

### Task 4: CSS dan komponen Gantt

**Files:**
- Create: `apps/mod/paket-kalender/paket-kalender.css`
- Create: `apps/mod/paket-kalender/components/PaketKalenderGantt.vue`

**Interfaces:**
- Consumes: `buildWeeks`, `clipRange`, `tampilanStatus`, `warnaTahap`, `legendItems`, `barPercents` dari `../helpers.ts`
- Produces: komponen props `items` (larik baris API, tiap baris punya `tahun`). Emit `open` dengan objek baris saat judul diklik.

- [ ] **Step 1: Tulis CSS**

Buat `apps/mod/paket-kalender/paket-kalender.css` dengan isi berikut. Lebar kolom kiri tetap supaya `left` sticky bisa dihitung: No `0`, Paket `2.5rem`, Metode `18.5rem`, Status `26.5rem`.

```css
.module-paket-kalender {
  --drc-primary: var(--p-primary-color, var(--fw-accent, #2563eb));
  --drc-surface: var(--fw-bg2, var(--p-content-background, #fff));
  --drc-page-bg: var(--fw-bg, var(--p-surface-50, #f4f7fe));
  --drc-text: var(--fw-text, var(--p-text-color, #0f172a));
  --drc-text-muted: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
  --drc-border: var(--fw-border, var(--p-content-border-color, #e2e8f0));
  --drc-radius: var(--fw-radius, 0.5rem);
  --drc-danger: var(--p-red-500, #ef4444);
  --pk-cols: 2.5rem 16rem 8rem 7.5rem minmax(20rem, 1fr);
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--drc-text);
  font-size: var(--fw-font-size-md, 0.875rem);
}

.module-paket-kalender .pk-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
}

.module-paket-kalender .pk-page > * { flex: 0 0 auto; }

.module-paket-kalender .pk-crumbs {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
  color: var(--drc-text-muted);
}

.module-paket-kalender .pk-title { margin: 0; font-size: 1.4rem; font-weight: 700; }
.module-paket-kalender .pk-subtitle { margin: 0.15rem 0 0; font-size: 0.85rem; color: var(--drc-text-muted); }

.module-paket-kalender .pk-card {
  background: var(--drc-surface);
  border: 1px solid var(--drc-border);
  border-radius: var(--drc-radius);
  padding: 0.75rem 1rem;
}

.module-paket-kalender .pk-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem;
}

.module-paket-kalender .pk-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.75rem;
  color: var(--drc-text-muted);
}

.module-paket-kalender .pk-field-grow { flex: 1; min-width: 14rem; }
.module-paket-kalender .pk-cap { margin: 0; font-size: 0.8rem; color: var(--drc-text-muted); }

.module-paket-kalender .pk-gantt-scroll { overflow-x: auto; }
.module-paket-kalender .pk-gantt { display: flex; flex-direction: column; font-size: 0.82rem; }

.module-paket-kalender .pk-row {
  display: grid;
  grid-template-columns: var(--pk-cols);
  border-bottom: 1px solid var(--drc-border);
  min-height: 2.7rem;
}

.module-paket-kalender .pk-row--head {
  position: sticky;
  top: 0;
  z-index: 4;
  background: color-mix(in srgb, var(--drc-page-bg) 55%, var(--drc-surface));
  font-weight: 700;
  font-size: 0.75rem;
  color: var(--drc-text-muted);
}

.module-paket-kalender .pk-cell {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.55rem;
  min-width: 0;
  background: var(--drc-surface);
}

.module-paket-kalender .pk-row--head .pk-cell { background: transparent; }

.module-paket-kalender .pk-sticky { position: sticky; z-index: 2; }
.module-paket-kalender .pk-sticky-no { left: 0; justify-content: center; z-index: 3; }
.module-paket-kalender .pk-sticky-paket { left: 2.5rem; }
.module-paket-kalender .pk-sticky-metode { left: 18.5rem; }
.module-paket-kalender .pk-sticky-status { left: 26.5rem; }

.module-paket-kalender .pk-name { flex-direction: column; align-items: flex-start; gap: 0; }
.module-paket-kalender .pk-name small { color: var(--drc-text-muted); }

.module-paket-kalender .pk-link {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--drc-primary);
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-paket-kalender .pk-axis {
  flex-direction: column;
  align-items: stretch;
  padding: 0;
  border-left: 1px solid var(--drc-border);
}

.module-paket-kalender .pk-months,
.module-paket-kalender .pk-weeks { display: grid; }

.module-paket-kalender .pk-months span,
.module-paket-kalender .pk-weeks span {
  padding: 0.2rem 0.15rem;
  border-left: 1px solid var(--drc-border);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
}

.module-paket-kalender .pk-track {
  position: relative;
  padding: 0;
  border-left: 1px solid var(--drc-border);
  background-image: linear-gradient(to right, color-mix(in srgb, var(--drc-border) 70%, transparent) 1px, transparent 1px);
  background-size: calc(100% / var(--pk-weeks, 53)) 100%;
}

.module-paket-kalender .pk-today {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: var(--drc-danger);
  z-index: 2;
  pointer-events: none;
}

.module-paket-kalender .pk-bar {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  height: 1.35rem;
  min-width: 4px;
  border-radius: 0.4rem;
  z-index: 1;
}

.module-paket-kalender .pk-bar.is-fade { opacity: 0.4; }
.module-paket-kalender .pk-bar.is-hatch {
  background-image: repeating-linear-gradient(45deg, transparent, transparent 5px, rgba(255, 255, 255, 0.45) 5px, rgba(255, 255, 255, 0.45) 10px);
}

.module-paket-kalender .pk-bar--pengumuman { background-color: #2563eb; }
.module-paket-kalender .pk-bar--aanwijzing { background-color: #0891b2; }
.module-paket-kalender .pk-bar--kualifikasi { background-color: #4f46e5; }
.module-paket-kalender .pk-bar--bidding { background-color: #d97706; }
.module-paket-kalender .pk-bar--beauty_contest { background-color: #db2777; }
.module-paket-kalender .pk-bar--negosiasi { background-color: #ea580c; }
.module-paket-kalender .pk-bar--evaluasi { background-color: #7c3aed; }
.module-paket-kalender .pk-bar--penetapan { background-color: #16a34a; }
.module-paket-kalender .pk-bar--sanggah { background-color: #e11d48; }
.module-paket-kalender .pk-bar--kontrak { background-color: #0f766e; }
.module-paket-kalender .pk-bar--lelang { background-color: #b91c1c; }
.module-paket-kalender .pk-bar--lain { background-color: #64748b; }

.module-paket-kalender .pk-unset {
  padding: 0 0.6rem;
  font-size: 0.75rem;
  font-style: italic;
  color: var(--drc-text-muted);
}

.module-paket-kalender .pk-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.9rem;
  padding: 0.5rem 0.75rem;
  font-size: 0.75rem;
  color: var(--drc-text-muted);
  border-top: 1px solid var(--drc-border);
}

.module-paket-kalender .pk-legend span { display: inline-flex; align-items: center; gap: 0.35rem; }
.module-paket-kalender .pk-dot { width: 0.8rem; height: 0.8rem; border-radius: 0.2rem; display: inline-block; }
.module-paket-kalender .pk-dot--today { width: 2px; height: 0.9rem; border-radius: 0; background: var(--drc-danger); }
```

- [ ] **Step 2: Tulis `PaketKalenderGantt.vue`**

```vue
<script setup>
/**
 * Gantt satu paket per baris. Sumbu minggu dihitung dari tahun pada baris pertama.
 */
import { computed } from 'vue';
import { useUtils } from '@/composables/useUtils';
import { STATUS_LABEL } from '../../_shared/eproc-paket/paketStatus.js';
import {
  barPercents,
  buildWeeks,
  clipRange,
  legendItems,
  tampilanStatus,
  warnaTahap,
} from '../helpers.ts';

const props = defineProps({
  /** Baris API, masing-masing membawa `tahun` dan `tahapan`. */
  items: { type: Array, default: () => [] },
});

const emit = defineEmits(['open']);

// Formatter tanggal bersama.
const { formatDate } = useUtils();

/** Label status tahap untuk tooltip. */
const TAHAP_LABEL = {
  pending: 'Menunggu',
  ongoing: 'Berjalan',
  closed: 'Selesai',
  skipped: 'Dilewati',
};

/** Tahun sumbu dari data; kosong bila belum ada baris. */
const tahun = computed(() => Number(props.items?.[0]?.tahun) || null);

/** Kolom minggu Senin–Minggu. */
const weeks = computed(() => (tahun.value ? buildWeeks(tahun.value) : []));

/** Awal sumbu, akhir sumbu, dan jumlah hari inklusif. */
const axis = computed(() => {
  const w = weeks.value;
  if (!w.length) return null;
  const start = w[0].start;
  const end = w[w.length - 1].end;
  const [ay, am, ad] = start.split('-').map(Number);
  const [by, bm, bd] = end.split('-').map(Number);
  const days = Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000) + 1;
  return { start, end, days };
});

/** Date lokal dari YYYY-MM-DD, tanpa geser zona. */
function parseYmdLocal(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Kelompok bulan menurut tanggal Senin. */
const months = computed(() => {
  const out = [];
  for (const w of weeks.value) {
    const key = w.start.slice(0, 7);
    const last = out[out.length - 1];
    const label = formatDate(parseYmdLocal(w.start), 'DM3Y').replace(/^\d+\s/, '');
    if (last && last.key === key) last.span += 1;
    else out.push({ key, span: 1, label });
  }
  return out;
});

/** Label minggu tanpa tahun, mis. `6 Jan`. */
function weekLabel(start) {
  return formatDate(parseYmdLocal(start), 'DM3Y').replace(/\s+\d{4}$/, '');
}

/** Tanggal rencana untuk tooltip. */
function tglRencana(v) {
  if (!v) return '—';
  return formatDate(parseYmdLocal(v), 'DM3Y');
}

/** Posisi garis hari ini dalam persen; null di luar sumbu. */
const todayPct = computed(() => {
  if (!axis.value) return null;
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  if (ymd < axis.value.start || ymd > axis.value.end) return null;
  const [ay, am, ad] = axis.value.start.split('-').map(Number);
  const [by, bm, bd] = ymd.split('-').map(Number);
  const idx = Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
  return ((idx + 0.5) / axis.value.days) * 100;
});

/** Lebar minimum agar kolom minggu terbaca. */
const minWidthPx = computed(() => 560 + weeks.value.length * 36);

/** Baris siap gambar. */
const rows = computed(() =>
  (props.items ?? []).map((item, i) => {
    const segs = [];
    for (const t of item.tahapan ?? []) {
      const clip = tahun.value ? clipRange(t.mulai, t.selesai, tahun.value) : null;
      if (!clip || !axis.value) continue;
      const pos = barPercents(axis.value.start, axis.value.days, clip);
      const status = String(t.paket_tahap_status || 'pending');
      segs.push({
        key: `${item.paket_id}-${t.urutan}-${t.tahap_kode}`,
        title: `${t.tahap_nama}: ${tglRencana(t.mulai)} – ${tglRencana(t.selesai)} • ${TAHAP_LABEL[status] ?? 'Menunggu'}`,
        warna: warnaTahap(t.tahap_kode),
        tampilan: tampilanStatus(status),
        style: { left: `${pos.left}%`, width: `${pos.width}%` },
      });
    }
    return {
      key: item.paket_id ?? i,
      no: i + 1,
      item,
      judul: item.paket_judul || '—',
      kode: item.paket_kode || '',
      metode: item.metode_nama || '—',
      status: STATUS_LABEL[item.paket_status] || item.paket_status || '—',
      segs,
    };
  }),
);

/** Titik legenda tahap yang muncul. */
const legend = computed(() => legendItems(props.items ?? []));

/** Buka detail paket. */
function onOpen(item) {
  emit('open', item);
}
</script>

<template>
  <div class="pk-gantt-scroll">
    <div
      class="pk-gantt"
      :style="{ minWidth: `${minWidthPx}px`, '--pk-weeks': Math.max(weeks.length, 1) }"
      role="table"
      aria-label="Kalender jadwal pengadaan"
    >
      <div class="pk-row pk-row--head" role="row">
        <div class="pk-cell pk-sticky pk-sticky-no" role="columnheader">No</div>
        <div class="pk-cell pk-sticky pk-sticky-paket" role="columnheader">Paket</div>
        <div class="pk-cell pk-sticky pk-sticky-metode" role="columnheader">Metode</div>
        <div class="pk-cell pk-sticky pk-sticky-status" role="columnheader">Status</div>
        <div class="pk-cell pk-axis" role="columnheader">
          <div class="pk-months" :style="{ gridTemplateColumns: `repeat(${weeks.length}, 1fr)` }">
            <span v-for="m in months" :key="m.key" :style="{ gridColumn: `span ${m.span}` }">{{ m.label }}</span>
          </div>
          <div class="pk-weeks" :style="{ gridTemplateColumns: `repeat(${weeks.length}, 1fr)` }">
            <span v-for="w in weeks" :key="w.start">{{ weekLabel(w.start) }}</span>
          </div>
        </div>
      </div>

      <div v-for="r in rows" :key="r.key" class="pk-row" role="row">
        <div class="pk-cell pk-sticky pk-sticky-no" role="cell">{{ r.no }}</div>
        <div class="pk-cell pk-sticky pk-sticky-paket pk-name" role="cell">
          <button type="button" class="pk-link" @click="onOpen(r.item)">{{ r.judul }}</button>
          <small v-if="r.kode">{{ r.kode }}</small>
        </div>
        <div class="pk-cell pk-sticky pk-sticky-metode" role="cell">{{ r.metode }}</div>
        <div class="pk-cell pk-sticky pk-sticky-status" role="cell">{{ r.status }}</div>
        <div class="pk-cell pk-track" role="cell">
          <span v-if="todayPct !== null" class="pk-today" :style="{ left: `${todayPct}%` }" aria-hidden="true"></span>
          <div
            v-for="s in r.segs"
            :key="s.key"
            class="pk-bar"
            :class="[`pk-bar--${s.warna}`, `is-${s.tampilan}`]"
            :style="s.style"
            :title="s.title"
          ></div>
          <span v-if="!r.segs.length" class="pk-unset">Jadwal belum diisi</span>
        </div>
      </div>

      <div class="pk-legend" aria-label="Keterangan warna">
        <span v-for="l in legend" :key="l.tahap_kode"><i class="pk-dot" :class="`pk-bar--${l.warna}`"></i>{{ l.tahap_nama }}</span>
        <span v-if="todayPct !== null"><i class="pk-dot pk-dot--today"></i>Hari ini</span>
        <span>Pudar = belum mulai</span>
      </div>
    </div>
  </div>
</template>
```

Tooltip memakai tanggal rencana asli (`mulai` / `selesai`), bukan irisan. Batang yang seluruhnya di luar tahun tidak digambar.

- [ ] **Step 3: Cek impor**

Pastikan `paketStatus.js` mengekspor `STATUS_LABEL` (sudah ada di `apps/mod/_shared/eproc-paket/paketStatus.js`). Jangan menyalin peta label ke modul ini.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/paket-kalender/paket-kalender.css apps/mod/paket-kalender/components/PaketKalenderGantt.vue
git commit -m "$(cat <<'EOF'
feat(paket-kalender): gambar jadwal satu garis per paket

EOF
)"
```

Lewati bila user belum meminta commit.

---

### Task 5: Halaman modul

**Files:**
- Create: `apps/mod/paket-kalender/paket-kalender.vue`

**Interfaces:**
- Consumes: `PaketKalenderGantt`, `useProcReqView`, `useApi().module`, `useUtils().formatUserFacingError`, `useAuthStore`
- Produces: layar yang memanggil `module('paket-kalender', 'data', 'list', { tahun, keyword })`

- [ ] **Step 1: Tulis `paket-kalender.vue`**

```vue
<script setup>
/**
 * Kalender pengadaan — daftar paket published/berjalan dalam Gantt tahunan.
 */
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqView } from '@/composables/useProcReqView';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import PaketKalenderGantt from './components/PaketKalenderGantt.vue';
import './paket-kalender.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-kalender';

// Dispatcher, izin, formatter, sesi menu.
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openProcReqView } = useProcReqView(MODULE_ID);

/** Cari modul di pohon menu boot. */
function findAuthModuleById(nodes, moduleId) {
  for (const n of nodes ?? []) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === moduleId) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules untuk judul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kalender Pengadaan');
/** Subjudul dari description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Segmen nama menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Tahun yang dipilih. */
const tahun = ref(new Date().getFullYear());
/** Opsi pemilih tahun, dua tahun ke belakang sampai dua tahun ke depan. */
const tahunOptions = computed(() => {
  const y = new Date().getFullYear();
  return [y - 2, y - 1, y, y + 1, y + 2].map((n) => ({ label: String(n), value: n }));
});
/** Kata kunci yang sedang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah diterapkan. */
const appliedKeyword = ref('');
/** Baris chart. */
const rows = ref([]);
/** Jumlah paket yang lolos filter, sebelum potong 200. */
const total = ref(0);
/** Sedang memuat. */
const loading = ref(false);
/** Galat muat halaman. */
const pageError = ref('');

/** Muat daftar kalender. */
async function loadRows() {
  pageError.value = '';
  if (!can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat kalender pengadaan.';
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(MODULE_ID, 'data', 'list', {
      tahun: tahun.value,
      keyword: appliedKeyword.value,
    });
    const data = res.result;
    rows.value = Array.isArray(data) ? data : (data?.result ?? []);
    total.value = Number(res.total ?? rows.value.length);
  } catch (e) {
    rows.value = [];
    total.value = 0;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan kata kunci lalu muat. */
function applySearch() {
  appliedKeyword.value = keyword.value.trim();
  void loadRows();
}

/** Kosongkan kata kunci dan muat ulang. */
function clearSearch() {
  keyword.value = '';
  appliedKeyword.value = '';
  void loadRows();
}

/** Buka detail. paket_id sama dengan proc_req_id. */
function openDetail(row) {
  openProcReqView({
    proc_req_id: row?.paket_id,
    proc_req_judul: row?.paket_judul,
    proc_req_nomor: row?.paket_kode,
  });
}

onMounted(loadRows);
</script>

<template>
  <div class="module-paket-kalender">
    <div class="pk-page">
      <AppPageAlert v-if="pageError" :message="pageError" />

      <nav class="pk-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="pk-crumbs-sep">/</span>
        <strong>{{ moduleTitle }}</strong>
      </nav>

      <header class="pk-head">
        <div>
          <h1 class="pk-title">{{ moduleTitle }}</h1>
          <p v-if="moduleSubtitle" class="pk-subtitle">{{ moduleSubtitle }}</p>
        </div>
      </header>

      <div class="pk-card pk-filters">
        <label class="pk-field">
          <span>Tahun</span>
          <Select v-model="tahun" :options="tahunOptions" option-label="label" option-value="value" size="small" @change="loadRows" />
        </label>
        <label class="pk-field pk-field-grow">
          <span>Cari</span>
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              v-model="keyword"
              size="small"
              placeholder="Judul atau kode paket"
              @keyup.enter="applySearch"
            />
          </IconField>
        </label>
        <Button v-if="appliedKeyword" label="Hapus" severity="secondary" text size="small" @click="clearSearch" />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" :loading="loading" @click="loadRows" />
      </div>

      <p v-if="total > rows.length" class="pk-cap">Menampilkan {{ rows.length }} dari {{ total }} paket.</p>

      <div class="pk-card">
        <p v-if="loading" class="pk-unset">Memuat kalender…</p>
        <p v-else-if="!rows.length && !pageError" class="pk-unset">Belum ada paket yang diumumkan atau sedang berjalan.</p>
        <PaketKalenderGantt v-else :items="rows" @open="openDetail" />
      </div>
    </div>
  </div>
</template>
```

- [ ] **Step 2: Pakai kelas yang sudah ada**

Kelas filter dan tautan sudah ditulis di `paket-kalender.css` pada Task 4: `pk-filters`, `pk-field`, `pk-field-grow`, `pk-link`, `pk-name`, `pk-cap`, `pk-unset`. Jangan menambah kelas baru untuk elemen yang sama.

- [ ] **Step 3: Isolasi**

Run dari root:

```bash
npm run verify:module-isolation
```

Expected: lulus. Tidak ada `module('procurement-paket-view'` dan tidak ada impor dari folder modul lain. Impor `_shared/eproc-paket/paketStatus.js` dan `@/composables/useProcReqView` boleh.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/paket-kalender/paket-kalender.vue apps/mod/paket-kalender/paket-kalender.css
git commit -m "$(cat <<'EOF'
feat(paket-kalender): tampilkan kalender tahunan di menu Procurement

EOF
)"
```

Lewati bila user belum meminta commit.

---

### Task 6: SPEC, changelog, dan glob tes

**Files:**
- Create: `docs/modules/paket-kalender/SPEC.md`
- Create: `docs/modules/paket-kalender/CHANGELOG.md`
- Modify: `apps/api/package.json` (script `test`, tambah glob)

**Interfaces:**
- Consumes: perilaku Task 1–5
- Produces: dokumentasi modul dan tes yang ikut `npm run test`

- [ ] **Step 1: Tulis SPEC**

`docs/modules/paket-kalender/SPEC.md` mengikuti template skill `eproc-module-spec`, dengan isi:

- Tujuan: melihat jadwal paket yang sudah diumumkan dan sedang berjalan dalam satu tahun, satu garis per paket.
- Flow: buka menu → filter tahun/kata kunci → chart → klik judul → `procurement-paket-view`.
- Status paket yang tampil: `published`, `berjalan`. Status tahap hanya mempengaruhi pudar/solid/garis miring.
- Aktor: `developer`, `tim-pengadaan`, `executive`, `admin-sistem` (baca).
- Requirement: desain `docs/superpowers/specs/2026-10-25-paket-kalender-design.md` (bukan kode FSD baru).
- Tabel ditulis: tidak ada. Dibaca: `paket`, `paket_tahap`, `md_tahap`, `md_metode`.
- Hubungan: `procurement-paket-view` dibuka lewat `useProcReqView`, bukan `module()`.
- Action proxy: tidak ada.
- Action: `data_list` / `data` / `list` / daftar kalender / empat grup di atas / `log=0`.
- Notifikasi: tidak ada.
- `_shared`: `eprocTenant`, `eprocMdHelpers`, `fwModuleHelpers`, `fwUserFacingErrors`, `eproc-paket/paketStatus.js`.
- Bukan tanggung jawab: ubah jadwal, status lain, ekspor, filter metode/unit, mengubah `TahapGantt`.
- Catat pengecualian UI: halaman ini chart, bukan DataTable lazy rule 25.

- [ ] **Step 2: Tulis CHANGELOG**

```md
# Changelog: paket-kalender

## 2026-10-25

### Added

- Modul Kalender Pengadaan: Gantt tahunan, kolom minggu, satu garis warna per tahap untuk paket yang diumumkan atau sedang berjalan.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
```

- [ ] **Step 3: Daftarkan tes**

Pada script `test` di `apps/api/package.json`, sisipkan `'../mod/paket-kalender/*.test.ts'` di dalam daftar `tsx --test`, sebelum akhir string.

- [ ] **Step 4: Jalankan tes modul**

Run dari `apps/api`:

```bash
npx tsx --test ../mod/paket-kalender/helpers.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs/modules/paket-kalender/SPEC.md docs/modules/paket-kalender/CHANGELOG.md apps/api/package.json docs/superpowers/specs/2026-10-25-paket-kalender-design.md docs/superpowers/plans/2026-10-25-paket-kalender.md
git commit -m "$(cat <<'EOF'
docs(paket-kalender): catat spesifikasi kalender pengadaan

EOF
)"
```

Lewati bila user belum meminta commit.

---

### Task 7: Terapkan skrip setelah konfirmasi

**Files:**
- Tidak mengubah kode. Menjalankan `docs/database/script/310_insert_paket-kalender_module.sql` hanya setelah user mengiyakan.

- [ ] **Step 1: Minta konfirmasi**

Sebut target `postgres@127.0.0.1:5432/integra_app` schema `eproc` dan skrip `docs/database/script/310_insert_paket-kalender_module.sql`. Tunggu jawaban.

- [ ] **Step 2: Eksekusi bila diiyakan**

```bash
./script/run-pg-sql.sh docs/database/script/310_insert_paket-kalender_module.sql
```

Expected: NOTICE tanpa exception. Ingatkan login ulang agar menu Kalender Pengadaan muncul di bawah Laporan & Rekap.

- [ ] **Step 3: Cek menu (baca saja)**

```sql
SELECT module_id, name, sort_order, onmenu
FROM eproc.fw_modules
WHERE module_id IN ('laporan', 'paket-kalender');
```

Expected: `laporan` sort 21, `paket-kalender` sort 22, keduanya `onmenu = 1`.
