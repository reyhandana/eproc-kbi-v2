# Approval Purchase Request Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modul inbox `request-approval` agar approver melihat, meninjau, dan memutuskan Purchase Request yang menunggu mereka; plus seed alur dummy flag `request` supaya `request_submit` → `startApproval` menaruh tugas ke user sesuai rantai organisasi (sama pola `plan-approval` + skrip 123).

**Architecture:** `request_submit` sudah memanggil `startApproval({ tipeDokumen: 'request', dokumenId: request_id, nilai: HPS })`. Engine `eprocAlurResolver` memilih `md_alur` yang `alur_flag` mengandung `"request"` + instansi pemohon + rentang nilai. Modul baru hanya UI + `decideApproval` + sinkron `request_status` (lewat `_shared`, bukan `module('request')`). Seed 135 meniru 123 dengan flag `["request"]`. Jangan ubah kontrak submit kecuali refaktor sync ke helper bersama.

**Tech Stack:** Node/Knex (`apps/mod/request-approval/`, `apps/mod/_shared/eprocRequestApproval.ts`), Vue 3 + PrimeVue (acuan `apps/mod/plan-approval/`, rule 25 varian approval), PostgreSQL skrip `docs/database/script/134_*` + `135_*`.

## Global Constraints

- `module_id` = `request-approval` (tanpa prefiks `eproc-`); folder = file = URL `POST /api/m/request-approval/…`.
- Vue hanya `module('request-approval', …)`. Handler boleh query `request` / `approval_*` / `md_*` / `fw_users`.
- Isolasi: tidak impor `apps/mod/request/*` atau `apps/mod/plan-approval/*`. Helper bersama hanya `apps/mod/_shared`.
- SQL SSOT di `docs/database/script/`; agent **tidak** menjalankan mutasi DB sampai user konfirmasi target + nama skrip (rule 23).
- Pesan error `errValidate` + `REQUEST_APPROVAL_MSG` (Bahasa Indonesia, tanpa nama tabel).
- RBAC: `developer` penuh wajib; grup bisnis sama `plan-approval`: `approver`, `direksi`, `admin-sistem`.
- `fw_modules.module` = `RequestApproval`; `name` = `Approval Purchase Request`; menu `011;Pre Procurement;ti ti-clipboard/`; `sort_order` = 133 (setelah `plan-approval` 132).
- Action: `approval_list`, `approval_get`, `approval_decide` (mirror plan-approval).
- Tipe dokumen engine: `'request'` — konstanta `REQUEST_TIPE_DOKUMEN` diekspor dari `_shared/eprocRequestApproval.ts` (nilai sama dengan const privat di `eprocRequestService.ts` hari ini).
- Status request menunggu keputusan: `pending` | `dikirim`. Terminal setelah decide: `disetujui` | `ditolak` | `dikembalikan` (`mapInstanceStatusToRequest` sudah ada di `eprocRequestHelpers.ts`).
- Form PR tetap tab `request-edit` (rule 26). Modul ini **bukan** form; tidak ada tombol Tambah.
- Jangan edit snapshot `docs/database/fw26-postgres-*.sql`.
- Commit message Conventional Commits, tanpa `Co-authored-by`.
- Tes: `npx tsx --test <file.test.ts>` dari root repo (pola existing).

## File Structure

| Path | Tanggung jawab |
|------|----------------|
| `apps/mod/_shared/eprocRequestApproval.ts` | `REQUEST_TIPE_DOKUMEN`, `requestSyncDecision`, `syncRequestApproval` (trx-safe), `loadRequestApprovalTimeline` wrapper |
| `apps/mod/_shared/eprocRequestApproval.test.ts` | Tes murni `requestSyncDecision` |
| `apps/mod/_shared/eprocRequestService.ts` | Ganti `syncApprovalStatus` privat → panggil `syncRequestApproval`; hapus duplikasi trx-dalam-trx |
| `apps/mod/request-approval/request-approval-helpers.ts` | Parse keputusan/catatan/filter/sort + pesan + `mapDecideError` |
| `apps/mod/request-approval/request-approval-helpers.test.ts` | Tes helper |
| `apps/mod/request-approval/request-approval.ts` | `approval_list` / `get` / `decide` |
| `apps/mod/request-approval/request-approval.vue` | Orkestrator list/detail |
| `apps/mod/request-approval/request-approval.css` | Token `--drc-*` (salin `plan-approval.css`, ganti class prefix `pl-` tetap boleh — plan-approval sudah pakai `pl-*`) |
| `apps/mod/request-approval/components/*` | Salin lokal dari `plan-approval/components`, sesuaikan field PR |
| `docs/database/script/134_insert_request-approval_module.sql` | `fw_modules` + `fw_actions` + `fw_group_has_*` |
| `docs/database/script/135_seed_dummy_alur_request.sql` | `md_alur` flag `["request"]` + langkah Level (mirror 123) |
| `docs/modules/request-approval/SPEC.md` | Spec wajib |
| `docs/modules/request-approval/CHANGELOG.md` | Changelog wajib |
| `docs/modules/request/SPEC.md` | Tambah baris hubungan ke `request-approval` |
| `docs/plans/00-overview.md` | Baris `request-approval` di peta modul |

**Tidak disentuh (sudah benar):** `requestSubmit` + `startApproval(tipeDokumen:'request', nilai:hps)` di `eprocRequestService.ts` ~1321. Setelah seed 135, tugas otomatis ke kepala unit sesuai alur.

---

### Task 1: Helper parse keputusan + tes

