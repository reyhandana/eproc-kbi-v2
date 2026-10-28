# Dashboard Home Pengadaan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ganti isi modul `dashboard` menjadi beranda PIC tim pengadaan mengikuti pola `vendor-dashboard`, tanpa menggabungkan analitik `dashboard-procurement`.

**Architecture:** Helper murni diuji dulu (TDD). Dummy dan live mengembalikan `ProcurementHomeSummary` yang sama. Vue hanya `module('dashboard', …)`; navigasi ke paket/approval lewat `openModule` / `useProcurementProcess`. RBAC + first-load lewat skrip `378` (eksekusi hanya setelah konfirmasi user).

**Tech Stack:** Vue 3, PrimeVue, Knex, Node test runner (`tsx --test`), modul `apps/mod/dashboard/`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-27-dashboard-home-pengadaan-design.md`
- Isolasi: Vue hanya `module('dashboard', …)` — jangan impor `apps/mod/dashboard-procurement/`
- Live/dummy: bentuk field identik — rule `13-dashboard-data-source`
- Tanpa switch demo di UI (seperti `vendor-dashboard`)
- Komentar satu baris di atas fungsi/state baru — `01-core` § komentar
- Skrip SQL boleh ditulis; **jangan dieksekusi** sampai user konfirmasi target + nama skrip
- Commit hanya jika user meminta
- Jangan ubah `DEFAULT_HOME_MODULE_ID` di `fwStartupModule.js`

## File map

| File | Peran |
|------|--------|
| `apps/mod/dashboard/helpers.ts` | Tenggat, segera, HPS ringkas, beban kerja, label status, deep-link approval |
| `apps/mod/dashboard/helpers.test.ts` | Tes helper + bentuk dummy |
| `apps/mod/dashboard/dashboardDummy.ts` | Tipe `ProcurementHomeSummary` + data demo |
| `apps/mod/dashboard/dashboardSource.ts` | Resolver live/dummy (sudah ada; jangan force demo di UI) |
| `apps/mod/dashboard/dashboardService.ts` | Facade `getProcurementHomeSummary` |
| `apps/mod/dashboard/dashboardServiceLive.ts` | Agregat own-data PIC + pending WME |
| `apps/mod/dashboard/dashboard.ts` | Dispatch `data.list` / `stats.summary` |
| `apps/mod/dashboard/dashboard.vue` | Orkestrator |
| `apps/mod/dashboard/components/DashboardHomeView.vue` | Presentasi (pola `VendorDashboardView`) |
| `apps/mod/dashboard/dashboard.css` | Token `--dh-*` dari `--dv-*` vendor |
| `docs/database/script/378_dashboard_home_pengadaan_rbac.sql` | Action, grant sempit, first-load |
| `docs/modules/dashboard/SPEC.md` | Spec modul |
| `docs/modules/dashboard/CHANGELOG.md` | Entri 2026-10-27 |

Dihapus setelah UI baru jalan: `CustomerHeatmap.vue`, `ContentFeedThumb.vue`, `dashboardLeaflet.js`, `dashboardContent.js`, `dashboardWelcomeData.ts`, `dashboardModel.ts`.

---

### Task 1: Helper murni (TDD)

**Files:**
- Create: `apps/mod/dashboard/helpers.ts`
- Create: `apps/mod/dashboard/helpers.test.ts`

**Interfaces:**
- Produces:
  - `toIsoDay(value)` → `YYYY-MM-DD | null`
  - `resolveTenggat({ tahapSelesai, paketSelesai })` → `{ tenggat: string | null; sumber: 'tahap' | 'paket' | null }`
  - `hariRelatif(tenggat, today)` → label Indonesia
  - `isPerluTindakan(tenggat, today)` → `tenggat != null && tenggat <= today`
  - `isSegera(tenggat, today)` → tenggat ada dan selisih hari 0…7
  - `formatNilaiHpsRingkas(value)` → `Rp12,4 M` / `Rp3,45 Jt` / `Rp0`
  - `bebanKerjaSections(counts)` → 4 ember + persen tiap ember
  - `bebanKerjaAktifPercent(aktif, perluTindakan)` → persen aktif yang bukan perlu tindakan
  - `labelPaketStatus(status)` / `severityPaketStatus(status)`
  - `deepLinkForTipeDokumen(tipe)` / `labelTipeDokumen(tipe)`
  - `STATUS_AKTIF` / `STATUS_SELESAI` / ember status

- [ ] **Step 1: Tulis tes gagal**

```typescript
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    deepLinkForTipeDokumen,
    formatNilaiHpsRingkas,
    hariRelatif,
    isPerluTindakan,
    isSegera,
    labelPaketStatus,
    resolveTenggat,
    severityPaketStatus,
} from './helpers.js';

