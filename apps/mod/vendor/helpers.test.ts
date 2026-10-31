import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    assertVerificationModelActive,
    averageSkorIndikator,
    VENDOR_MSG,
    mapDrtSimpleDecision,
    requireVendorActor,
    resolveTargetVendorId,
    resolveVendorActor,
    resolveVendorId,
    resolveVendorInstansiId,
    resolveVendorTenantId,
    unwrapList,
    vendorHasPaketBerjalan,
} from './helpers.js';
import {
    assertVendorDeletable,
    assertVendorEditable,
    assertVendorSubmittable,
    formatVendorKode,
    isValidNpwp,
    missingForSubmit,
    parseTextList,
    requireDokumenKategori,
    resolveVendorSort,
} from './helpers.js';

/** Mock query builder minimal untuk resolveVendorActor / paket. */
function mockKnex(opts: {
    hasTable?: Record<string, boolean>;
    hasColumn?: Record<string, boolean>;
    vendorUserRow?: Record<string, unknown> | null;
    instansiRow?: Record<string, unknown> | null;
    paketRow?: Record<string, unknown> | null;
}): Knex {
    const hasTable = opts.hasTable ?? { vendor_user: true, vendor: true, instansi: true, paket: false };
    const hasColumn = opts.hasColumn ?? {};
    const vendorUserRow = opts.vendorUserRow ?? null;
    const instansiRow = opts.instansiRow ?? null;
    const paketRow = opts.paketRow ?? null;

    const makeChain = (table: string) => {
        const state: { where: Record<string, unknown>; whereIn?: { col: string; vals: string[] } } = {
            where: {},
        };
        const chain: Record<string, unknown> = {
            where(w: Record<string, unknown> | string) {
                if (w && typeof w === 'object') {
                    state.where = { ...state.where, ...w };
                }
                return chain;
            },
            whereIn(col: string, vals: string[]) {
                state.whereIn = { col, vals };
                return chain;
            },
            leftJoin() {
                return chain;
            },
            select() {
                return chain;
            },
            orderBy() {
                return chain;
            },
            orderByRaw() {
                return chain;
            },
            async first() {
                const name = String(table);
                if (name.includes('vendor_user')) {
                    return vendorUserRow ?? undefined;
                }
                if (name === 'instansi' || name.includes('instansi')) {
                    return instansiRow ?? undefined;
                }
                if (name.includes('paket')) {
                    return paketRow ?? undefined;
                }
                return undefined;
            },
        };
        return chain;
    };

    const knexFn = ((table: string) => makeChain(table)) as unknown as Knex;
    (knexFn as unknown as { raw: (sql: string) => string }).raw = (sql: string) => sql;
    (knexFn as unknown as { schema: unknown }).schema = {
        async hasTable(name: string) {
            return Boolean(hasTable[name]);
        },
        async hasColumn(table: string, col: string) {
            return Boolean(hasColumn[`${table}.${col}`] ?? hasColumn[col]);
        },
    };
    return knexFn;
}

describe('resolveVendorId', () => {
    it('mengembalikan null bila userId kosong', async () => {
        const knex = mockKnex({});
        assert.equal(await resolveVendorId(knex, ''), null);
        assert.equal(await resolveVendorId(knex, '   '), null);
    });

    it('mengembalikan null bila tabel vendor_user belum ada', async () => {
        const knex = mockKnex({ hasTable: { vendor_user: false } });
        assert.equal(await resolveVendorId(knex, 'user-a'), null);
    });

    it('mengembalikan vendor_id dari baris vendor_user', async () => {
        const knex = mockKnex({
            vendorUserRow: {
                vendor_id: '11111111-1111-4111-8111-111111111111',
                tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                vendor_user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                user_id: 'user-a',
            },
        });
        assert.equal(await resolveVendorId(knex, 'user-a'), '11111111-1111-4111-8111-111111111111');
    });

    it('mengembalikan null bila baris tidak ada', async () => {
        const knex = mockKnex({ vendorUserRow: null });
        assert.equal(await resolveVendorId(knex, 'user-b'), null);
    });
});

