import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    buildUserDomainContextForBoot,
    getActorInstansiId,
    getActorJabatanContext,
    getStrukturUserContext,
    jabatanKodeAncestorLine,
    listStrukturJabatan,
    parseStrukturJabatanListFlag,
    parseStrukturUserFlag,
    picklistJabatanForActor,
    picklistOrganisasiForActor,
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

    it('menerima instansi dan hierarchy', () => {
        assert.equal(parseStrukturJabatanListFlag('instansi'), 'instansi');
        assert.equal(parseStrukturJabatanListFlag('hierarchy'), 'hierarchy');
        assert.equal(parseStrukturJabatanListFlag('to_root'), 'hierarchy');
    });
});

describe('jabatanKodeAncestorLine', () => {
    it('membangun jalur self → akar', () => {
        assert.deepEqual(jabatanKodeAncestorLine('1.01.01.01.1000'), [
            '1.01.01.01.1000',
            '1.01.01.01',
            '1.01.01',
            '1.01',
            '1',
        ]);
        assert.deepEqual(jabatanKodeAncestorLine('1'), ['1']);
        assert.deepEqual(jabatanKodeAncestorLine(''), []);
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

/** Knex mock actor: user_instansi + user_jabatan + organisasi. */
function createActorKnexMock(opts: {
    instansiList?: Array<{ instansi_id: string; instansi_kode: string | null; instansi_nama: string | null; instansi_singkat: string | null }>;
    assignments?: Record<string, unknown>[];
    organisasi?: Array<Record<string, unknown>>;
    jabatanRows?: Array<Record<string, unknown>>;
}): Knex {
    const instansiList = opts.instansiList ?? [];
    const assignments = opts.assignments ?? [];
    const organisasi = opts.organisasi ?? [];
    const jabatanRows = opts.jabatanRows ?? [];
    const user = { user_id: USER_ID, username: 'demo', nama: 'Demo User' };

    function query(table: string) {
        const t = String(table);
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
            andWhere() {
                return api;
            },
            orderBy() {
                return api;
            },
            select() {
                return api;
            },
            first: async () => {
                if (t.includes('fw_users')) return user;
                if (t.includes('user_jabatan')) return assignments[0] ?? null;
                return null;
            },
            then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
                let rows: unknown = [];
                if (t.includes('fw_users')) rows = [user];
                else if (t.includes('user_instansi')) rows = instansiList;
                else if (t.includes('user_jabatan')) rows = assignments;
                else if (t.includes('organisasi') && !t.includes('user_jabatan')) rows = organisasi;
                else if (t.includes('jabatan')) rows = jabatanRows;
                return Promise.resolve(rows).then(resolve, reject);
            },
        };
        return api;
    }

    const fn = query as unknown as Knex & {
        raw: (s: string) => string;
        schema: { hasTable: (name?: string) => Promise<boolean> };
    };
    fn.raw = (s: string) => s;
    fn.schema = { hasTable: async () => true };
    return fn;
}

describe('getActorInstansiId', () => {
    it('mengembalikan null jika user tanpa instansi dan jabatan', async () => {
        const knex = createActorKnexMock({ instansiList: [], assignments: [] });
        assert.equal(await getActorInstansiId(knex, USER_ID), null);
    });

    it('memilih instansi jabatan utama bila ada di user_instansi', async () => {
        const other = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
        const knex = createActorKnexMock({
            instansiList: [
                { instansi_id: other, instansi_kode: 'X', instansi_nama: 'Lain', instansi_singkat: 'X' },
                { instansi_id: INSTANSI_ID, instansi_kode: 'CNTH', instansi_nama: 'PT Contoh', instansi_singkat: 'CNTH' },
            ],
            assignments: [
                {
                    user_jabatan_id: UJ_ID,
                    is_primary: 1,
                    jabatan_id: JABATAN_ID,
                    jabatan: 'Kepala',
                    jabatan_singkat: null,
                    jabatan_kode: '01',
                    status_kepala: 1,
                    level_sort: 1,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Unit',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
            ],
        });
        assert.equal(await getActorInstansiId(knex, USER_ID), INSTANSI_ID);
    });

    it('menghormati prefer_instansi_id yang diizinkan', async () => {
        const other = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
        const knex = createActorKnexMock({
            instansiList: [
                { instansi_id: INSTANSI_ID, instansi_kode: 'A', instansi_nama: 'A', instansi_singkat: 'A' },
                { instansi_id: other, instansi_kode: 'B', instansi_nama: 'B', instansi_singkat: 'B' },
            ],
            assignments: [],
        });
        assert.equal(await getActorInstansiId(knex, USER_ID, { prefer_instansi_id: other }), other);
    });
});

describe('getActorJabatanContext', () => {
    it('mengembalikan penempatan utama', async () => {
        const knex = createActorKnexMock({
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
        const ctx = await getActorJabatanContext(knex, USER_ID);
        assert.equal(ctx.user_jabatan_id, UJ_ID);
        assert.equal(ctx.jabatan, 'Kepala Divisi');
        assert.equal(ctx.organisasi_id, ORG_ID);
        assert.equal(ctx.instansi_id, INSTANSI_ID);
    });

    it('memilih user_jabatan_id spesifik', async () => {
        const otherUj = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
        const knex = createActorKnexMock({
            assignments: [
                {
                    user_jabatan_id: UJ_ID,
                    is_primary: 1,
                    jabatan_id: JABATAN_ID,
                    jabatan: 'Utama',
                    jabatan_singkat: null,
                    jabatan_kode: '01',
                    status_kepala: 1,
                    level_sort: 1,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Unit A',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
                {
                    user_jabatan_id: otherUj,
                    is_primary: 0,
                    jabatan_id: 'other-jab',
                    jabatan: 'Sekunder',
                    jabatan_singkat: null,
                    jabatan_kode: '02',
                    status_kepala: 0,
                    level_sort: 2,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: 'org-b',
                    organisasi_kode: '02',
                    organisasi_nama: 'Unit B',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
            ],
        });
        const ctx = await getActorJabatanContext(knex, USER_ID, { user_jabatan_id: otherUj });
        assert.equal(ctx.user_jabatan_id, otherUj);
        assert.equal(ctx.jabatan, 'Sekunder');
        assert.equal(ctx.organisasi_id, 'org-b');
    });
});

describe('picklistJabatanForActor / picklistOrganisasiForActor', () => {
    it('picklist jabatan menolak jika instansi actor tidak terdeteksi', async () => {
        const knex = createActorKnexMock({ instansiList: [], assignments: [] });
        await assert.rejects(
            () => picklistJabatanForActor(knex, USER_ID),
            /ERR_VALIDATE_422: Instansi wajib dipilih/,
        );
    });

    it('picklist organisasi kosong jika tidak ada instansi', async () => {
        const knex = createActorKnexMock({ instansiList: [], assignments: [], organisasi: [] });
        const rows = await picklistOrganisasiForActor(knex, USER_ID);
        assert.deepEqual(rows, []);
    });

    it('picklist organisasi memakai instansi dari jabatan aktif', async () => {
        const knex = createActorKnexMock({
            instansiList: [
                { instansi_id: INSTANSI_ID, instansi_kode: 'CNTH', instansi_nama: 'PT Contoh', instansi_singkat: 'CNTH' },
            ],
            assignments: [
                {
                    user_jabatan_id: UJ_ID,
                    is_primary: 1,
                    jabatan_id: JABATAN_ID,
                    jabatan: 'Kepala',
                    jabatan_singkat: null,
                    jabatan_kode: '01',
                    status_kepala: 1,
                    level_sort: 1,
                    instansi_id: INSTANSI_ID,
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Unit',
                    instansi_nama: 'PT Contoh',
                    instansi_kode: 'CNTH',
                },
            ],
            organisasi: [
                {
                    organisasi_id: ORG_ID,
                    organisasi_kode: '01',
                    organisasi_nama: 'Unit',
                    instansi_id: INSTANSI_ID,
                    parent_id: null,
                },
            ],
        });
        const rows = await picklistOrganisasiForActor(knex, USER_ID);
        assert.equal(rows.length, 1);
        assert.equal(rows[0]?.organisasi_id, ORG_ID);
    });
});