**Files:**
- Create: `apps/mod/request-approval/request-approval-helpers.ts`
- Create: `apps/mod/request-approval/request-approval-helpers.test.ts`

**Interfaces:**
- Consumes: `errValidate` dari `apps/mod/_shared/fwUserFacingErrors.ts`
- Produces: `KEPUTUSAN`, `Keputusan`, `ApprovalStatusFilter`, `REQUEST_APPROVAL_MSG`, `parseKeputusan(raw: unknown): Keputusan`, `parseCatatan(keputusan: Keputusan, raw: unknown): string | null`, `parseApprovalStatus(raw: unknown): ApprovalStatusFilter`, `APPROVAL_SORT_COLUMNS`, `resolveApprovalSort(field, order, hasMetodeJoin): { column: string; dir: 'asc' | 'desc' } | null`, `mapDecideError(err: unknown): never`, `decisionMessage(keputusan: Keputusan): string`

- [ ] **Step 1: Write the failing test**

Buat `apps/mod/request-approval/request-approval-helpers.test.ts`:

```typescript
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    decisionMessage,
    mapDecideError,
    parseApprovalStatus,
    resolveApprovalSort,
    parseCatatan,
    parseKeputusan,
    REQUEST_APPROVAL_MSG,
} from './request-approval-helpers.js';

describe('parseKeputusan', () => {
    it('menerima approve|reject|kembali', () => {
        assert.equal(parseKeputusan('approve'), 'approve');
        assert.equal(parseKeputusan(' Reject '), 'reject');
        assert.equal(parseKeputusan('KEMBALI'), 'kembali');
    });
    it('menolak nilai lain', () => {
        assert.throws(() => parseKeputusan('setuju'), /tidak valid/);
        assert.throws(() => parseKeputusan(''), /tidak valid/);
    });
});

describe('parseCatatan', () => {
    it('setuju: catatan opsional', () => {
        assert.equal(parseCatatan('approve', ''), null);
        assert.equal(parseCatatan('approve', ' ok '), 'ok');
    });
    it('tolak/kembalikan: wajib minimal 3 karakter', () => {
        assert.throws(() => parseCatatan('reject', ''), /Catatan wajib/);
        assert.throws(() => parseCatatan('kembali', 'ab'), /Catatan wajib/);
        assert.equal(parseCatatan('kembali', 'Lengkapi HPS'), 'Lengkapi HPS');
    });
});

describe('parseApprovalStatus', () => {
    it('default menunggu; status valid dikenali', () => {
        assert.equal(parseApprovalStatus(undefined), 'menunggu');
        assert.equal(parseApprovalStatus('xyz'), 'menunggu');
        assert.equal(parseApprovalStatus('Disetujui'), 'disetujui');
        assert.equal(parseApprovalStatus('dikembalikan'), 'dikembalikan');
        assert.equal(parseApprovalStatus('semua'), 'semua');
        assert.equal(parseApprovalStatus('selesai'), 'selesai');
    });
});

describe('resolveApprovalSort', () => {
    it('kunci whitelist + arah', () => {
        assert.deepEqual(resolveApprovalSort('hps', 'desc', true), { column: 'r.request_hps', dir: 'desc' });
        assert.deepEqual(resolveApprovalSort('DIAJUKAN', 'x', true), { column: 'i.created_at', dir: 'asc' });
        assert.deepEqual(resolveApprovalSort('judul', 'asc', false), { column: 'r.request_judul', dir: 'asc' });
    });
    it('kunci asing → null', () => {
        assert.equal(resolveApprovalSort('r.request_judul; drop table x', 'asc', true), null);
        assert.equal(resolveApprovalSort('', 'asc', true), null);
    });
    it('metode tanpa join master → null', () => {
        assert.equal(resolveApprovalSort('metode', 'asc', false), null);
    });
});

describe('mapDecideError', () => {
    it('memetakan pesan engine ke pesan pengguna', () => {
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval bukan milik user')),
            (e: Error) => e.message.includes(REQUEST_APPROVAL_MSG.NOT_OWNER),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval sudah diputuskan')),
            (e: Error) => e.message.includes(REQUEST_APPROVAL_MSG.SUDAH_DIPUTUSKAN),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: level approval sebelumnya belum selesai')),
            (e: Error) => e.message.includes(REQUEST_APPROVAL_MSG.LEVEL_SEBELUMNYA),
        );
    });
    it('error lain diteruskan', () => {
        assert.throws(() => mapDecideError(new Error('boom')), /boom/);
    });
});

describe('decisionMessage', () => {
    it('pesan per keputusan menyebut Purchase Request', () => {
        assert.match(decisionMessage('approve'), /Purchase Request.*disetujui/);
        assert.match(decisionMessage('reject'), /ditolak/);
        assert.match(decisionMessage('kembali'), /dikembalikan/);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test apps/mod/request-approval/request-approval-helpers.test.ts`

Expected: FAIL `Cannot find module` / `ERR_MODULE_NOT_FOUND` untuk `./request-approval-helpers.js`

- [ ] **Step 3: Write minimal implementation**

Buat `apps/mod/request-approval/request-approval-helpers.ts` (salin struktur `plan-approval-helpers.ts`, ganti pesan + kolom sort):