describe('resolveVendorActor', () => {
    const vendorId = '11111111-1111-4111-8111-111111111111';
    const instansiId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const vendorUserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    it('mengembalikan vendor_id + instansi_id dari vendor_user', async () => {
        const knex = mockKnex({
            vendorUserRow: { vendor_id: vendorId, instansi_id: instansiId, vendor_user_id: vendorUserId },
            instansiRow: { tenant_id: tenantId },
        });
        assert.deepEqual(await resolveVendorActor(knex, 'user-a'), {
            vendor_id: vendorId,
            instansi_id: instansiId,
            tenant_id: tenantId,
            vendor_user_id: vendorUserId,
        });
        assert.equal(await resolveVendorInstansiId(knex, 'user-a'), instansiId);
        assert.equal(await resolveVendorTenantId(knex, 'user-a'), tenantId);
    });

    it('requireVendorActor menolak akun tanpa tautan (NOT_LINKED)', async () => {
        const knex = mockKnex({ vendorUserRow: null });
        await assert.rejects(
            () => requireVendorActor(knex, 'user-b'),
            (err: unknown) => String((err as { message?: string }).message ?? '').includes(VENDOR_MSG.NOT_LINKED),
        );
    });

    it('dua penyedia se-instansi punya vendor_id berbeda (isolasi own-data)', async () => {
        const knexA = mockKnex({
            vendorUserRow: { vendor_id: vendorId, instansi_id: instansiId, vendor_user_id: vendorUserId },
            instansiRow: { tenant_id: tenantId },
        });
        const otherVendor = '22222222-2222-4222-8222-222222222222';
        const knexB = mockKnex({
            vendorUserRow: {
                vendor_id: otherVendor,
                instansi_id: instansiId,
                vendor_user_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            },
            instansiRow: { tenant_id: tenantId },
        });
        const a = await requireVendorActor(knexA, 'user-a');
        const b = await requireVendorActor(knexB, 'user-b');
        assert.equal(a.instansi_id, b.instansi_id);
        assert.notEqual(a.vendor_id, b.vendor_id);
        assert.throws(
            () =>
                resolveTargetVendorId({
                    isOwnData: true,
                    ownVendorId: a.vendor_id,
                    requestedVendorId: b.vendor_id,
                }),
            /ERR_VALIDATE_422/,
        );
    });
});

describe('resolveTargetVendorId (own-data filter)', () => {
    const own = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    it('aktor own-data memakai ownVendorId dan menolak vendor lain', () => {
        assert.equal(
            resolveTargetVendorId({
                isOwnData: true,
                ownVendorId: own,
                requestedVendorId: null,
            }),
            own,
        );
        assert.throws(
            () =>
                resolveTargetVendorId({
                    isOwnData: true,
                    ownVendorId: own,
                    requestedVendorId: other,
                }),
            /ERR_VALIDATE_422/,
        );
    });

    it('aktor own-data tanpa mapping → not found', () => {
        assert.throws(
            () =>
                resolveTargetVendorId({
                    isOwnData: true,
                    ownVendorId: null,
                    requestedVendorId: null,
                }),
            new RegExp(VENDOR_MSG.NOT_LINKED),
        );
    });

    it('staff internal memakai vendor_id dari request', () => {
        assert.equal(
            resolveTargetVendorId({
                isOwnData: false,
                ownVendorId: null,
                requestedVendorId: other,
            }),
            other,
        );
    });
});

describe('assertVerificationModelActive / mapDrtSimpleDecision', () => {
    it('menerima drt_simple', () => {
        assert.doesNotThrow(() => assertVerificationModelActive('drt_simple'));
    });

    it('menolak compliance_review dan staged_onboarding', () => {
        assert.throws(
            () => assertVerificationModelActive('compliance_review'),
            /ERR_VALIDATE_422:.*belum aktif/,
        );
        assert.throws(
            () => assertVerificationModelActive('staged_onboarding'),
            /ERR_VALIDATE_422:.*belum aktif/,
        );
    });

    it('memetakan keputusan approved/rejected', () => {
        assert.deepEqual(mapDrtSimpleDecision('approved'), {
            vendorStatus: 'active',
            verifikasiStatus: 'approved',
        });
        assert.deepEqual(mapDrtSimpleDecision('rejected'), {
            vendorStatus: 'rejected',
            verifikasiStatus: 'rejected',
        });
        assert.throws(() => mapDrtSimpleDecision('maybe'), /ERR_VALIDATE_422/);
    });
});

describe('vendorHasPaketBerjalan', () => {
    it('false bila tabel paket belum ada', async () => {
        const knex = mockKnex({ hasTable: { paket: false } });
        assert.equal(await vendorHasPaketBerjalan(knex, 'v1'), false);
    });

    it('false bila tabel paket ada tapi kolom paket_status belum ada', async () => {
        const knex = mockKnex({
            hasTable: { paket: true },
            hasColumn: { 'paket.vendor_id': true },
            paketRow: { paket_id: 'p1', vendor_id: 'v1' },
        });
        assert.equal(await vendorHasPaketBerjalan(knex, 'v1'), false);
    });

    it('true bila ada baris paket dengan status berjalan', async () => {
        const knex = mockKnex({
            hasTable: { paket: true },
            hasColumn: { 'paket.paket_status': true, 'paket.vendor_id': true },
            paketRow: { paket_id: 'p1', vendor_id: 'v1', paket_status: 'berjalan' },
        });
        assert.equal(await vendorHasPaketBerjalan(knex, 'v1'), true);
    });
});