describe('resolveTenggat', () => {
    it('mengutamakan tahap ongoing', () => {
        const r = resolveTenggat({ tahapSelesai: '2026-10-19', paketSelesai: '2026-12-01' });
        assert.equal(r.tenggat, '2026-10-19');
        assert.equal(r.sumber, 'tahap');
    });
    it('fallback ke tanggal paket', () => {
        const r = resolveTenggat({ tahapSelesai: null, paketSelesai: '2026-12-01T00:00:00.000Z' });
        assert.equal(r.tenggat, '2026-12-01');
        assert.equal(r.sumber, 'paket');
    });
    it('null bila keduanya kosong', () => {
        const r = resolveTenggat({ tahapSelesai: null, paketSelesai: null });
        assert.equal(r.tenggat, null);
        assert.equal(r.sumber, null);
    });
});

describe('hariRelatif / isPerluTindakan / isSegera', () => {
    it('label dan flag tenggat', () => {
        assert.equal(hariRelatif('2026-10-27', '2026-10-27'), 'Hari ini');
        assert.equal(hariRelatif('2026-10-20', '2026-10-27'), '7 hari lewat');
        assert.equal(hariRelatif('2026-10-28', '2026-10-27'), 'Besok');
        assert.equal(hariRelatif('2026-10-30', '2026-10-27'), 'Dalam 3 hari');
        assert.equal(hariRelatif(null, '2026-10-27'), '—');
        assert.equal(isPerluTindakan('2026-10-27', '2026-10-27'), true);
        assert.equal(isPerluTindakan('2026-10-28', '2026-10-27'), false);
        assert.equal(isPerluTindakan(null, '2026-10-27'), false);
        assert.equal(isSegera('2026-10-27', '2026-10-27'), true);
        assert.equal(isSegera('2026-11-03', '2026-10-27'), true);
        assert.equal(isSegera('2026-11-04', '2026-10-27'), false);
        assert.equal(isSegera(null, '2026-10-27'), false);
    });
});

describe('formatNilaiHpsRingkas', () => {
    it('memformat M / Jt / nol', () => {
        assert.equal(formatNilaiHpsRingkas(12_400_000_000), 'Rp12,4 M');
        assert.equal(formatNilaiHpsRingkas(3_450_000), 'Rp3,45 Jt');
        assert.equal(formatNilaiHpsRingkas(0), 'Rp0');
    });
});

describe('bebanKerja', () => {
    it('pecahan 4 ember dan persen aktif sehat', () => {
        const sections = bebanKerjaSections({ draft_siap: 2, berjalan: 3, evaluasi: 1, selesai_tahun: 4 });
        assert.equal(sections.length, 4);
        assert.equal(sections[0].key, 'draft_siap');
        assert.equal(sections[0].count, 2);
        assert.equal(sections[0].percent, 20);
        assert.equal(bebanKerjaAktifPercent(5, 2), 60);
        assert.equal(bebanKerjaAktifPercent(0, 0), 0);
    });
});

describe('label status dan deep-link', () => {
    it('label paket dan approval', () => {
        assert.equal(labelPaketStatus('berjalan'), 'Berjalan');
        assert.equal(severityPaketStatus('selesai'), 'success');
        assert.equal(severityPaketStatus('dibatalkan'), 'danger');
        assert.equal(deepLinkForTipeDokumen('request'), '/m/request');
        assert.equal(deepLinkForTipeDokumen('plan'), '/m/plan');
        assert.equal(deepLinkForTipeDokumen('unknown-x'), '/m/inbox');
    });
});
```

- [ ] **Step 2: Jalankan tes — harus gagal**

Run: `cd apps/api && npx tsx --test '../mod/dashboard/helpers.test.ts'`  
Expected: FAIL (modul `./helpers.js` belum ada)

- [ ] **Step 3: Implementasi helper**

Buat `apps/mod/dashboard/helpers.ts`:

```typescript
/** Status paket yang dihitung sebagai PIC aktif. */
export const STATUS_AKTIF = ['draft', 'dikembalikan', 'pending', 'ditolak', 'disetujui', 'published', 'berjalan', 'evaluasi'] as const;

/** Ember Draft/siap (belum diumumkan). */
const EMBER_DRAFT_SIAP = ['draft', 'dikembalikan', 'pending', 'ditolak', 'disetujui'] as const;

/** Ember berjalan (sudah diumumkan, belum evaluasi). */
const EMBER_BERJALAN = ['published', 'berjalan'] as const;

