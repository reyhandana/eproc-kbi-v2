import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    createPublicLink,
    decideApproval,
    getPublicApprovalInfo,
    listPendingForUser,
    startApproval,
    verifyPublicOtpAndDecide,
} from './eprocApproval.js';
import type { EprocCtx } from './eprocTenant.js';

const TENANT_UUID = '11111111-1111-4111-8111-111111111111';
const MATRIX_ID = '33333333-3333-4333-8333-333333333333';
const LEVEL_ID = '44444444-4444-4444-8444-444444444444';
const INSTANCE_ID = '55555555-5555-4555-8555-555555555555';
const DOKUMEN_ID = '66666666-6666-4666-8666-666666666666';
const TUGAS_ID = '77777777-7777-4777-8777-777777777777';

const TUGAS_ID_L2 = '88888888-8888-4888-8888-888888888888';

/** Context mock tenant + user approver. */
function ctx(userId: string): EprocCtx {
    return {
        userId,
        user: {
            user_id: userId,
            meta: { tenant_id: TENANT_UUID },
        },
    };
}

type MockRow = Record<string, unknown>;

/** Knex mock in-memory untuk alur approval MVP. */
function createApprovalKnexMock(initial: {
    matrix?: MockRow[];
    levels?: MockRow[];
    instances?: MockRow[];
    tugas?: MockRow[];
    groupUsers?: MockRow[];
    userJabatan?: MockRow[];
    delegasi?: MockRow[];
    tautanPublik?: MockRow[];
}): Knex {
    const store = {
        approval_matrix: [...(initial.matrix ?? [])],
        approval_level: [...(initial.levels ?? [])],
        approval_instance: [...(initial.instances ?? [])],
        approval_tugas: [...(initial.tugas ?? [])],
        fw_group_has_users: [...(initial.groupUsers ?? [])],
        user_jabatan: [...(initial.userJabatan ?? [])],
        approval_delegasi: [...(initial.delegasi ?? [])],
        approval_tautan_publik: [...(initial.tautanPublik ?? [])],
    };

    const clone = <T>(rows: T[]): T[] => rows.map((r) => ({ ...r }));

    /** Bandingkan nilai kolom dengan operator Knex sederhana. */
    function matchOp(rowVal: unknown, op: string, cmpVal: unknown): boolean {
        const left = rowVal instanceof Date ? rowVal.getTime() : rowVal;
        const right = cmpVal instanceof Date ? cmpVal.getTime() : cmpVal;
        if (op === '=') return left === right;
        if (op === '<') return (left as number) < (right as number);
        if (op === '<=') return (left as number) <= (right as number);
        if (op === '>') return (left as number) > (right as number);
        if (op === '>=') return (left as number) >= (right as number);
        return false;
    }

    function query(table: string) {
        const state: {
            filters: Array<(row: MockRow) => boolean>;
            order: Array<{ col: string; dir: 'asc' | 'desc' }>;
            limitN?: number;
            countAlias?: string;
        } = { filters: [], order: [] };

        const api = {
            where(
                filter: Record<string, unknown> | string | ((row: MockRow) => boolean),
                op?: string,
                val?: unknown,
            ) {
                if (typeof filter === 'function') {
                    state.filters.push(filter);
                } else if (typeof filter === 'string' && op !== undefined) {
                    const col = filter;
                    state.filters.push((row) => matchOp(row[col], op, val));
                } else if (typeof filter === 'object') {
                    state.filters.push((row) =>
                        Object.entries(filter).every(([k, v]) => row[k] === v),
                    );
                }
                return api;
            },
            andWhere(col: string, op: string, val: unknown) {
                state.filters.push((row) => matchOp(row[col], op, val));
                return api;
            },
            whereNot(col: string, val: unknown) {
                state.filters.push((row) => row[col] !== val);
                return api;
            },
            whereIn(col: string, vals: unknown[]) {
                const set = new Set(vals);
                state.filters.push((row) => set.has(row[col]));
                return api;
            },
            whereNotIn(col: string, vals: unknown[]) {
                const set = new Set(vals);
                state.filters.push((row) => !set.has(row[col]));
                return api;
            },
            orderBy(col: string, dir: 'asc' | 'desc' = 'asc') {
                state.order.push({ col, dir });
                return api;
            },
            limit(n: number) {
                state.limitN = n;
                return api;
            },
            count(expr: string) {
                const alias = expr.split(' as ')[1]?.trim() ?? 'total';
                state.countAlias = alias;
                return api;
            },
            update(patch: MockRow) {
                const target = store[table as keyof typeof store] as MockRow[];
                const matched = target.filter((row) => state.filters.every((fn) => fn(row)));
                for (const row of matched) {
                    Object.assign(row, patch);
                }
                return Promise.resolve(matched.length);
            },
            del() {
                const target = store[table as keyof typeof store] as MockRow[];
                const before = target.length;
                const kept = target.filter((row) => !state.filters.every((fn) => fn(row)));
                target.length = 0;
                target.push(...kept);
                return Promise.resolve(before - kept.length);
            },
            async first(): Promise<MockRow | undefined> {
                if (state.countAlias) {
                    return { [state.countAlias]: apply().length };
                }
                const rows = apply();
                return rows[0];
            },
            select(_cols?: string[] | string) {
                return api;
            },
            async then(
                resolve: (rows: MockRow[] | MockRow) => void,
                reject?: (err: unknown) => void,
            ): Promise<void> {
                try {
                    if (state.countAlias) {
                        resolve({ [state.countAlias]: apply().length });
                        return;
                    }
                    resolve(apply());
                } catch (err) {
                    reject?.(err);
                }
            },
        };

        function apply(): MockRow[] {
            const rows = clone(store[table as keyof typeof store] ?? []);
            let out = rows.filter((row) => state.filters.every((fn) => fn(row)));
            if (state.order.length) {
                out.sort((a, b) => {
                    for (const { col, dir } of state.order) {
                        const av = a[col] as number | string;
                        const bv = b[col] as number | string;
                        if (av === bv) continue;
                        const cmp = av > bv ? 1 : -1;
                        return dir === 'asc' ? cmp : -cmp;
                    }
                    return 0;
                });
            }
            if (state.limitN !== undefined) {
                out = out.slice(0, state.limitN);
            }
            return out;
        }

        return api;
    }

    const knexFn = ((table: string) => {
        const builder = query(table);
        return {
            ...builder,
            insert(row: MockRow | MockRow[]) {
                const rows = Array.isArray(row) ? row : [row];
                const target = store[table as keyof typeof store] as MockRow[];
                for (const r of rows) {
                    target.push({ ...r });
                }
                return {
                    returning(_cols?: string) {
                        return Promise.resolve(rows);
                    },
                };
            },
        };
    }) as unknown as Knex;

    (knexFn as unknown as { __store: typeof store }).__store = store;
    Object.assign(knexFn, {
        isTransaction: false,
        // Alur master (md_alur) tidak tersedia di mock → startApproval jatuh ke approval_matrix (fallback).
        schema: {
            hasTable: async () => false,
            hasColumn: async () => false,
        },
        transaction(fn: (trx: Knex) => Promise<unknown>) {
            return fn(knexFn);
        },
    });
    return knexFn;
}