```typescript
import { errValidate } from '../_shared/fwUserFacingErrors.js';

export const KEPUTUSAN = ['approve', 'reject', 'kembali'] as const;
export type Keputusan = (typeof KEPUTUSAN)[number];
export type ApprovalStatusFilter = 'menunggu' | 'disetujui' | 'ditolak' | 'dikembalikan' | 'selesai' | 'semua';

export const REQUEST_APPROVAL_MSG = {
    TUGAS_REQUIRED: 'Tugas persetujuan belum dipilih.',
    NOT_FOUND: 'Tugas persetujuan tidak ditemukan.',
    NOT_OWNER: 'Tugas persetujuan ini bukan milik Anda.',
    KEPUTUSAN_INVALID: 'Keputusan persetujuan tidak valid.',
    CATATAN_WAJIB: 'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan Purchase Request.',
    SUDAH_DIPUTUSKAN: 'Tugas persetujuan ini sudah diputuskan.',
    LEVEL_SEBELUMNYA: 'Persetujuan pada level sebelumnya belum selesai.',
    BUKAN_REQUEST: 'Tugas ini bukan persetujuan Purchase Request.',
    REQUEST_HILANG: 'Purchase Request untuk tugas ini tidak ditemukan.',
    NOT_AVAILABLE: 'Data approval belum tersedia. Hubungi administrator.',
} as const;

export function parseKeputusan(raw: unknown): Keputusan {
    const v = String(raw ?? '').trim().toLowerCase();
    if ((KEPUTUSAN as readonly string[]).includes(v)) return v as Keputusan;
    throw errValidate(REQUEST_APPROVAL_MSG.KEPUTUSAN_INVALID);
}

export function parseCatatan(keputusan: Keputusan, raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (keputusan !== 'approve' && text.length < 3) {
        throw errValidate(REQUEST_APPROVAL_MSG.CATATAN_WAJIB);
    }
    return text === '' ? null : text.slice(0, 1000);
}

export function parseApprovalStatus(raw: unknown): ApprovalStatusFilter {
    const v = String(raw ?? '').trim().toLowerCase();
    if (v === 'menunggu' || v === 'disetujui' || v === 'ditolak' || v === 'dikembalikan' || v === 'selesai' || v === 'semua') {
        return v;
    }
    return 'menunggu';
}

export const APPROVAL_SORT_COLUMNS = {
    judul: 'r.request_judul',
    unit: 'r.request_unit',
    metode: 'm.metode_nama',
    diajukan: 'i.created_at',
    hps: 'r.request_hps',
    status: 't.approval_tugas_status',
} as const;

export function resolveApprovalSort(
    field: unknown,
    order: unknown,
    hasMetodeJoin: boolean,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(APPROVAL_SORT_COLUMNS, key)) return null;
    if (key === 'metode' && !hasMetodeJoin) return null;
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: APPROVAL_SORT_COLUMNS[key as keyof typeof APPROVAL_SORT_COLUMNS], dir };
}

export function mapDecideError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (msg.includes('bukan milik user')) throw errValidate(REQUEST_APPROVAL_MSG.NOT_OWNER);
    if (msg.includes('sudah diputuskan')) throw errValidate(REQUEST_APPROVAL_MSG.SUDAH_DIPUTUSKAN);
    if (msg.includes('level approval sebelumnya belum selesai')) throw errValidate(REQUEST_APPROVAL_MSG.LEVEL_SEBELUMNYA);
    if (msg.includes('tugas approval tidak ditemukan')) throw errValidate(REQUEST_APPROVAL_MSG.NOT_FOUND);
    throw err;
}

export function decisionMessage(keputusan: Keputusan): string {
    if (keputusan === 'approve') return 'Purchase Request disetujui.';
    if (keputusan === 'reject') return 'Purchase Request ditolak.';
    return 'Purchase Request dikembalikan untuk revisi.';
}
```

Jika kolom `request_unit` tidak ada di DDL (cek `docs/database/script/` / handler `requestList`): pakai alias yang sama dengan daftar `request` (sering `organisasi_nama` via join). Saat implementasi handler, `APPROVAL_SORT_COLUMNS.unit` harus sama dengan kolom yang di-select. Jika tidak ada `request_unit`, ganti ke `'o.organisasi_nama'` dan tes sort `unit` memakai kolom itu — **ubah tes Step 1** supaya `column` cocok. Cek dulu di `eprocRequestService.ts` `requestList` select.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test apps/mod/request-approval/request-approval-helpers.test.ts`

Expected: PASS semua tes.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/request-approval/request-approval-helpers.ts apps/mod/request-approval/request-approval-helpers.test.ts
git commit -m "$(cat <<'EOF'
feat(request-approval): helper parse keputusan dan urut daftar

EOF
)"
```

---

### Task 2: `requestSyncDecision` + `syncRequestApproval` trx-safe

**Files:**
- Create: `apps/mod/_shared/eprocRequestApproval.ts`
- Create: `apps/mod/_shared/eprocRequestApproval.test.ts`
- Modify: `apps/mod/_shared/eprocRequestService.ts` (fungsi `syncApprovalStatus` ~238–306)