/** Normalisasi Date atau string ISO ke tanggal kalender UTC `YYYY-MM-DD`. */
export function toIsoDay(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        const y = value.getUTCFullYear();
        const m = String(value.getUTCMonth() + 1).padStart(2, '0');
        const d = String(value.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    const s = String(value).trim();
    const head = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (head) return `${head[1]}-${head[2]}-${head[3]}`;
    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return null;
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Tenggat aktif: tanggal selesai tahap ongoing, fallback tanggal selesai paket. */
export function resolveTenggat(input: {
    tahapSelesai: unknown;
    paketSelesai: unknown;
}): { tenggat: string | null; sumber: 'tahap' | 'paket' | null } {
    const tahap = toIsoDay(input.tahapSelesai);
    if (tahap) return { tenggat: tahap, sumber: 'tahap' };
    const paket = toIsoDay(input.paketSelesai);
    if (paket) return { tenggat: paket, sumber: 'paket' };
    return { tenggat: null, sumber: null };
}

/** Milidetik UTC tengah malam untuk string `YYYY-MM-DD`. */
function utcMidnightMs(isoDay: string): number {
    const [y, mo, d] = isoDay.split('-').map(Number);
    return Date.UTC(y, mo - 1, d);
}

/** Label relatif tenggat terhadap hari acuan (UTC midnight). */
export function hariRelatif(tenggat: string | null, today: string): string {
    if (!tenggat) return '—';
    const diff = Math.round((utcMidnightMs(tenggat) - utcMidnightMs(today)) / 86400000);
    if (diff === 0) return 'Hari ini';
    if (diff === 1) return 'Besok';
    if (diff > 1) return `Dalam ${diff} hari`;
    return `${Math.abs(diff)} hari lewat`;
}

/** True bila tenggat terisi dan sudah jatuh tempo atau jatuh tempo hari ini. */
export function isPerluTindakan(tenggat: string | null, today: string): boolean {
    if (!tenggat) return false;
    return tenggat <= today;
}

/** True bila tenggat ada dan selisih hari 0…7 (termasuk hari ini). */
export function isSegera(tenggat: string | null, today: string): boolean {
    if (!tenggat) return false;
    const diff = Math.round((utcMidnightMs(tenggat) - utcMidnightMs(today)) / 86400000);
    return diff >= 0 && diff <= 7;
}

/** Format nominal ringkas untuk kartu KPI. */
export function formatNilaiHpsRingkas(value: number): string {
    if (!value) return 'Rp0';
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) {
        const n = (value / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
        return `Rp${n} M`;
    }
    if (abs >= 1_000_000) {
        const n = (value / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
        return `Rp${n} Jt`;
    }
    return `Rp${Math.round(value).toLocaleString('id-ID')}`;
}

/** Satu ember beban kerja PIC. */
export type BebanKerjaSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Pecahan 4 ember; persen = count / jumlah keempat ember. */
export function bebanKerjaSections(counts: {
    draft_siap: number;
    berjalan: number;
    evaluasi: number;
    selesai_tahun: number;
}): BebanKerjaSection[] {
    const total = counts.draft_siap + counts.berjalan + counts.evaluasi + counts.selesai_tahun;
    const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100));
    return [
        { key: 'draft_siap', title: 'Draft / siap', percent: pct(counts.draft_siap), complete: counts.draft_siap === 0, count: counts.draft_siap },
        { key: 'berjalan', title: 'Berjalan', percent: pct(counts.berjalan), complete: counts.berjalan === 0, count: counts.berjalan },
        { key: 'evaluasi', title: 'Evaluasi', percent: pct(counts.evaluasi), complete: counts.evaluasi === 0, count: counts.evaluasi },
        { key: 'selesai_tahun', title: 'Selesai tahun ini', percent: pct(counts.selesai_tahun), complete: counts.selesai_tahun === 0, count: counts.selesai_tahun },
    ];
}

/** Persen paket PIC aktif yang bukan perlu tindakan. */
export function bebanKerjaAktifPercent(aktif: number, perluTindakan: number): number {
    if (aktif <= 0) return 0;
    const sehat = Math.max(0, aktif - perluTindakan);
    return Math.round((sehat / aktif) * 100);
}

/** Ember status untuk hitungan live. */
export function emberStatusPaket(status: string): 'draft_siap' | 'berjalan' | 'evaluasi' | null {
    if ((EMBER_DRAFT_SIAP as readonly string[]).includes(status)) return 'draft_siap';
    if ((EMBER_BERJALAN as readonly string[]).includes(status)) return 'berjalan';
    if (status === 'evaluasi') return 'evaluasi';
    return null;
}

const STATUS_LABEL: Record<string, string> = {
    draft: 'Draft',
    dikembalikan: 'Revisi',
    pending: 'Proses Persetujuan',
    ditolak: 'Ditolak',
    disetujui: 'Disetujui',
    published: 'Diumumkan',
    berjalan: 'Berjalan',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    dibatalkan: 'Dibatalkan',
    tender_ulang: 'Tender Ulang',
};

/** Label status paket untuk pengguna. */
export function labelPaketStatus(status: string): string {
    return STATUS_LABEL[status] ?? status ?? '—';
}

/** Severity Tag PrimeVue untuk status paket. */
export function severityPaketStatus(
    status: string,
): 'success' | 'info' | 'warn' | 'secondary' | 'danger' {
    if (status === 'selesai' || status === 'disetujui') return 'success';
    if (status === 'published') return 'info';
    if (status === 'berjalan' || status === 'evaluasi' || status === 'pending') return 'warn';
    if (status === 'dibatalkan' || status === 'ditolak' || status === 'dikembalikan') return 'danger';
    return 'secondary';
}

const TIPE_TO_MODULE: Record<string, string> = {
    request: 'request',
    plan: 'plan',
    bast: 'contract-bast',
    kontrak: 'contract-closure',
    po_spk: 'contract-closure',
    agreement: 'contract-closure',
    evaluasi: 'evaluasi',
    penetapan: 'penetapan',
    vendor_blacklist: 'vendor',
    blacklist: 'vendor',
    vendor: 'vendor',
    paket: 'paket',
};

/** Path deep-link modul FW dari tipe dokumen approval. */
export function deepLinkForTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim().toLowerCase();
    return `/m/${TIPE_TO_MODULE[key] ?? 'inbox'}`;
}

