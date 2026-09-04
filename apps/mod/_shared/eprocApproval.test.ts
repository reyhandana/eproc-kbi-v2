import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    createPublicLink,
    decideApproval,
    listPendingForUser,
    startApproval,
} from './eprocApproval.js';
import type { EprocCtx } from './eprocTenant.js';

const TENANT_UUID = '11111111-1111-4111-8111-111111111111';
const MATRIX_ID = '33333333-3333-4333-8333-333333333333';
const LEVEL_ID = '44444444-4444-4444-8444-444444444444';
const INSTANCE_ID = '55555555-5555-4555-8555-555555555555';
const DOKUMEN_ID = '66666666-6666-4666-8666-666666666666';
const TUGAS_ID = '77777777-7777-4777-8777-777777777777';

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
}): Knex {
    const store = {
        approval_matrix: [...(initial.matrix ?? [])],
        approval_level: [...(initial.levels ?? [])],
        approval_instance: [...(initial.instances ?? [])],
        approval_tugas: [...(initial.tugas ?? [])],
        fw_group_has_users: [...(initial.groupUsers ?? [])],
    };

    const clone = <T>(rows: T[]): T[] => rows.map((r) => ({ ...r }));

    function query(table: string) {
        const state: {
            filters: Array<(row: MockRow) => boolean>;
            order?: { col: string; dir: 'asc' | 'desc' };
            limitN?: number;
            countAlias?: string;
        } = { filters: [] };

        const api = {
            where(filter: Record<string, unknown> | ((row: MockRow) => boolean)) {
                if (typeof filter === 'function') {
                    state.filters.push(filter);
                } else {
                    state.filters.push((row) =>
                        Object.entries(filter).every(([k, v]) => row[k] === v),
                    );
                }
                return api;
            },
            andWhere(col: string, op: string, val: unknown) {
                if (op === '=') {
                    state.filters.push((row) => row[col] === val);
                }
                return api;
            },
            orderBy(col: string, dir: 'asc' | 'desc' = 'asc') {
                state.order = { col, dir };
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
            if (state.order) {
                const { col, dir } = state.order;
                out.sort((a, b) => {
                    const av = a[col] as number | string;
                    const bv = b[col] as number | string;
                    if (av === bv) return 0;
                    const cmp = av > bv ? 1 : -1;
                    return dir === 'asc' ? cmp : -cmp;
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
        assert.equal(store.approval_tugas[0]?.approval_tugas_kanal, 'in_app');
        assert.equal(result.approval_instance_id, store.approval_instance[0]?.approval_instance_id);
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
    it('menolak keputusan ganda pada tugas final', async () => {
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
                    approval_tugas_id: '88888888-8888-4888-8888-888888888888',
                    tenant_id: TENANT_UUID,
                    approval_instance_id: INSTANCE_ID,
                    approval_tugas_urutan: 2,
                    approval_tugas_user_id: 'approver-2',
                    approval_tugas_status: 'menunggu',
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
    it('melempar belum aktif (Fase 2)', async () => {
        await assert.rejects(() => createPublicLink(), /ERR_VALIDATE_422: belum aktif/);
    });
});