describe('averageSkorIndikator / unwrapList', () => {
    it('menghitung rata-rata nilai numerik 0–100', () => {
        assert.equal(averageSkorIndikator({ a: 80, b: 100 }), 90);
        assert.equal(averageSkorIndikator({}), null);
    });

    it('menolak skor di luar 0–100', () => {
        assert.throws(() => averageSkorIndikator({ a: 101 }), /ERR_VALIDATE_422/);
        assert.throws(() => averageSkorIndikator({ a: -1 }), new RegExp(VENDOR_MSG.SKOR_RANGE));
    });

    it('unwrapList membuka array atau pembungkus', () => {
        assert.deepEqual(unwrapList([{ x: 1 }]), [{ x: 1 }]);
        assert.deepEqual(unwrapList({ result: [{ x: 1 }] }), [{ x: 1 }]);
        assert.deepEqual(unwrapList(null), []);
    });
});

describe('entry vendor: status, NPWP, kode, urutan', () => {
    it('editable: draft/rejected semua; active hanya internal; pending terkunci', () => {
        assert.doesNotThrow(() => assertVendorEditable('draft', false));
        assert.doesNotThrow(() => assertVendorEditable('rejected', false));
        assert.throws(() => assertVendorEditable('active', false));
        assert.doesNotThrow(() => assertVendorEditable('active', true));
        assert.throws(() => assertVendorEditable('pending', true));
        assert.throws(() => assertVendorEditable('blacklisted', true));
    });
    it('submit hanya draft/rejected; hapus hanya draft', () => {
        assert.doesNotThrow(() => assertVendorSubmittable('draft'));
        assert.doesNotThrow(() => assertVendorSubmittable('rejected'));
        assert.throws(() => assertVendorSubmittable('active'));
        assert.doesNotThrow(() => assertVendorDeletable('draft'));
        assert.throws(() => assertVendorDeletable('rejected'));
    });
    it('NPWP minimal 15 digit; format titik/strip diterima; huruf ditolak', () => {
        assert.equal(isValidNpwp(''), true);
        assert.equal(isValidNpwp('12345678901234'), false);
        assert.equal(isValidNpwp('123456789012345'), true);
        assert.equal(isValidNpwp('1234567890123456'), true);
        assert.equal(isValidNpwp('12.345.678.9-012.345'), true);
        assert.equal(isValidNpwp('1234567890123'), false);
        assert.equal(isValidNpwp('ABC123456789012'), false);
    });
    it('kode vendor', () => {
        assert.equal(formatVendorKode(12), 'VND-0012');
        assert.equal(formatVendorKode(12345), 'VND-12345');
    });
    it('sort whitelist', () => {
        assert.deepEqual(resolveVendorSort('nama', 'desc'), { column: 'v.vendor_nama', dir: 'desc' });
        assert.equal(resolveVendorSort('nama; drop table vendor', 'asc'), null);
        assert.equal(resolveVendorSort('rating', 'xx')?.dir, 'asc');
    });
    it('parseTextList & kategori dokumen', () => {
        assert.deepEqual(parseTextList('a, b ,'), ['a', 'b']);
        assert.equal(parseTextList([]), null);
        assert.equal(requireDokumenKategori('NIB'), 'nib');
        assert.throws(() => requireDokumenKategori('lain'));
    });
    it('kelengkapan minimum ajuan mengikuti mesin onboarding', () => {
        const ok = {
            nama: 'PT A',
            npwp: '1234567890123456',
            email: 'a@b.co',
            telp: '081',
            jumlahPic: 1,
            jumlahNib: 1,
            perorangan: false,
        };
        const badan = missingForSubmit(ok);
        assert.ok(badan.some((item) => item.includes('Akta') || item.includes('KBLI') || item.includes('Pajak')));
        const orang = missingForSubmit({ ...ok, jumlahNib: 0, perorangan: true });
        assert.ok(orang.some((item) => item === 'KTP'));
        assert.equal(orang.some((item) => item === 'NIB'), false);
        assert.equal(orang.some((item) => item.includes('PIC')), false);
    });
});