**Interfaces:**
- Consumes: `mapInstanceStatusToRequest` dari `eprocRequestHelpers.ts`; `loadApprovalTimeline` dari `eprocApprovalView.ts`; `EprocCtx`; `releaseSaldoIfNeeded` / `hasSaldoReservedCol` — **tetap di service**, `syncRequestApproval` boleh impor fungsi saldo dari service **hanya jika sudah diekspor**. Jika `releaseSaldoIfNeeded` privat, **pindahkan** `hasSaldoReservedCol` + `releaseSaldoIfNeeded` ke `eprocRequestApproval.ts` **atau** biarkan `syncRequestApproval` hanya update status + `approved_by` + flag reserved, dan service membungkus release. **Pilih yang kedua lebih kecil blast radius:** `syncRequestApproval` melakukan UPDATE status/approved_by/reserved flag; service `syncApprovalStatus` memanggil release lalu `syncRequestApproval` **jangan** — itu duplikasi. **Pilih yang pertama yang benar:** pindahkan seluruh badan `syncApprovalStatus` ke `eprocRequestApproval.syncRequestApproval(knex, ctx, tenantId, row, actorUserId?)` **tanpa** `knex.transaction` internal (pemanggil yang butuh atomik membungkus). `requestList`/`requestGet` memanggil langsung (satu UPDATE per baris, sama seperti sekarang).
- Produces:
  - `REQUEST_TIPE_DOKUMEN: 'request'`
  - `REQUEST_STATUS_MENUNGGU: readonly ['pending', 'dikirim']`
  - `requestSyncDecision(requestStatus: unknown, instanceStatus: unknown): { next: 'disetujui' | 'ditolak' | 'dikembalikan'; setApprovedBy: boolean; releaseSaldo: boolean; commitReserved: boolean } | null`
  - `syncRequestApproval(knex, ctx, tenantId, row, actorUserId?): Promise<Record<string, unknown>>`
  - `loadRequestApprovalTimeline(knex, tenantId, requestId)` → `loadApprovalTimeline(knex, tenantId, REQUEST_TIPE_DOKUMEN, requestId)`

- [ ] **Step 1: Write the failing test**

`apps/mod/_shared/eprocRequestApproval.test.ts`:

```typescript
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { REQUEST_TIPE_DOKUMEN, requestSyncDecision } from './eprocRequestApproval.js';

describe('REQUEST_TIPE_DOKUMEN', () => {
    it('nilai engine = request', () => {
        assert.equal(REQUEST_TIPE_DOKUMEN, 'request');
    });
});

describe('requestSyncDecision', () => {
    it('pending + instance disetujui → next disetujui + setApprovedBy + commitReserved', () => {
        assert.deepEqual(requestSyncDecision('pending', 'disetujui'), {
            next: 'disetujui',
            setApprovedBy: true,
            releaseSaldo: false,
            commitReserved: true,
        });
    });
    it('dikirim + ditolak → releaseSaldo', () => {
        assert.deepEqual(requestSyncDecision('dikirim', 'ditolak'), {
            next: 'ditolak',
            setApprovedBy: false,
            releaseSaldo: true,
            commitReserved: false,
        });
    });
    it('pending + dikembalikan → releaseSaldo', () => {
        const d = requestSyncDecision('pending', 'dikembalikan');
        assert.equal(d?.next, 'dikembalikan');
        assert.equal(d?.releaseSaldo, true);
        assert.equal(d?.setApprovedBy, false);
    });
    it('instance masih menunggu → null', () => {
        assert.equal(requestSyncDecision('pending', 'menunggu'), null);
    });
    it('request sudah disetujui → null (jangan overwrite)', () => {
        assert.equal(requestSyncDecision('disetujui', 'ditolak'), null);
    });
    it('draft → null', () => {
        assert.equal(requestSyncDecision('draft', 'disetujui'), null);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test apps/mod/_shared/eprocRequestApproval.test.ts`

Expected: FAIL module not found.

- [ ] **Step 3: Write `eprocRequestApproval.ts`**

Implementasi `requestSyncDecision`:

```typescript
import type { Knex } from 'knex';
import { loadApprovalTimeline } from './eprocApprovalView.js';
import { mapInstanceStatusToRequest } from './eprocRequestHelpers.js';
import type { EprocCtx } from './eprocTenant.js';

export const REQUEST_TIPE_DOKUMEN = 'request';

const MENUNGGU = new Set(['pending', 'dikirim']);

export type RequestDecisionStatus = 'disetujui' | 'ditolak' | 'dikembalikan';

export type RequestSyncDecision = {
    next: RequestDecisionStatus;
    setApprovedBy: boolean;
    releaseSaldo: boolean;
    commitReserved: boolean;
};

export function requestSyncDecision(requestStatus: unknown, instanceStatus: unknown): RequestSyncDecision | null {
    if (!MENUNGGU.has(String(requestStatus ?? ''))) return null;
    const next = mapInstanceStatusToRequest(String(instanceStatus ?? ''));
    if (!next) return null;
    return {
        next,
        setApprovedBy: next === 'disetujui',
        releaseSaldo: next === 'ditolak' || next === 'dikembalikan',
        commitReserved: next === 'disetujui',
    };
}

export async function loadRequestApprovalTimeline(knex: Knex, tenantId: string, requestId: string) {
    return loadApprovalTimeline(knex, tenantId, REQUEST_TIPE_DOKUMEN, requestId);
}
```

Lalu pindahkan badan `syncApprovalStatus` ke `syncRequestApproval` di file yang sama:

1. Jika `!(await knex.schema.hasTable('approval_instance'))` return row.
2. `latestInstance` = query `approval_instance` where `tipe_dokumen = REQUEST_TIPE_DOKUMEN` + `dokumen_id = row.request_id` order `updated_at desc`.
3. `decision = requestSyncDecision(row.request_status, instance.approval_instance_status)`; jika null return row.
4. **Jangan** buka `knex.transaction` baru. Pakai `knex` (bisa trx).
5. Jika `decision.releaseSaldo` → panggil `releaseSaldoIfNeeded` (impor dari service **circular** — **larang**). Solusi: pindahkan `releaseSaldoIfNeeded` + `hasSaldoReservedCol` ke `eprocRequestService.ts` tetap, dan `syncRequestApproval` terima callback opsional **jangan**. **Pindahkan** `hasSaldoReservedCol` dan `releaseSaldoIfNeeded` ke `eprocRequestApproval.ts` (copy fungsi yang sudah ada di service; hapus yang di service, service impor dari sini). Jika fungsi itu memakai helper lain di service (`computeSaldoAfterRelease`), impor dari `eprocRequestHelpers.ts`.
6. UPDATE `request`: `request_status = decision.next`, `updated_by/at`, `approved_by` bila `setApprovedBy` (nilai `actorUserId ?? ctx.userId`), `request_saldo_reserved = false` bila `commitReserved || releaseSaldo` dan kolom ada.
7. Return row ter-merge seperti fungsi lama.