describe('startApproval', () => {
    it('membuat instance dan tugas per level matrix', async () => {
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'user',
                    approval_level_referensi: 'approver-1',
                },
            ],
        });

        const result = await startApproval(knex, ctx('submitter-1'), {
            tipeDokumen: 'usulan',
            dokumenId: DOKUMEN_ID,
            snapshot: { nominal: 1000 },
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_instance.length, 1);
        assert.equal(store.approval_tugas.length, 1);
        assert.equal(store.approval_instance[0]?.approval_instance_status, 'menunggu');
        assert.deepEqual(store.approval_instance[0]?.approval_instance_snapshot, { nominal: 1000 });
        assert.equal(store.approval_tugas[0]?.approval_tugas_user_id, 'approver-1');
        assert.equal(store.approval_tugas[0]?.approval_tugas_status, 'menunggu');
        assert.equal(store.approval_tugas[0]?.approval_tugas_kanal, 'in_app');
        assert.equal(result.approval_instance_id, store.approval_instance[0]?.approval_instance_id);
    });

    it('level pertama menunggu, level berikutnya tertunda (sequential)', async () => {
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'user',
                    approval_level_referensi: 'approver-1',
                },
                {
                    approval_level_id: '99999999-9999-4999-8999-999999999999',
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 2,
                    approval_level_tipe: 'user',
                    approval_level_referensi: 'approver-2',
                },
            ],
        });

        await startApproval(knex, ctx('submitter-1'), {
            tipeDokumen: 'usulan',
            dokumenId: DOKUMEN_ID,
            snapshot: {},
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas.length, 2);
        assert.equal(store.approval_tugas[0]?.approval_tugas_status, 'menunggu');
        assert.equal(store.approval_tugas[1]?.approval_tugas_status, 'tertunda');
    });

    it('resolve approver dari group (approval_level_tipe group)', async () => {
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'group',
                    approval_level_referensi: 'ops-admin',
                },
            ],
            groupUsers: [{ group_id: 'ops-admin', user_id: 'group-user-1' }],
        });

        await startApproval(knex, ctx('submitter-1'), {
            tipeDokumen: 'usulan',
            dokumenId: DOKUMEN_ID,
            snapshot: {},
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_user_id, 'group-user-1');
    });

    it('menolak group tanpa anggota (422)', async () => {
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'group',
                    approval_level_referensi: 'empty-group',
                },
            ],
            groupUsers: [],
        });

        await assert.rejects(
            () =>
                startApproval(knex, ctx('submitter-1'), {
                    tipeDokumen: 'usulan',
                    dokumenId: DOKUMEN_ID,
                    snapshot: {},
                }),
            /ERR_VALIDATE_422: approver level approval tidak ditemukan/,
        );
    });

    it('resolve approver dari jabatan (pejabat is_primary)', async () => {
        const jabatanId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'jabatan',
                    approval_level_referensi: jabatanId,
                },
            ],
            userJabatan: [
                {
                    user_jabatan_id: 'uj-2',
                    jabatan_id: jabatanId,
                    user_id: 'staff-1',
                    active: 1,
                    is_primary: 0,
                },
                {
                    user_jabatan_id: 'uj-1',
                    jabatan_id: jabatanId,
                    user_id: 'kepala-1',
                    active: 1,
                    is_primary: 1,
                },
            ],
        });

        await startApproval(knex, ctx('submitter-1'), {
            tipeDokumen: 'usulan',
            dokumenId: DOKUMEN_ID,
            snapshot: {},
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_user_id, 'kepala-1');
    });

    it('menolak jabatan tanpa pejabat aktif (422)', async () => {
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'jabatan',
                    approval_level_referensi: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                },
            ],
            userJabatan: [],
        });

        await assert.rejects(
            () =>
                startApproval(knex, ctx('submitter-1'), {
                    tipeDokumen: 'usulan',
                    dokumenId: DOKUMEN_ID,
                    snapshot: {},
                }),
            /ERR_VALIDATE_422: approver level approval tidak ditemukan/,
        );
    });

    it('menolak bila instance aktif sudah ada untuk dokumen yang sama', async () => {
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: MATRIX_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: MATRIX_ID,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'user',
                    approval_level_referensi: 'approver-1',
                },
            ],
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_tipe_dokumen: 'usulan',
                    approval_instance_dokumen_id: DOKUMEN_ID,
                    approval_instance_status: 'menunggu',
                },
            ],
        });

        await assert.rejects(
            () =>
                startApproval(knex, ctx('submitter-1'), {
                    tipeDokumen: 'usulan',
                    dokumenId: DOKUMEN_ID,
                    snapshot: {},
                }),
            /ERR_VALIDATE_422: instance approval aktif sudah ada/,
        );
    });

    it('memilih matrix deterministik (approval_matrix_id ASC) bila ada dua matrix', async () => {
        const matrixA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const matrixB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        const knex = createApprovalKnexMock({
            matrix: [
                {
                    approval_matrix_id: matrixB,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
                {
                    approval_matrix_id: matrixA,
                    tenant_id: TENANT_UUID,
                    approval_matrix_tipe_dokumen: 'usulan',
                },
            ],
            levels: [
                {
                    approval_level_id: LEVEL_ID,
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: matrixA,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'user',
                    approval_level_referensi: 'matrix-a-approver',
                },
                {
                    approval_level_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                    tenant_id: TENANT_UUID,
                    approval_matrix_id: matrixB,
                    approval_level_urutan: 1,
                    approval_level_tipe: 'user',
                    approval_level_referensi: 'matrix-b-approver',
                },
            ],
        });

        await startApproval(knex, ctx('submitter-1'), {
            tipeDokumen: 'usulan',
            dokumenId: DOKUMEN_ID,
            snapshot: {},
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_user_id, 'matrix-a-approver');
    });

    it('menolak bila matrix tidak ditemukan', async () => {
        const knex = createApprovalKnexMock({});
        await assert.rejects(
            () =>
                startApproval(knex, ctx('submitter-1'), {
                    tipeDokumen: 'usulan',
                    dokumenId: DOKUMEN_ID,
                    snapshot: {},
                }),
            /ERR_VALIDATE_422/,
        );
    });
});