/** Label tampilan tipe dokumen. */
export function labelTipeDokumen(tipe: string): string {
    const key = String(tipe ?? '').trim();
    if (!key) return 'Dokumen';
    return key.replace(/_/g, ' ');
}

/** Ambil module_id dari path `/m/{id}`. */
export function moduleIdFromDeepLink(deepLink: string): string {
    const m = String(deepLink ?? '').trim().match(/^\/m\/([^/?#]+)/);
    return m?.[1] ?? 'inbox';
}
```

- [ ] **Step 4: Jalankan tes — harus lulus**

Run: `cd apps/api && npx tsx --test '../mod/dashboard/helpers.test.ts'`  
Expected: PASS

- [ ] **Step 5: Commit hanya jika user meminta**

---

### Task 2: Tipe + dummy + tes bentuk payload

**Files:**
- Create/replace: `apps/mod/dashboard/dashboardDummy.ts`
- Modify: `apps/mod/dashboard/helpers.test.ts`

**Interfaces:**
- Consumes: helper labels (opsional di dummy, nilai sudah jadi)
- Produces: `ProcurementHomeSummary`, `getProcurementHomeSummaryDummy(params)`

- [ ] **Step 1: Tulis tes bentuk field wajib**

Tambah di `helpers.test.ts`:

```typescript
import { getProcurementHomeSummaryDummy } from './dashboardDummy.js';

describe('dummy payload', () => {
    it('memuat field wajib ProcurementHomeSummary', () => {
        const s = getProcurementHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(s.data_source, 'dummy');
        assert.ok(s.profile.display_name);
        assert.equal(typeof s.stats.paket_pic, 'number');
        assert.equal(typeof s.stats.nilai_hps_label, 'string');
        assert.equal(s.beban_kerja.sections.length, 4);
        assert.ok(Array.isArray(s.perlu_tindakan));
        assert.ok(Array.isArray(s.paket_prioritas));
        assert.ok(s.paket_prioritas.length <= 8);
        assert.ok(s.antrian_approval.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});
```

- [ ] **Step 2: Jalankan tes — harus gagal** (export dummy belum ada)

- [ ] **Step 3: Tulis `dashboardDummy.ts`**

Ganti seluruh file lama (customer/order) dengan:

```typescript
/** Satu ember beban kerja PIC. */
export type HomeBebanSection = {
    key: string;
    title: string;
    percent: number;
    complete: boolean;
    count: number;
};

/** Satu baris perlu tindakan. */
export type HomeAction = {
    key: string;
    title: string;
    desc: string;
    badge: string;
    severity: 'danger' | 'warn' | 'info';
    module_id?: string;
};

/** Satu baris paket prioritas. */
export type HomePaketRow = {
    paket_id: string;
    kode: string;
    judul: string;
    tahap: string;
    tenggat: string | null;
    status: string;
    status_severity: 'success' | 'info' | 'warn' | 'secondary' | 'danger';
};

/** Satu baris antrian persetujuan. */
export type HomeApprovalRow = {
    id: string;
    tipe_label: string;
    judul: string;
    created_at: string | null;
    deep_link: string;
};

/** Satu baris aktivitas. */
export type HomeActivityRow = {
    title: string;
    desc: string;
    waktu: string;
    severity: 'success' | 'info' | 'warn';
};

/** Payload beranda pengadaan (live dan dummy wajib sama). */
export type ProcurementHomeSummary = {
    data_source: 'live' | 'dummy';
    is_dummy: boolean;
    profile: {
        display_name: string;
        unit_nama: string;
        last_login: string | null;
    };
    stats: {
        paket_pic: number;
        paket_pic_segera: number;
        perlu_tindakan: number;
        pending_approval: number;
        paket_selesai_tahun: number;
        nilai_hps_label: string;
    };
    beban_kerja: { percent: number; sections: HomeBebanSection[] };
    perlu_tindakan: HomeAction[];
    paket_prioritas: HomePaketRow[];
    antrian_approval: HomeApprovalRow[];
    aktivitas: HomeActivityRow[];
};

/** Data demo beranda PIC pengadaan. */
export function getProcurementHomeSummaryDummy(
    _params: Record<string, unknown>,
): ProcurementHomeSummary {
    return {
        data_source: 'dummy',
        is_dummy: true,
        profile: {
            display_name: 'Hari Wijaya',
            unit_nama: 'Bagian Pengadaan',
            last_login: '2026-10-26T08:15:00.000Z',
        },
        stats: {
            paket_pic: 6,
            paket_pic_segera: 2,
            perlu_tindakan: 1,
            pending_approval: 3,
            paket_selesai_tahun: 4,
            nilai_hps_label: 'Rp12,4 M',
        },
        beban_kerja: {
            percent: 83,
            sections: [
                { key: 'draft_siap', title: 'Draft / siap', percent: 20, complete: false, count: 2 },
                { key: 'berjalan', title: 'Berjalan', percent: 30, complete: false, count: 3 },
                { key: 'evaluasi', title: 'Evaluasi', percent: 10, complete: false, count: 1 },
                { key: 'selesai_tahun', title: 'Selesai tahun ini', percent: 40, complete: false, count: 4 },
            ],
        },
        perlu_tindakan: [
            {
                key: 'tenggat-1',
                title: 'Tenggat tahap evaluasi lewat',
                desc: 'PKT-2026-0014 — Evaluasi teknis berakhir kemarin.',
                badge: '1 hari lewat',
                severity: 'danger',
                module_id: 'paket',
            },
            {
                key: 'approval-1',
                title: '3 dokumen menunggu keputusan Anda',
                desc: 'Ada antrian persetujuan yang belum ditindaklanjuti.',
                badge: '3 tugas',
                severity: 'warn',
                module_id: 'inbox',
            },
        ],
        paket_prioritas: [
            {
                paket_id: 'paket-demo-1',
                kode: 'PKT-2026-0014',
                judul: 'Pengadaan server aplikasi',
                tahap: 'Evaluasi',
                tenggat: '2026-10-26',
                status: 'Evaluasi',
                status_severity: 'warn',
            },
            {
                paket_id: 'paket-demo-2',
                kode: 'PKT-2026-0021',
                judul: 'Jasa kebersihan kantor',
                tahap: 'Pengumuman',
                tenggat: '2026-11-02',
                status: 'Berjalan',
                status_severity: 'warn',
            },
        ],
        antrian_approval: [
            {
                id: 'tugas-demo-1',
                tipe_label: 'request',
                judul: 'request · a19e0001',
                created_at: '2026-10-26T04:00:00.000Z',
                deep_link: '/m/request',
            },
        ],
        aktivitas: [
            {
                title: 'Paket PKT-2026-0014 diperbarui',
                desc: 'Status menjadi Evaluasi',
                waktu: '26 Okt 2026',
                severity: 'info',
            },
        ],
    };
}
```

- [ ] **Step 4: Jalankan tes**

Run: `cd apps/api && npx tsx --test '../mod/dashboard/helpers.test.ts'`  
Expected: PASS

---

### Task 3: Handler + facade service

**Files:**
- Modify: `apps/mod/dashboard/dashboard.ts`
- Modify: `apps/mod/dashboard/dashboardService.ts`
- Keep: `apps/mod/dashboard/dashboardSource.ts` (jangan ubah perilaku dummy-di-prod)

**Interfaces:**
- Consumes: `getProcurementHomeSummaryDummy`, live (Task 4; sementara live boleh lempar/return dummy bila live belum siap — **jangan**: Task 4 harus selesai sebelum UI. Di task ini live file boleh stub yang memanggil dummy hanya jika tabel tidak ada; lebih baik Task 4 dulu jika dikerjakan berurutan)
- Produces: `getProcurementHomeSummary(knex, ctx, params)`

Kerjakan Task 4 segera setelah stub facade, atau stub live mengembalikan empty live (bukan dummy) agar tipe kompilasi.

- [ ] **Step 1: Ganti facade**

`dashboardService.ts`:

```typescript
import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { getProcurementHomeSummaryDummy, type ProcurementHomeSummary } from './dashboardDummy.js';
import { getProcurementHomeSummaryLive } from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Arahkan beranda pengadaan ke live atau dummy. */
export async function getProcurementHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<ProcurementHomeSummary> {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') {
        return getProcurementHomeSummaryDummy(params);
    }
    return getProcurementHomeSummaryLive(knex, ctx);
}
```

- [ ] **Step 2: Ganti handler**

`dashboard.ts` — pola `vendor-dashboard.ts`:

```typescript
import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getProcurementHomeSummary } from './dashboardService.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Definisi dispatcher beranda pengadaan. */
const dashboardModule = {
    /** Otorisasi lalu muat ringkasan PIC / pending. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key !== 'data.list' && key !== 'stats.summary') {
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        }

        try {
            resolveTenantId(ctx as unknown as EprocCtx);
        } catch {
            throw errValidate('Data sesi organisasi tidak ditemukan. Silakan login ulang.');
        }

        try {
            return await getProcurementHomeSummary(knex, ctx as unknown as EprocCtx, params ?? {});
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422' || String(error.message || '').includes('dummy')) {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default dashboardModule;
```

- [ ] **Step 3: Jangan commit kecuali diminta**

---

### Task 4: Service live

**Files:**
- Replace: `apps/mod/dashboard/dashboardServiceLive.ts`

**Interfaces:**
- Consumes: helpers Task 1, `ProcurementHomeSummary`, `listPendingForUser` (hitung), `WF_TABLE` untuk baris antrian (join instance), `resolveTenantId`
- Produces: `getProcurementHomeSummaryLive(knex, ctx)`

Definisi query (wajib sama spec):

- Paket PIC aktif: `tenant_id` + `paket_pic_user_id = userId` + `paket_status` in `STATUS_AKTIF`
- Tenggat: join `paket_tahap` status `ongoing` (tanggal selesai tahap — kolom yang sama dipakai `dashboard-procurement`: cek `paket_tahap_tanggal_selesai` di live itu) + `paket_detail.paket_tanggal_selesai`
- Pending count: `listPendingForUser(knex, ctx).length`
- Antrian 8 baris: `workflow_tasks` status `OPEN`/`CLAIMED` + join `workflow_instances` (`entity_type` / `entity_id` / `workflow_key`)
- Unit: `fw_users.meta.organisasi_id` → `organisasi.organisasi_nama`, else `—`
- Aktivitas: 8 terbaru dari `paket.updated_at` PIC + task `created_at`

Kolom wajib (sama `dashboard-procurement/dashboardServiceLive.ts`):

- `paket.paket_id`, `paket_kode`, `paket_judul`, `paket_status`, `paket_hps`, `paket_pic_user_id`, `tenant_id`, `updated_at`, `created_at`
- `paket_detail.paket_tanggal_selesai`
- tahap ongoing: subquery `paket_tahap.paket_tahap_selesai` + `md_tahap.tahap_nama` di mana `paket_tahap_status = 'ongoing'` urutan terkecil
- WME: `workflow_tasks` (`id`, `instance_id`, `assigned_user_id`, `status`, `created_at`) + `workflow_instances` (`entity_type`, `entity_id`, `workflow_key`)

Jika tabel `paket` tidak ada, kembalikan ringkasan kosong live (`is_dummy: false`) — jangan 500.

- [ ] **Step 1: Implementasikan `getProcurementHomeSummaryLive`**

Kerangka wajib (lengkapi query sesuai kolom aktual di repo):

```typescript
import type { Knex } from 'knex';
import { listPendingForUser } from '../_shared/eprocApproval.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { WF_TABLE } from '../_shared/eprocWorkflowTypes.js';
import type { ProcurementHomeSummary } from './dashboardDummy.js';
import {
    STATUS_AKTIF,
    bebanKerjaAktifPercent,
    bebanKerjaSections,
    deepLinkForTipeDokumen,
    emberStatusPaket,
    formatNilaiHpsRingkas,
    hariRelatif,
    isPerluTindakan,
    isSegera,
    labelPaketStatus,
    labelTipeDokumen,
    resolveTenggat,
    severityPaketStatus,
    toIsoDay,
} from './helpers.js';

/** Ringkasan kosong bila tabel domain belum siap. */
function emptyLive(profile: ProcurementHomeSummary['profile']): ProcurementHomeSummary {
    return {
        data_source: 'live',
        is_dummy: false,
        profile,
        stats: {
            paket_pic: 0,
            paket_pic_segera: 0,
            perlu_tindakan: 0,
            pending_approval: 0,
            paket_selesai_tahun: 0,
            nilai_hps_label: 'Rp0',
        },
        beban_kerja: { percent: 0, sections: bebanKerjaSections({ draft_siap: 0, berjalan: 0, evaluasi: 0, selesai_tahun: 0 }) },
        perlu_tindakan: [],
        paket_prioritas: [],
        antrian_approval: [],
        aktivitas: [],
    };
}

/** Agregat beranda PIC dari DB. */
export async function getProcurementHomeSummaryLive(
    knex: Knex,
    ctx: EprocCtx,
): Promise<ProcurementHomeSummary> {
    const tenantId = resolveTenantId(ctx);
    const userId = ctx.userId;
    const user = (await knex('fw_users').where({ user_id: userId }).select('nama', 'username', 'last_login', 'meta').first()) as
        | { nama?: string; username?: string; last_login?: Date | string | null; meta?: unknown }
        | undefined;
    // unit_nama dari meta.organisasi_id bila ada
    const profile = {
        display_name: String(user?.nama ?? user?.username ?? 'Pengguna').trim() || 'Pengguna',
        unit_nama: '—',
        last_login: user?.last_login ? new Date(String(user.last_login)).toISOString() : null,
    };
    // ... resolve organisasi_nama ke profile.unit_nama ...

    if (!(await knex.schema.hasTable('paket'))) {
        const pending = await listPendingForUser(knex, ctx).catch(() => []);
        const empty = emptyLive(profile);
        empty.stats.pending_approval = pending.length;
        return empty;
    }

    const today = toIsoDay(new Date()) ?? new Date().toISOString().slice(0, 10);
    const tahun = new Date().getUTCFullYear();
    // select paket PIC + detail + tahap ongoing; hitung stats / prioritas / beban / aktivitas
    // pending + antrian dari WME
    return emptyLive(profile);
}
```

Isi query lengkap di implementasi: jangan biarkan `return emptyLive` jika tabel `paket` ada. Urutan `paket_prioritas`: perlu_tindakan desc, tenggat asc (null terakhir), slice 8.

Bangun `perlu_tindakan[]`:
- jika ada paket lewat tenggat: satu item danger, badge `N paket`, `module_id: 'paket'`
- jika `pending.length > 0`: satu item warn, badge `N tugas`, `module_id: 'inbox'`
- jika ada segera (0–7, belum lewat): satu item info, badge `N segera`

- [ ] **Step 2: Typecheck**

Run: `cd apps/api && npx tsc --noEmit --pretty false` (atau `npm run typecheck` dari root bila itu alias API)  
Expected: tidak ada error baru di file dashboard yang disentuh

- [ ] **Step 3: Tes helper masih hijau**

Run: `cd apps/api && npx tsx --test '../mod/dashboard/helpers.test.ts'`  
Expected: PASS

---

### Task 5: UI + hapus file lama

**Files:**
- Replace: `apps/mod/dashboard/dashboard.vue`
- Create: `apps/mod/dashboard/components/DashboardHomeView.vue`
- Replace: `apps/mod/dashboard/dashboard.css`
- Delete: `apps/mod/dashboard/components/CustomerHeatmap.vue`, `ContentFeedThumb.vue`, `dashboardLeaflet.js`, `dashboardContent.js`, `dashboardWelcomeData.ts`, `dashboardModel.ts`

**Interfaces:**
- Consumes: `ProcurementHomeSummary` via `stats.summary` / `data.list`
- Produces: beranda visual setara vendor

- [ ] **Step 1: CSS**

Salin `apps/mod/vendor-dashboard/vendor-dashboard.css` → `apps/mod/dashboard/dashboard.css`, lalu ganti:

- `.module-vendor-dashboard` → `.module-dashboard`
- `--dv-` → `--dh-`
- `.dv-` → `.dh-`

Jangan set `padding` pada `.dh-scroll` (rule 31 — chrome global).

- [ ] **Step 2: `DashboardHomeView.vue`**

Salin struktur `VendorDashboardView.vue`, ubah:

- class `dv-*` → `dh-*`
- eyebrow: `Portal pengadaan`
- subtitle sapaan: `s.profile.unit_nama`
- 4 KPI: Paket PIC Saya (`stats.paket_pic`, caption `{{ stats.paket_pic_segera }} segera tenggat`), Perlu Tindakan, Pending Approval, Selesai Tahun Ini + `nilai_hps_label`
- kartu kiri: judul `Beban Kerja PIC`, persen `beban_kerja.percent`, caption “Paket aktif yang belum jatuh tempo.”, sections `beban_kerja.sections` (tampilkan `count` dan `percent`)
- kartu kanan: `perlu_tindakan` (sama vendor); klik item dengan `module_id` emit `open-module`
- tabel kiri: Paket Prioritas, kolom Kode / Nama / Tahap / Tenggat / Status / Aksi “Buka”; emit `open-process` dengan row; tautan “Lihat semua” → `open-module` `paket`
- tabel kanan: Antrian Persetujuan, kolom Tipe / Judul / Waktu; klik → emit `open-approval` dengan `deep_link`
- akses cepat (hardcode, bukan API):
  - Paket → `paket` / `ti ti-briefcase`
  - Dashboard Pengadaan → `dashboard-procurement` / `ti ti-layout-dashboard`
  - Inbox → `inbox` / `ti ti-inbox`
  - RUP → `plan` / `ti ti-calendar`
- aktivitas: sama vendor
- empty strings sesuai spec

Emits: `open-module`, `open-process`, `open-approval`

Tenggat di tabel: tampilkan `formatDate(row.tenggat, 'DM3Y')` dari `useUtils` di view, atau `hariRelatif` tidak wajib di UI bila ISO sudah cukup — pakai `formatDate`.

- [ ] **Step 3: Orkestrator `dashboard.vue`**

Ikuti `vendor-dashboard.vue` (bukan file dashboard lama):

```javascript
const MODULE_ID = 'dashboard';
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { formatUserFacingError } = useUtils();
const { apiPayload } = useFwDashboardSource(MODULE_ID, { defaultSource: 'live' });
const modulesStore = useModulesStore();
const { openProcurementProcess } = useProcurementProcess(MODULE_ID);

async function loadSummary() {
    if (!can('stats_summary') && !can('data_list')) {
        pageError.value = 'Anda tidak memiliki izin untuk melihat dashboard ini.';
        return;
    }
    // stats.summary bila boleh, else data.list
}

function handleOpenModule(moduleId, name, icon) {
    modulesStore.openModule({ module_id: moduleId, name, icon });
}

function handleOpenProcess(row) {
    openProcurementProcess(row);
}

function handleOpenApproval(row) {
    const moduleId = moduleIdFromDeepLink(row.deep_link);
    modulesStore.openModule({ module_id: moduleId, name: row.tipe_label || 'Persetujuan' });
}
```

Impor `moduleIdFromDeepLink` dari `./helpers` tidak bisa di Vue browser (file `.ts` helper API). **Jangan impor `helpers.ts` ke Vue.** Duplikasi parser satu baris di `<script setup>`:

```javascript
function moduleIdFromDeepLink(deepLink) {
    const m = String(deepLink ?? '').trim().match(/^\/m\/([^/?#]+)/);
    return m?.[1] ?? 'inbox';
}
```

Root: `<div class="module-dashboard">` + `AppPageAlert` + `DashboardHomeView`.

- [ ] **Step 4: Hapus file lama** yang tidak diimpor lagi. Pastikan tidak ada import tersisa ke Chart.js / heatmap.

- [ ] **Step 5: Cek lint file Vue/TS yang disentuh**

---

### Task 6: SQL RBAC + first-load (tulis file, jangan jalanin)

**Files:**
- Create: `docs/database/script/378_dashboard_home_pengadaan_rbac.sql`

- [ ] **Step 1: Tulis skrip idempoten**

Header: `DB_PG_SCHEMA` / `eproc`, cara jalan `./script/run-pg-sql.sh docs/database/script/378_dashboard_home_pengadaan_rbac.sql`.

Isi:

1. Update `fw_modules` `dashboard`: `description = 'Beranda pekerjaan tim pengadaan.'`, `active=1`, `onmenu=0`, `onview='tab-no-close'` (jika kolom mendukung nilai itu; jika nilai sah hanya `tabpanel`, pakai `tabpanel` dan biarkan first-load mengatur tab-no-close lewat `onview` yang sudah dipakai vendor — cek nilai `vendor-dashboard` di DB dan samakan pola).
2. Insert `fw_actions` `data_list` + `stats_summary` (`ON CONFLICT DO UPDATE`).
3. `DELETE` `fw_group_has_actions` / `fw_group_has_modules` untuk `module_id='dashboard'` di mana `group_id` bukan `developer` dan bukan `tim-pengadaan`.
4. Insert grant module + kedua action untuk `developer` dan `tim-pengadaan` (`ON CONFLICT DO NOTHING`).
5. First-load hanya jika kosong:

```sql
-- tim-pengadaan → dashboard (set selalu ke dashboard; ini first-load yang diminta)
UPDATE ... fw_groups
SET meta = COALESCE(meta, '{}'::jsonb) || '{"first_load_module":"dashboard"}'::jsonb
WHERE group_id = 'tim-pengadaan';

-- grup lain hanya jika first_load kosong
UPDATE ... SET meta = COALESCE(meta, '{}'::jsonb) || '{"first_load_module":"dashboard-permintaan"}'::jsonb
WHERE group_id IN ('unit-pemohon', 'approver')
  AND (meta IS NULL OR NULLIF(trim(meta->>'first_load_module'), '') IS NULL);

UPDATE ... SET meta = COALESCE(meta, '{}'::jsonb) || '{"first_load_module":"inbox"}'::jsonb
WHERE group_id IN ('keu', 'kepatuhan', 'legal', 'penilai-vendor', 'admin-sistem')
  AND (meta IS NULL OR NULLIF(trim(meta->>'first_load_module'), '') IS NULL);
```

Jangan sentuh `vendor` / `executive` / `developer`.

- [ ] **Step 2: Jangan eksekusi di langkah ini.** Setelah file ada, di chat sebut target (`127.0.0.1` / `integra_app` / `eproc`) + nama skrip, tunggu “ya”.

---

### Task 7: SPEC + CHANGELOG modul

**Files:**
- Create: `docs/modules/dashboard/SPEC.md`
- Create: `docs/modules/dashboard/CHANGELOG.md`

- [ ] **Step 1: SPEC** mengikuti template `eproc-module-spec`, isi dari desain:

- Tujuan: beranda PIC `tim-pengadaan`
- Flow: login → first_load `dashboard` → `stats_summary` → klik paket/approval
- Aktor: `developer`, `tim-pengadaan`
- Tabel baca: `paket`, `paket_detail`, `paket_tahap`, `organisasi`, `fw_users`, `workflow_tasks`, `workflow_instances`
- Hubungan: navigasi `paket`, `procurement-process`, `dashboard-procurement`, `inbox`, `plan` via `openModule`
- Action: `data_list`, `stats_summary`
- Bukan tanggung jawab: analitik `dashboard-procurement`, mutasi

- [ ] **Step 2: CHANGELOG tanggal 2026-10-27**

Added: beranda PIC.  
Changed: isi modul dari welcome customer/order menjadi pengadaan.  
Removed: heatmap, chart Chart.js, berita/pengumuman di beranda.

---

## Verifikasi akhir

1. `cd apps/api && npx tsx --test '../mod/dashboard/helpers.test.ts'` — PASS
2. Typecheck API — bersih untuk file dashboard
3. `npm run verify:module-isolation` bila tersedia — tidak ada impor lintas modul
4. Setelah user izinkan SQL 378: grant hanya `developer` + `tim-pengadaan`; first-load `tim-pengadaan` = `dashboard`
5. Login user grup `tim-pengadaan` (contoh `hari` / `ani`): beranda sapaan + KPI, bukan customer/heatmap
6. Login vendor/executive: first-load tidak berubah

## Spec coverage

| Spec | Task |
|------|------|
| Helper tenggat / segera / HPS / beban | 1 |
| Payload dummy = live | 2, 4 |
| Handler + tenant error | 3 |
| Query PIC + WME | 4 |
| UI seperti vendor-dashboard | 5 |
| Hapus artefak customer | 5 |
| RBAC sempit + first-load | 6 |
| SPEC/CHANGELOG | 7 |
| Tidak gabung dashboard-procurement | 5 (hanya openModule) |