Di `eprocRequestService.ts`: hapus `syncApprovalStatus`; ganti pemanggilan menjadi `syncRequestApproval`. Hapus const `REQUEST_TIPE_DOKUMEN` lokal; impor dari `eprocRequestApproval.ts`. `requestGet` timeline: boleh tetap `loadApprovalTimeline(..., 'request', ...)` atau ganti ke `loadRequestApprovalTimeline`.

- [ ] **Step 4: Run tests**

```bash
npx tsx --test apps/mod/_shared/eprocRequestApproval.test.ts apps/mod/_shared/eprocRequestHelpers.test.ts
```

Expected: PASS. Lalu tes service yang sudah ada:

```bash
npx tsx --test apps/mod/_shared/eprocRequestHelpers.test.ts
```

Jika ada `eprocRequestService.test.ts`, jalankan juga.

- [ ] **Step 5: Commit**

```bash
git add apps/mod/_shared/eprocRequestApproval.ts apps/mod/_shared/eprocRequestApproval.test.ts apps/mod/_shared/eprocRequestService.ts
git commit -m "$(cat <<'EOF'
refactor(request): ekstrak syncRequestApproval trx-safe untuk inbox approval

EOF
)"
```

---

### Task 3: Registrasi modul SQL (134)

**Files:**
- Create: `docs/database/script/134_insert_request-approval_module.sql`

**Interfaces:**
- Produces: baris `fw_modules.module_id = 'request-approval'`; actions `approval_list|get|decide`; `fw_group_has_modules` + `fw_group_has_actions` untuk `developer`, `approver`, `direksi`, `admin-sistem` (pola `WHERE EXISTS fw_groups`).

- [ ] **Step 1: Tulis skrip lengkap** (salin 122, ganti id/nama/sort)

```sql
-- =============================================================================
-- 134 — Registrasi modul request-approval (approval Purchase Request) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 029 (grup bisnis), 116+ (modul request)
-- Assign: developer + approver + direksi + admin-sistem
-- Menu: Pre Procurement, sort 133
-- Eksekusi: ./script/run-pg-sql.sh docs/database/script/134_insert_request-approval_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'request-approval';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'request-approval',
            'RequestApproval',
            'Approval Purchase Request',
            'Daftar Purchase Request yang menunggu persetujuan Anda: lihat detail, setujui, tolak, atau kembalikan untuk revisi.',
            '011;Pre Procurement;ti ti-clipboard/',
            'ti ti-circle-check',
            1, 1, 'tabpanel', 133, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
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
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('request-approval', 'approval_list', 'approval', 'list', 'Daftar approval Purchase Request', 0, NOW(), NOW()),
            ('request-approval', 'approval_get', 'approval', 'get', 'Detail approval Purchase Request', 0, NOW(), NOW()),
            ('request-approval', 'approval_decide', 'approval', 'decide', 'Setujui / tolak / kembalikan Purchase Request', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'approver', 'direksi', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_mid, v_schema, v_gid
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_mid, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul request-approval terdaftar di schema %.', v_schema;
END $$;
```

- [ ] **Step 2: Jangan eksekusi dari agent.** Setelah file ada, sebut path ke user. User yang jalankan (atau konfirmasi chat: target `integra_app` / schema `eproc` + skrip 134).

- [ ] **Step 3: Commit file SQL saja**

```bash
git add docs/database/script/134_insert_request-approval_module.sql
git commit -m "$(cat <<'EOF'
chore(request-approval): registrasi modul dan RBAC

EOF
)"
```

---

### Task 4: Seed dummy alur flag `request` (135)

**Files:**
- Create: `docs/database/script/135_seed_dummy_alur_request.sql`

**Interfaces:**
- Consumes: skrip 090, 117, 119, 120 (pejabat dummy), 123 (pola; **jangan** menimpa alur nama RUP).
- Produces: 3 header `md_alur` dengan `alur_flag = '["request"]'::jsonb`, nama **beda** dari 123:
  - `'PR Pusat < Rp 500 jt'` instansi `KP` min 0 max 500000000
  - `'PR Pusat ≥ Rp 500 jt'` instansi `KP` min 500000000 max NULL
  - `'PR Cabang Surabaya'` instansi `CAB-SBY` tanpa rentang
- Langkah Level identik 123 (Bagian→Direktorat; +Direksi untuk ≥500jt; Cabang Bagian→Kantor Cabang).

- [ ] **Step 1: Tulis skrip** — salin `123_seed_dummy_alur_plan.sql` lalu ganti:

| 123 | 135 |
|-----|-----|
| `'["plan"]'::jsonb` | `'["request"]'::jsonb` |
| `'RUP Pusat < Rp 500 jt'` | `'PR Pusat < Rp 500 jt'` |
| `'RUP Pusat ≥ Rp 500 jt'` | `'PR Pusat ≥ Rp 500 jt'` |
| `'RUP Cabang Surabaya'` | `'PR Cabang Surabaya'` |
| Keterangan “paket RUP” | “Purchase Request” |
| `RAISE NOTICE '123:` | `RAISE NOTICE '135:` |
| Header komentar 123 | 135 + prasyarat 123 tidak wajib (hanya 117+119+090+120) |