describe('decideApproval', () => {
    it('menolak keputusan ganda pada tugas final (race / sudah diputuskan)', async () => {
        const knex = createApprovalKnexMock({
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'disetujui',
                },
            ],
        });

        await assert.rejects(
            () =>
                decideApproval(knex, ctx('approver-1'), {
                    tugasId: TUGAS_ID,
                    keputusan: 'approve',
                    catatan: 'ok',
                }),
            /ERR_VALIDATE_422/,
        );
    });

    it('menutup instance disetujui bila semua level disetujui', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
            ],
        });

        await decideApproval(knex, ctx('approver-1'), {
            tugasId: TUGAS_ID,
            keputusan: 'approve',
            catatan: 'setuju',
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_status, 'disetujui');
        assert.equal(store.approval_instance[0]?.approval_instance_status, 'disetujui');
    });

    it('menolak level 2 sebelum level 1 selesai (sequential gate)', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
                {
                    approval_tugas_id: TUGAS_ID_L2,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 2,
                    approval_tugas_user_id: 'approver-2',
                    approval_tugas_status: 'menunggu',
                },
            ],
        });

        await assert.rejects(
            () =>
                decideApproval(knex, ctx('approver-2'), {
                    tugasId: TUGAS_ID_L2,
                    keputusan: 'approve',
                }),
            /ERR_VALIDATE_422: level approval sebelumnya belum selesai/,
        );
    });

    it('mengaktifkan level berikutnya setelah approve level 1', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
                {
                    approval_tugas_id: TUGAS_ID_L2,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 2,
                    approval_tugas_user_id: 'approver-2',
                    approval_tugas_status: 'tertunda',
                },
            ],
        });

        await decideApproval(knex, ctx('approver-1'), {
            tugasId: TUGAS_ID,
            keputusan: 'approve',
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_status, 'disetujui');
        assert.equal(store.approval_tugas[1]?.approval_tugas_status, 'menunggu');
        assert.equal(store.approval_instance[0]?.approval_instance_status, 'menunggu');
    });

    it('reject menutup instance tanpa mengaktifkan level berikutnya', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
                {
                    approval_tugas_id: TUGAS_ID_L2,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 2,
                    approval_tugas_user_id: 'approver-2',
                    approval_tugas_status: 'tertunda',
                },
            ],
        });

        await decideApproval(knex, ctx('approver-1'), {
            tugasId: TUGAS_ID,
            keputusan: 'reject',
            catatan: 'tidak setuju',
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_instance[0]?.approval_instance_status, 'ditolak');
        assert.equal(store.approval_tugas[1]?.approval_tugas_status, 'dilewati');
    });

    it('kembali menutup instance dan menandai level berikutnya dilewati', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
                {
                    approval_tugas_id: TUGAS_ID_L2,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 2,
                    approval_tugas_user_id: 'approver-2',
                    approval_tugas_status: 'tertunda',
                },
            ],
        });

        await decideApproval(knex, ctx('approver-1'), {
            tugasId: TUGAS_ID,
            keputusan: 'kembali',
            catatan: 'perbaiki',
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_instance[0]?.approval_instance_status, 'dikembalikan');
        assert.equal(store.approval_tugas[1]?.approval_tugas_status, 'dilewati');
    });

    it('menolak keputusan di luar whitelist (422)', async () => {
        const knex = createApprovalKnexMock({
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
            ],
        });

        await assert.rejects(
            () =>
                decideApproval(knex, ctx('approver-1'), {
                    tugasId: TUGAS_ID,
                    keputusan: 'bogus' as 'approve',
                }),
            /ERR_VALIDATE_422: keputusan approval tidak valid/,
        );
    });

    it('delegasi aktif boleh memutuskan tugas pemilik', async () => {
        const now = new Date();
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
            ],
            delegasi: [
                {
                    tenant_id: TENANT_UUID,
                    user_id_pendelegasi: 'approver-1',
                    user_id_delegasi: 'delegate-1',
                    approval_delegasi_mulai: new Date(now.getTime() - 86_400_000),
                    approval_delegasi_selesai: new Date(now.getTime() + 86_400_000),
                },
            ],
        });

        await decideApproval(knex, ctx('delegate-1'), {
            tugasId: TUGAS_ID,
            keputusan: 'approve',
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_status, 'disetujui');
    });

    it('non-owner non-delegate ditolak', async () => {
        const knex = createApprovalKnexMock({
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                },
            ],
            delegasi: [],
        });

        await assert.rejects(
            () =>
                decideApproval(knex, ctx('intruder-1'), {
                    tugasId: TUGAS_ID,
                    keputusan: 'approve',
                }),
            /ERR_VALIDATE_422: tugas approval bukan milik user/,
        );
    });
});

