import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    buildUserDomainContextForBoot,
    getStrukturUserContext,
    listStrukturJabatan,
    parseStrukturJabatanListFlag,
    parseStrukturUserFlag,
    pickPrimaryAssignment,
    type StrukturUserJabatanRow,
} from './eprocStruktur.js';

const USER_ID = 'user-1';
const JABATAN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const INSTANSI_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const UJ_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

/** Baris penugasan untuk tes pick primary. */
function assignment(partial: Partial<StrukturUserJabatanRow> = {}): StrukturUserJabatanRow {
    return {
        user_jabatan_id: UJ_ID,
        jabatan_id: JABATAN_ID,
        jabatan: 'Kepala Divisi',
        jabatan_singkat: 'Kadiv',
        jabatan_kode: '01.01',
        status_kepala: 1,
        level_sort: 1,
        is_primary: 0,
        organisasi_id: ORG_ID,
        organisasi_kode: '01',
        organisasi_nama: 'Divisi TI',
        instansi_id: INSTANSI_ID,
        instansi_nama: 'PT Contoh',
        instansi_kode: 'CNTH',
        ...partial,
    };
}

describe('parseStrukturUserFlag', () => {
    it('default primary untuk nilai kosong', () => {
        assert.equal(parseStrukturUserFlag(null), 'primary');
        assert.equal(parseStrukturUserFlag(''), 'primary');
        assert.equal(parseStrukturUserFlag('active'), 'primary');
    });

    it('menerima all', () => {
        assert.equal(parseStrukturUserFlag('ALL'), 'all');
    });
});

describe('parseStrukturJabatanListFlag', () => {
    it('default unit', () => {
        assert.equal(parseStrukturJabatanListFlag(undefined), 'unit');
    });

    it('menerima instansi', () => {
        assert.equal(parseStrukturJabatanListFlag('instansi'), 'instansi');
    });
});

describe('pickPrimaryAssignment', () => {
    it('mengembalikan null jika kosong', () => {
        assert.equal(pickPrimaryAssignment([]), null);
    });

    it('memilih is_primary=1 bila ada', () => {
        const rows = [
            assignment({ user_jabatan_id: 'a', is_primary: 0 }),
            assignment({ user_jabatan_id: 'b', is_primary: 1, jabatan: 'Utama' }),
        ];
        const picked = pickPrimaryAssignment(rows);
        assert.equal(picked?.user_jabatan_id, 'b');
        assert.equal(picked?.jabatan, 'Utama');
    });

    it('fallback baris pertama jika tidak ada primary', () => {
        const rows = [assignment({ user_jabatan_id: 'a' }), assignment({ user_jabatan_id: 'b' })];
        assert.equal(pickPrimaryAssignment(rows)?.user_jabatan_id, 'a');
    });
});

describe('listStrukturJabatan', () => {
    it('menolak flag unit tanpa organisasi_id', async () => {
        await assert.rejects(
            () => listStrukturJabatan({} as Knex, { flag: 'unit' }),
            /ERR_VALIDATE_422: Unit kerja wajib dipilih/,
        );
    });

    it('menolak flag instansi tanpa instansi_id', async () => {
        await assert.rejects(
            () => listStrukturJabatan({} as Knex, { flag: 'instansi' }),
            /ERR_VALIDATE_422: Instansi wajib dipilih/,
        );
    });
});

/** Knex mock: fw_users.first + user_jabatan chain → rows. */
function createStrukturKnexMock(opts: {
    user?: { user_id: string; username: string; nama: string } | null;
    assignments?: Record<string, unknown>[];
}): Knex {
    const user = opts.user === undefined
        ? { user_id: USER_ID, username: 'demo', nama: 'Demo User' }
        : opts.user;
    const assignments = opts.assignments ?? [];

    function query(table: string) {
        const isUsers = String(table).includes('fw_users');
        const isAssign = String(table).includes('user_jabatan');
        const rows = isUsers ? (user ? [user] : []) : isAssign ? assignments : [];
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
            first: async () => (isUsers ? user : rows[0] ?? null),
            then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
                return Promise.resolve(isUsers ? user : rows).then(resolve, reject);
            },
        };
        return api;
    }

    const fn = query as unknown as Knex & { raw: (s: string) => string; schema: { hasTable: () => Promise<boolean> } };
    fn.raw = (s: string) => s;
    fn.schema = { hasTable: async () => true };
    return fn;
}