Idempoten: `NOT EXISTS` per `(tenant_id, alur_nama)` — nama baru jadi tidak bentrok dengan alur plan.

Langkah `_seed_level.alur_nama` harus sama string dengan header 135.

- [ ] **Step 2: Jangan eksekusi dari agent** sampai user konfirmasi 134+135 (boleh berurutan).

- [ ] **Step 3: Commit**

```bash
git add docs/database/script/135_seed_dummy_alur_request.sql
git commit -m "$(cat <<'EOF'
chore(request-approval): seed dummy alur master flag request

EOF
)"
```

**Verifikasi alur (setelah user apply, SELECT read-only boleh tanpa konfirmasi):**

```sql
SELECT alur_nama, alur_flag, alur_nilai_min, alur_nilai_max
FROM eproc.md_alur
WHERE alur_flag @> '["request"]'::jsonb
ORDER BY alur_nama;
```

Expected: 3 baris PR Pusat/Cabang.

---

### Task 5: Handler `request-approval.ts`

**Files:**
- Create: `apps/mod/request-approval/request-approval.ts`

**Interfaces:**
- Consumes: `decideApproval` (`eprocApproval.ts`), `syncRequestApproval` + `REQUEST_TIPE_DOKUMEN` + `loadRequestApprovalTimeline` (Task 2), helpers Task 1, `listResponse`/`parsePageLimit` (`fwModuleHelpers.ts`), `errValidate`, `writeAudit` pola plan-approval, `MD_TABLE` jika perlu join metode.
- Produces: default export `{ module_id: 'request-approval', handle }` dengan switch `approval.list` / `approval.get` / `approval.decide`.

Salin kerangka `apps/mod/plan-approval/plan-approval.ts` lalu ganti join dokumen:

**Query dasar list** (ganti `plan_item`/`plan`):

```typescript
let q = knex('approval_tugas as t')
    .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
    .joinRaw(
        'JOIN request r ON r.request_id::text = i.approval_instance_dokumen_id::text AND r.tenant_id = i.tenant_id',
    )
    .leftJoin('fw_users as u', 'u.user_id', 'i.created_by')
    .where({
        't.tenant_id': tenantId,
        't.approval_tugas_user_id': ctx.userId,
        'i.approval_instance_tipe_dokumen': REQUEST_TIPE_DOKUMEN,
    });
```

Filter: `keyword` ILIKE `r.request_judul`, `r.request_nomor` (cek nama kolom nomor di DDL — sering `request_kode` atau `request_nomor`; **samakan dengan `requestList`**). Tahun: kolom yang dipakai list request (`request_tahun` atau year dari `created_at` — **samakan dengan filter request**). Unit: kolom/join yang sama `requestList`. Metode: `leftJoin md_metode` jika tabel ada.

`ownTugas`: sama plan-approval, plus cek `instance.approval_instance_tipe_dokumen === REQUEST_TIPE_DOKUMEN` else `errValidate(REQUEST_APPROVAL_MSG.BUKAN_REQUEST)`.

`approvalGet`: load header request + detail/lingkup ringkas (join yang sudah dipakai `requestGet` — **jangan impor handler request**; query Knex di file ini atau fungsi `loadRequestForApproval(knex, tenantId, requestId)` di `eprocRequestApproval.ts` jika file handler terlalu panjang). Return:

```typescript
{
  tugas: { approval_tugas_id, urutan, status, catatan },
  request: { /* header + kode + hps + unit + metode + pemohon */ },
  approval: await loadRequestApprovalTimeline(knex, tenantId, requestId),
  aktivitas: /* audit_log entity request_id, pola loadPlanAktivitas — copy query dari eprocPlanApproval.loadPlanAktivitas ganti entity */,
  boleh_memutuskan: tugas.approval_tugas_status === 'menunggu',
}
```

`approvalDecide`:

```typescript
await knex.transaction(async (trx) => {
    const { instance } = await ownTugas(trx, tenantId, tugasId, ctx.userId);
    const requestId = String(instance.approval_instance_dokumen_id);
    await decideApproval(trx, ctx, { tugasId, keputusan, catatan });
    const row = await trx('request').where({ tenant_id: tenantId, request_id: requestId }).first();
    if (!row) throw errValidate(REQUEST_APPROVAL_MSG.REQUEST_HILANG);
    const synced = await syncRequestApproval(trx, ctx, tenantId, row, ctx.userId);
    finalStatus = String(synced.request_status);
});
```

Return `{ result: { ok: true, request_id, request_status }, message: decisionMessage(keputusan) }`.

`data_list`: **tidak** didaftarkan di 134. Jangan handle `data.list` kecuali wajib framework — 01-core bilang modul baru wajib `data_list`. **Tambahkan** action `data_list` di skrip 134 (Task 3) yang return `{ ok: true }` atau ping kosong, **atau** daftarkan `data_list` yang alias `approval_list` tanpa filter. **Wajib 01-core:** tambah ke 134:

```sql
('request-approval', 'data_list', 'data', 'list', 'Bootstrap modul', 0, NOW(), NOW()),
```

Handler:

```typescript
case 'data.list':
    return { ok: true };
```

Assign ke grup yang sama. **Edit Task 3 file SQL** jika belum: sisipkan `data_list` sebelum commit Task 3; jika Task 3 sudah commit, tambah `ON CONFLICT` insert di 134 (idempoten UPDATE) pada commit Task 5.

