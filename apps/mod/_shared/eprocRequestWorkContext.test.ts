import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    resolveActorConfigTenantId,
    resolveActorInstansiId,
    resolveActorTenantId,
    resolveRequestWorkContext,
} from './eprocRequestWorkContext.js';

const USER_ID = 'u1';
const TENANT = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

/** Penempatan A (satu-satunya / pilihan). */
const UJ_A = {
    user_jabatan_id: '11111111-1111-1111-1111-111111111111',
    is_primary: 1,
    jabatan_id: 'j1',
    jabatan: 'Staff',
    jabatan_singkat: 'St',
    jabatan_kode: '01',
    status_kepala: 0,
    level_sort: 1,
    instansi_id: 'i1',
    organisasi_id: 'o1',
    organisasi_kode: 'IT',
    organisasi_nama: 'IT',
    instansi_nama: 'Instansi',
    instansi_kode: 'INS',
};

/** Penempatan B (multi). */
const UJ_B = {
    user_jabatan_id: '22222222-2222-2222-2222-222222222222',
    is_primary: 0,
    jabatan_id: 'j2',
    jabatan: 'Manager',
    jabatan_singkat: 'Mgr',
    jabatan_kode: '02',
    status_kepala: 0,
    level_sort: 2,
    instansi_id: 'i1',
    organisasi_id: 'o2',
    organisasi_kode: 'PG',
    organisasi_nama: 'Pengadaan',
    instansi_nama: 'Instansi',
    instansi_kode: 'INS',
};

/**
 * Knex mock untuk getActorJabatanContext (fw_users + user_jabatan) + tenant organisasi.
 */
function mockKnex(assignments: typeof UJ_A[]): Knex {
    const user = { user_id: USER_ID, username: 'u1', nama: 'User Satu' };

    function query(table: unknown) {
        const name = String(table);
        const isUsers = name.includes('fw_users');
        const isAssign = name.includes('user_jabatan');
        const isOrg = name.includes('organisasi') && !name.includes('user_jabatan');
        const isInst = name.includes('instansi') && !name.includes('user_');

        const api: Record<string, unknown> = {
            innerJoin() {
                return api;
            },
            leftJoin() {
                return api;
            },
            where() {
                return api;
            },
            orderBy() {
                return api;
            },
            select() {
                return api;
            },
            first: async () => {
                if (isUsers) return user;
                if (isOrg || isInst) return { tenant_id: TENANT };
                return assignments[0] ?? null;
            },
            then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
                const rows = isUsers ? [user] : isAssign ? assignments : [];
                return Promise.resolve(rows).then(resolve, reject);
            },
        };
        return api;
    }

    const fn = query as unknown as Knex & {
        raw: (s: string) => string;
        schema: { hasTable: (n: string) => Promise<boolean> };
    };
    fn.raw = (s: string) => s;
    fn.schema = {
        hasTable: async (n: string) =>
            n === 'user_jabatan' || n === 'organisasi' || n === 'instansi' || n === 'jabatan' || n === 'fw_users',
    };
    return fn;
}

describe('resolveRequestWorkContext', () => {
    it('gagal bila tidak ada penempatan aktif', async () => {
        const knex = mockKnex([]);
        await assert.rejects(
            () => resolveRequestWorkContext(knex, { userId: USER_ID }, {}),
            /penempatan jabatan aktif/i,
        );
    });

    it('otomatis bila hanya satu penempatan', async () => {
        const knex = mockKnex([UJ_A]);
        const work = await resolveRequestWorkContext(knex, { userId: USER_ID }, {});
        assert.equal(work.user_jabatan_id, UJ_A.user_jabatan_id);
        assert.equal(work.organisasi_id, 'o1');
        assert.equal(work.config_tenant_id, TENANT);
        assert.equal(work.user_id, USER_ID);
    });

    it('wajib user_jabatan_id bila lebih dari satu penempatan', async () => {
        const knex = mockKnex([UJ_A, UJ_B]);
        await assert.rejects(
            () => resolveRequestWorkContext(knex, { userId: USER_ID }, {}),
            /pilih jabatan/i,
        );
    });

    it('resolve penempatan yang diminta bila valid', async () => {
        const knex = mockKnex([UJ_A, UJ_B]);
        const work = await resolveRequestWorkContext(knex, { userId: USER_ID }, {
            user_jabatan_id: UJ_B.user_jabatan_id,
        });
        assert.equal(work.organisasi_id, 'o2');
        assert.equal(work.jabatan_nama, 'Manager');
        assert.equal(work.jabatan_id, 'j2');
    });

    it('menolak id jabatan yang tidak ada di daftar user', async () => {
        const knex = mockKnex([UJ_A]);
        await assert.rejects(
            () =>
                resolveRequestWorkContext(knex, { userId: USER_ID }, {
                    user_jabatan_id: '99999999-9999-9999-9999-999999999999',
                }),
            /tidak ditemukan/i,
        );
    });
});

describe('resolveActorConfigTenantId', () => {
    it('mengambil tenant dari organisasi penempatan jabatan', async () => {
        const knex = mockKnex([UJ_A]);
        const tid = await resolveActorConfigTenantId(knex, USER_ID, UJ_A.user_jabatan_id);
        assert.equal(tid, TENANT);
    });
});

describe('resolveActorTenantId', () => {
    it('membaca user_jabatan_id dari params payload', async () => {
        const knex = mockKnex([UJ_A, UJ_B]);
        const tid = await resolveActorTenantId(knex, USER_ID, {
            user_jabatan_id: UJ_B.user_jabatan_id,
        });
        assert.equal(tid, TENANT);
    });

    it('otomatis bila satu penempatan tanpa params', async () => {
        const knex = mockKnex([UJ_A]);
        const tid = await resolveActorTenantId(knex, USER_ID, {});
        assert.equal(tid, TENANT);
    });
});

describe('resolveActorInstansiId', () => {
    it('mengembalikan instansi_id penempatan yang diminta', async () => {
        const knex = mockKnex([UJ_A, UJ_B]);
        const id = await resolveActorInstansiId(knex, USER_ID, {
            user_jabatan_id: UJ_B.user_jabatan_id,
        });
        assert.equal(id, UJ_B.instansi_id);
    });

    it('otomatis bila satu penempatan tanpa params', async () => {
        const knex = mockKnex([UJ_A]);
        const id = await resolveActorInstansiId(knex, USER_ID, {});
        assert.equal(id, UJ_A.instansi_id);
    });
});