describe('getStrukturUserContext', () => {
    it('mengembalikan konteks kosong jika user tidak punya jabatan aktif', async () => {
        const knex = createStrukturKnexMock({ assignments: [] });
        const ctx = await getStrukturUserContext(knex, { user_id: USER_ID });
        assert.equal(ctx.user_id, USER_ID);
        assert.equal(ctx.jabatan_id, null);
        assert.equal(ctx.organisasi_id, null);
        assert.equal(ctx.instansi_id, null);
    });

    it('mengisi jabatan utama dari is_primary', async () => {
        const knex = createStrukturKnexMock({
            assignments: [
                {
                    user_jabatan_id: 'x',
                    is_primary: 0,
                    jabatan_id: 'other',
                    jabatan: 'Staff',
                    jabatan_singkat: 'St',
                    jabatan_kode: '02',
                    status_kepala: 0,
                    level_sort: 2,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Divisi TI',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
                {
                    user_jabatan_id: UJ_ID,
                    is_primary: 1,
                    jabatan_id: JABATAN_ID,
                    jabatan: 'Kepala Divisi',
                    jabatan_singkat: 'Kadiv',
                    jabatan_kode: '01.01',
                    status_kepala: 1,
                    level_sort: 1,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Divisi TI',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
            ],
        });
        const ctx = await getStrukturUserContext(knex, { user_id: USER_ID, flag: 'primary' });
        assert.equal(ctx.jabatan_id, JABATAN_ID);
        assert.equal(ctx.user_jabatan_id, UJ_ID);
        assert.equal(ctx.jabatan, 'Kepala Divisi');
        assert.equal(ctx.organisasi_id, ORG_ID);
        assert.equal(ctx.instansi_id, INSTANSI_ID);
        assert.equal(ctx.jabatan_list, undefined);
    });

    it('menyertakan jabatan_list jika flag=all', async () => {
        const knex = createStrukturKnexMock({
            assignments: [
                {
                    user_jabatan_id: UJ_ID,
                    is_primary: 1,
                    jabatan_id: JABATAN_ID,
                    jabatan: 'Kepala Divisi',
                    jabatan_singkat: null,
                    jabatan_kode: '01',
                    status_kepala: 1,
                    level_sort: 1,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Divisi TI',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
            ],
        });
        const ctx = await getStrukturUserContext(knex, { user_id: USER_ID, flag: 'all' });
        assert.equal(ctx.jabatan_list?.length, 1);
    });
});

describe('buildUserDomainContextForBoot', () => {
    it('mengisi instansi/jabatan/organisasi dari penugasan utama', async () => {
        const knex = createStrukturKnexMock({
            assignments: [
                {
                    user_jabatan_id: UJ_ID,
                    is_primary: 1,
                    jabatan_id: JABATAN_ID,
                    jabatan: 'Kepala Divisi',
                    jabatan_singkat: 'Kadiv',
                    jabatan_kode: '01.01',
                    status_kepala: 1,
                    level_sort: 1,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Divisi TI',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
            ],
        });
        const boot = await buildUserDomainContextForBoot(knex, USER_ID, { user_id: USER_ID });
        assert.equal(boot.jabatan?.jabatan_id, JABATAN_ID);
        assert.equal(boot.organisasi?.organisasi_id, ORG_ID);
        assert.equal(boot.instansi?.instansi_id, INSTANSI_ID);
        assert.deepEqual(boot.instansi_list, []);
    });
});