Ringkasan list `summary`: `status_counts` dari `approval_tugas_status`; `hps_menunggu` = SUM `r.request_hps` where tugas `menunggu`; `tahun_options` / `unit_options` / `metode_options`.

Export CSV: **opsional YAGNI** — plan-approval punya Export. **Ikuti acuan:** salin pola export plan-approval jika file-nya ada di list view (client-side dari rows halaman vs API). Cek `PlanApprovalListView` — jika export hit API, tambah action `approval_export` + RBAC. Jika hanya CSV di klien dari filter aktif, **tambah** `approval_export` di handler yang reuse query list tanpa paginasi (limit wajar 5000) agar konsisten server-side. Grup sama. Tambah baris SQL 134.

Cek `plan-approval.ts` apakah ada `approval_export`. Jika **tidak ada**, list view generate CSV di klien — **tiru itu**, jangan tambah action.

- [ ] **Step 1: Implement handler** (tidak ada tes HTTP di repo untuk plan-approval; tes helper sudah cukup). Satu komentar satu baris di atas setiap fungsi bernama (01-core).

- [ ] **Step 2: `npm run lint:modules`** dari root — pastikan tidak impor lintas `apps/mod/request`.

Expected: PASS / 0 isolation errors untuk folder baru.

- [ ] **Step 3: Commit**

```bash
git add apps/mod/request-approval/request-approval.ts docs/database/script/134_insert_request-approval_module.sql
git commit -m "$(cat <<'EOF'
feat(request-approval): handler list get decide sinkron status request

EOF
)"
```

---

### Task 6: UI list + detail (salin `plan-approval`)

**Files:**
- Create (salin lalu sesuaikan):
  - `apps/mod/request-approval/request-approval.vue`
  - `apps/mod/request-approval/request-approval.css`
  - `apps/mod/request-approval/components/RequestApprovalListView.vue`
  - `apps/mod/request-approval/components/RequestApprovalDetailView.vue`
  - `apps/mod/request-approval/components/RefStatusTag.vue`
  - `apps/mod/request-approval/components/RefHighlightText.vue`
  - `apps/mod/request-approval/components/UserAvatar.vue`
  - `apps/mod/request-approval/components/ApprovalTimeline.vue`
  - `apps/mod/request-approval/components/planStatus.js` → **rename** `requestStatus.js` (label tugas menunggu/disetujui/…; **jangan** impor dari plan-approval)

**Interfaces:**
- Consumes: `MODULE_ID = 'request-approval'`; `module(MODULE_ID, 'approval', 'list'|'get'|'decide', payload)`
- Produces: layar rule 25 varian approval (tanpa Tambah): breadcrumb, 4 kartu (Menunggu Anda, Total HPS Menunggu, Disetujui, Ditolak & Revisi), filter, tabel Tinjau, detail hero Setujui/Tolak/Kembalikan.

**Peta salin `plan-approval` → request:**

| plan-approval | request-approval |
|---------------|------------------|
| `module-plan-approval` | `module-request-approval` |
| `PlanApprovalListView` | `RequestApprovalListView` |
| `PlanApprovalDetailView` | `RequestApprovalDetailView` |
| `row.plan_item_nama` / kode paket | `row.request_judul` + `row.request_kode` (atau `request_nomor`) |
| `row.plan_item_pagu` | `row.request_hps` |
| `summary.pagu_menunggu` | `summary.hps_menunggu` |
| Kartu “Total Pagu Menunggu” | “Total HPS Menunggu” |
| `paket` di get | `request` |
| Copy “Paket RUP” | “Purchase Request” |
| `plan_tahun` | tahun PR (kolom yang sama handler) |
| `jenis_pengadaan` filter | **drop** jika PR tidak filter jenis di list request; ganti filter Metode jika list request pakai metode. **Samakan filter dengan `request` list:** tahun, unit, status tugas, keyword. Jangan palsukan jenis jika tidak di-query. |
| `findAuthModuleById` judul dari `fw_modules` | sama, `request-approval` |

Orchestrator `request-approval.vue`: salin `plan-approval.vue` — `goDetail` → `approval_get`; `handleDecide` → `approval_decide` + toast + `goList`.

Detail: kartu hero HPS (bukan Pagu/Terpakai/Saldo RUP). Grid: Informasi PR (judul, kode, unit, metode, HPS, pemohon), ruang lingkup ringkas (tabel item jika `get` mengirim `lingkup`), dokumen kosong-state, timeline, aktivitas. Tombol keputusan hanya jika `boleh_memutuskan`.

CSS: salin `plan-approval.css`; root `.module-request-approval`. Class `pl-*` boleh tetap (token sudah `--drc-*`).

Komentar wajib di atas setiap `ref`/`computed`/`function` (01-core + 04-vue).

- [ ] **Step 1: Salin file komponen kecil** (`RefStatusTag`, `RefHighlightText`, `UserAvatar`, `ApprovalTimeline`) byte-sama dari plan-approval (komponen lokal, boleh identik).

- [ ] **Step 2: Tulis ListView + DetailView + vue + css** sesuai peta. Jangan `module('request')` / `module('plan-approval')`.

- [ ] **Step 3: `npm run verify:module-isolation`** (atau `lint:modules`).

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/mod/request-approval/
git commit -m "$(cat <<'EOF'
feat(request-approval): UI daftar dan detail keputusan approver