describe('listPendingForUser', () => {
    it('mengembalikan tugas menunggu milik user login', async () => {
        const knex = createApprovalKnexMock({
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                    approval_tugas_kanal: 'in_app',
                    approval_tugas_catatan: null,
                },
                {
                    approval_tugas_id: TUGAS_ID_L2,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 2,
                    approval_tugas_user_id: 'approver-2',
                    approval_tugas_status: 'tertunda',
                    approval_tugas_kanal: 'in_app',
                    approval_tugas_catatan: null,
                },
            ],
        });

        const rows = await listPendingForUser(knex, ctx('approver-1'));
        assert.equal(rows.length, 1);
        assert.equal(rows[0]?.approval_tugas_id, TUGAS_ID);
    });
});

describe('createPublicLink', () => {
    it('membuat tautan OTP dan mengubah kanal tugas ke public_otp', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_tipe_dokumen: 'usulan',
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                    approval_tugas_kanal: 'in_app',
                },
            ],
        });

        const result = await createPublicLink(knex, ctx('admin-1'), {
            approvalTugasId: TUGAS_ID,
            ttlMinutes: 30,
            otpLength: 6,
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tautan_publik.length, 1);
        assert.equal(store.approval_tautan_publik[0]?.approval_tautan_token, result.token);
        assert.match(result.otp, /^\d{6}$/);
        assert.equal(result.public_path, `/public/approval/${result.token}`);
        assert.equal(store.approval_tugas[0]?.approval_tugas_kanal, 'public_otp');
        assert.notEqual(
            store.approval_tautan_publik[0]?.approval_tautan_otp_hash,
            result.otp,
        );
    });

    it('menolak tugas bukan status menunggu', async () => {
        const knex = createApprovalKnexMock({
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'tertunda',
                    approval_tugas_kanal: 'in_app',
                },
            ],
        });

        await assert.rejects(
            () =>
                createPublicLink(knex, ctx('admin-1'), {
                    approvalTugasId: TUGAS_ID,
                }),
            /ERR_VALIDATE_422: tugas approval tidak menunggu keputusan/,
        );
    });
});