EOF
)"
```

---

### Task 7: SPEC + changelog + tautan request

**Files:**
- Create: `docs/modules/request-approval/SPEC.md`
- Create: `docs/modules/request-approval/CHANGELOG.md`
- Modify: `docs/modules/request/SPEC.md` (bagian Hubungan dengan Modul Lain)
- Modify: `docs/modules/request/CHANGELOG.md` (Changed — tautan inbox)
- Modify: `docs/plans/00-overview.md` (baris tabel peta modul)

**Interfaces:**
- Consumes: template `.cursor/skills/eproc-module-spec/template-spec.md`
- Produces: SPEC status Implementasi; flow 5 langkah mirror plan-approval SPEC dengan kata Purchase Request / `request_submit` / flag `request`.

SPEC wajib memuat:

- Tujuan, flow submit → inbox → decide → sync status + release saldo.
- Aktor: `developer`, `approver`, `direksi`, `admin-sistem`.
- Tabel tulis: `approval_tugas`, `approval_instance`, `request` (status), `audit_log`. Baca: `request*`, `md_alur_level`, `fw_users`.
- Hubungan: `request` Knex+_shared; `master-alur-sistem` flag `request`; engine `decideApproval`.
- Action table: `data_list`, `approval_list`, `approval_get`, `approval_decide`.
- Bukan tanggung jawab: form PR, atur alur, notifikasi, OTP publik.

CHANGELOG Added tanggal 2026-09-30.

Overview: sisipkan setelah `request`:

`| \`request-approval\` | 08b approval PR | 1 | Inti |`

- [ ] **Step 1: Tulis SPEC + CHANGELOG lengkap** (bukan stub).

- [ ] **Step 2: Commit**

```bash
git add docs/modules/request-approval docs/modules/request/SPEC.md docs/modules/request/CHANGELOG.md docs/plans/00-overview.md
git commit -m "$(cat <<'EOF'
docs(request-approval): SPEC changelog dan tautan modul request

EOF
)"
```

---

### Task 8: Verifikasi alur ujung-ke-ujung (manual + SQL baca)

**Files:** tidak ada file baru.

**Prasyarat user sudah apply 134 + 135** (+ 120 pejabat dummy). Restart API bila RBAC baru. Login ulang.

Alur uji:

1. Login pemohon yang punya jabatan di rantai Kantor Pusat (bukan dummy kepala, atau staf di bawah Bagian). Username dummy: `dummy.<jabatan_kode>` password = password `akun.demo` (skrip 120).
2. Buat PR di `request-edit`, HPS **< 500 juta**, Simpan & ajukan (`request_submit`).
3. SELECT:

```sql
SELECT t.approval_tugas_user_id, t.approval_tugas_urutan, t.approval_tugas_status, u.username
FROM eproc.approval_tugas t
JOIN eproc.approval_instance i ON i.approval_instance_id = t.approval_instance_id
JOIN eproc.fw_users u ON u.user_id = t.approval_tugas_user_id
WHERE i.approval_instance_tipe_dokumen = 'request'
  AND i.approval_instance_dokumen_id = '<request_id>'
ORDER BY t.approval_tugas_urutan;
```

Expected: urutan 1 status `menunggu` = kepala Bagian; urutan 2 `tertunda` = Direktur. Bukan user pemohon (resolver skip self).

4. Login user tugas 1 → modul Approval Purchase Request → kartu Menunggu ≥ 1 → Tinjau → Setujui.
5. Tugas 2 jadi `menunggu`. Login Direktur → Setujui → `request_status = disetujui`.
6. Ulangi PR HPS **≥ 500 juta** → 3 langkah (+ Dirut).
7. Cabang: pemohon di `CAB-SBY` → alur 2 langkah.

Jika submit error “Alur persetujuan…”: cek `user_jabatan` pemohon + 120. Jika jatuh ke `approval_matrix` (bukan md_alur): flag JSON tidak `'["request"]'` atau instansi pemohon tidak match `KP`.

- [ ] **Step 1:** Agent tidak klaim selesai UI sebelum user apply SQL. Setelah apply: smoke handler dengan tes unit yang sudah ada.

- [ ] **Step 2:** Tidak commit di task ini.

---

## Self-review

**1. Spec coverage**

| Kebutuhan user | Task |
|----------------|------|
| Modul approval PR | 3, 5, 6, 7 |
| Dummy alur seperti RUP | 4, 8 |
| Submit PR → tugas ke user alur | sudah di `requestSubmit`; diaktifkan seed 135 + Task 2 sync decide |
| UI seperti plan-approval | 6 |
| SPEC | 7 |

**2. Placeholder scan:** tidak ada TBD/TODO implement later. Kolom `request_kode` vs `request_nomor` / `request_unit` diinstruksikan **samakan dengan `requestList`** (baca handler saat Task 1 Step 3 dan Task 5) — bukan TBD kosong.

**3. Type consistency:** `REQUEST_TIPE_DOKUMEN` = `'request'` di Task 2 dipakai Task 4 flag, Task 5 where, Task 8 SELECT. `Keputusan` = `approve\|reject\|kembali`. `syncRequestApproval` signature `(knex, ctx, tenantId, row, actorUserId?)`.

**Gap sadar (YAGNI):** notifikasi inbox FW, delegasi UI, tautan OTP publik, export server bila plan-approval juga klien-only.

---

## Eksekusi SQL (pengingat)

Urutan apply setelah kode ada:

1. `docs/database/script/134_insert_request-approval_module.sql`
2. `docs/database/script/135_seed_dummy_alur_request.sql`

Target: `apps/api/.env` → `DB_PG_SCHEMA` (default `eproc`), DB `integra_app`. Contoh user: `bash script/run-pg-sql.sh docs/database/script/134_insert_request-approval_module.sql`

Lalu restart `npm run server:dev` + login ulang.