describe('verifyPublicOtpAndDecide', () => {
    it('memutuskan approval via OTP valid tanpa cek kepemilikan in-app', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                    approval_tugas_kanal: 'public_otp',
                },
            ],
        });

        const link = await createPublicLink(knex, ctx('admin-1'), {
            approvalTugasId: TUGAS_ID,
        });

        await verifyPublicOtpAndDecide(knex, {
            token: link.token,
            otp: link.otp,
            decision: 'approve',
            actorLabel: 'Approver Eksternal',
            catatan: 'setuju',
        });

        const store = (knex as unknown as { __store: Record<string, MockRow[]> }).__store;
        assert.equal(store.approval_tugas[0]?.approval_tugas_status, 'disetujui');
        assert.equal(store.approval_instance[0]?.approval_instance_status, 'disetujui');
        assert.equal(store.approval_tugas[0]?.approval_tugas_catatan, '[Approver Eksternal] setuju');
        assert.equal(store.approval_tautan_publik[0]?.approved_by, 'approver-1');
    });

    it('menolak OTP salah dengan pesan generik', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                    approval_tugas_kanal: 'public_otp',
                },
            ],
        });

        const link = await createPublicLink(knex, ctx('admin-1'), {
            approvalTugasId: TUGAS_ID,
        });

        await assert.rejects(
            () =>
                verifyPublicOtpAndDecide(knex, {
                    token: link.token,
                    otp: '000000',
                    decision: 'approve',
                }),
            /ERR_VALIDATE_422: tautan atau kode OTP tidak valid/,
        );
    });
});

describe('getPublicApprovalInfo', () => {
    it('mengembalikan metadata non-sensitif dari token', async () => {
        const knex = createApprovalKnexMock({
            instances: [
                {
                    approval_instance_id: INSTANCE_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_tipe_dokumen: 'usulan',
                    approval_instance_status: 'menunggu',
                },
            ],
            tugas: [
                {
                    approval_tugas_id: TUGAS_ID,
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 1,
                    approval_tugas_user_id: 'approver-1',
                    approval_tugas_status: 'menunggu',
                    approval_tugas_kanal: 'in_app',
                },
            ],
        });

        const link = await createPublicLink(knex, ctx('admin-1'), {
            approvalTugasId: TUGAS_ID,
        });

        const info = await getPublicApprovalInfo(knex, link.token);
        assert.equal(info.token, link.token);
        assert.equal(info.approval_instance_tipe_dokumen, 'usulan');
        assert.equal(info.kanal, 'public_otp');
    });
});
