import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    REQUEST_MSG,
    assertRequestDeletable,
    formatRequestKode,
    resolveRequestSort,
    assertLingkupForSubmit,
    clampLingkupListForJenisKontrak,
    computeItemSubtotal,
    isJenisKontrakLumpsum,
    parseOptionalDate,
    formatPlanItemPicklistLabel,
    normalizeLingkupItemNumbers,
    planAutofillPatch,
    parseOptionalUuid,
    requireHps,
    sumLingkupHps,
} from './eprocRequestHelpers.js';

describe('parseOptionalUuid', () => {
    it('menerima UUID seed domain (bukan variant RFC ketat)', () => {
        const orgId = '9af62bab-9128-fa8c-17bc-1a78c6c0b132';
        assert.equal(parseOptionalUuid(orgId), orgId);
    });
    it('kosong → null; bukan UUID → galat', () => {
        assert.equal(parseOptionalUuid(''), null);
        assert.equal(parseOptionalUuid(null), null);
        assert.throws(() => parseOptionalUuid('bukan-uuid'));
    });
});

describe('formatPlanItemPicklistLabel', () => {
    it('menyusun nama, kode, tahun, dan saldo', () => {
        assert.equal(
            formatPlanItemPicklistLabel(
                {
                    plan_item_nama: 'Pengadaan laptop',
                    plan_item_kode: 'RUP-2026-0001',
                    plan_tahun: 2026,
                    plan_item_saldo: 1500000,
                },
                (n) => `Rp${n}`,
            ),
            'Pengadaan laptop (RUP-2026-0001) · 2026 · saldo Rp1500000',
        );
    });

    it('tanpa kode/tahun/saldo tetap memakai nama', () => {
        assert.equal(formatPlanItemPicklistLabel({ plan_item_nama: 'Paket A' }, () => ''), 'Paket A');
    });
});

describe('normalizeLingkupItemNumbers', () => {
    it('mengubah string angka jadi number', () => {
        assert.deepEqual(normalizeLingkupItemNumbers({ request_lingkup_item_qty: '10', request_lingkup_item_harga_satuan: '15000' }), {
            request_lingkup_item_qty: 10,
            request_lingkup_item_harga_satuan: 15000,
        });
    });

    it('kosong jadi null', () => {
        assert.deepEqual(normalizeLingkupItemNumbers({ request_lingkup_item_qty: '', request_lingkup_item_harga_satuan: null }), {
            request_lingkup_item_qty: null,
            request_lingkup_item_harga_satuan: null,
        });
    });
});

describe('computeItemSubtotal / sumLingkupHps', () => {
    it('menghitung subtotal qty × harga (2 desimal)', () => {
        assert.equal(computeItemSubtotal(20, 18500000), 370000000);
        assert.equal(computeItemSubtotal(1.5, 1000), 1500);
        assert.equal(computeItemSubtotal(1, 10.555), 10.56);
    });

    it('subtotal 0 bila qty atau harga bukan angka', () => {
        assert.equal(computeItemSubtotal(null, 1000), 0);
        assert.equal(computeItemSubtotal(2, ''), 0);
    });

    it('menjumlahkan HPS lintas baris', () => {
        assert.equal(
            sumLingkupHps([
                { request_lingkup_item_subtotal: 370000000 },
                { request_lingkup_item_subtotal: 40000000 },
            ]),
            410000000,
        );
    });
});

describe('assertLingkupForSubmit', () => {
    /** Satu lingkup valid untuk tes lolos. */
    const okLingkup = [
        {
            request_lingkup_nama: 'Perangkat end-user',
            items: [
                {
                    request_lingkup_item_nama: 'Laptop Business Class',
                    request_lingkup_item_qty: 20,
                    request_lingkup_item_satuan: 'Unit',
                    request_lingkup_item_harga_satuan: 18500000,
                },
            ],
        },
    ];

    it('lolos bila ada lingkup, item lengkap, HPS > 0', () => {
        assert.doesNotThrow(() => assertLingkupForSubmit(okLingkup));
    });

    it('menolak tanpa lingkup', () => {
        assert.throws(
            () => assertLingkupForSubmit([]),
            (err: Error) => String(err.message).includes(REQUEST_MSG.LINGKUP_REQUIRED),
        );
    });

    it('menolak lingkup tanpa nama', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    { request_lingkup_nama: '  ', items: okLingkup[0].items },
                ]),
            (err: Error) => String(err.message).includes(REQUEST_MSG.LINGKUP_NAMA_REQUIRED),
        );
    });

    it('menolak lingkup tanpa item', () => {
        assert.throws(
            () => assertLingkupForSubmit([{ request_lingkup_nama: 'A', items: [] }]),
            (err: Error) => String(err.message).includes(REQUEST_MSG.LINGKUP_ITEM_REQUIRED),
        );
    });

    it('menolak item tidak lengkap dan menyebut field yang kurang', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        request_lingkup_nama: 'A',
                        items: [
                            {
                                request_lingkup_item_nama: '',
                                request_lingkup_item_qty: 1,
                                request_lingkup_item_satuan: 'Unit',
                                request_lingkup_item_harga_satuan: 1,
                            },
                        ],
                    },
                ]),
            (err: Error) =>
                String(err.message).includes('Lengkapi isian yang wajib pada rincian kebutuhan')
                && String(err.message).includes('nama'),
        );
    });

    it('menolak qty ≤ 0', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        request_lingkup_nama: 'A',
                        items: [
                            {
                                request_lingkup_item_nama: 'X',
                                request_lingkup_item_qty: 0,
                                request_lingkup_item_satuan: 'Unit',
                                request_lingkup_item_harga_satuan: 1,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes('jumlah'),
        );
    });

    it('menolak harga satuan kosong', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        request_lingkup_nama: 'A',
                        items: [
                            {
                                request_lingkup_item_nama: 'X',
                                request_lingkup_item_qty: 1,
                                request_lingkup_item_satuan: 'Unit',
                                request_lingkup_item_harga_satuan: null,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes('harga satuan'),
        );
    });

    it('menolak harga satuan negatif', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        request_lingkup_nama: 'A',
                        items: [
                            {
                                request_lingkup_item_nama: 'X',
                                request_lingkup_item_qty: 1,
                                request_lingkup_item_satuan: 'Unit',
                                request_lingkup_item_harga_satuan: -1,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes(REQUEST_MSG.LINGKUP_HARGA_INVALID),
        );
    });

    it('menolak bila jumlah subtotal 0', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        request_lingkup_nama: 'A',
                        items: [
                            {
                                request_lingkup_item_nama: 'X',
                                request_lingkup_item_qty: 1,
                                request_lingkup_item_satuan: 'Unit',
                                request_lingkup_item_harga_satuan: 0,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes(REQUEST_MSG.HPS_ZERO),
        );
    });

    it('lumpsum: lolos 1 lingkup 1 baris', () => {
        assert.doesNotThrow(() => assertLingkupForSubmit(okLingkup, { jenisKontrak: 'Lumpsum' }));
    });

    it('lumpsum: menolak lebih dari 1 lingkup', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit(
                    [
                        okLingkup[0],
                        { request_lingkup_nama: 'Lain', items: okLingkup[0].items },
                    ],
                    { jenisKontrak: 'Lumpsum' },
                ),
            (err: Error) => String(err.message).includes(REQUEST_MSG.LUMPSUM_LINGKUP),
        );
    });

    it('lumpsum: menolak lebih dari 1 baris', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit(
                    [
                        {
                            request_lingkup_nama: 'A',
                            items: [
                                okLingkup[0].items[0],
                                {
                                    request_lingkup_item_nama: 'Y',
                                    request_lingkup_item_qty: 1,
                                    request_lingkup_item_satuan: 'Unit',
                                    request_lingkup_item_harga_satuan: 1000,
                                },
                            ],
                        },
                    ],
                    { jenisKontrak: 'lumpsum' },
                ),
            (err: Error) => String(err.message).includes(REQUEST_MSG.LUMPSUM_ITEM),
        );
    });
});

describe('isJenisKontrakLumpsum / clampLingkupListForJenisKontrak', () => {
    it('mengenali lumpsum tanpa peduli kapital', () => {
        assert.equal(isJenisKontrakLumpsum('Lumpsum'), true);
        assert.equal(isJenisKontrakLumpsum('LUMPSUM'), true);
        assert.equal(isJenisKontrakLumpsum('lumsum'), true);
        assert.equal(isJenisKontrakLumpsum('Harga Satuan'), false);
    });

    it('menyisakan lingkup dan baris pertama', () => {
        const clamped = clampLingkupListForJenisKontrak(
            [
                { request_lingkup_nama: 'A', items: [{ n: 1 }, { n: 2 }] },
                { request_lingkup_nama: 'B', items: [{ n: 3 }] },
            ],
            'Lumpsum',
        ) as Array<{ request_lingkup_nama: string; items: unknown[] }>;
        assert.equal(clamped.length, 1);
        assert.equal(clamped[0].request_lingkup_nama, 'A');
        assert.equal(clamped[0].items.length, 1);
    });
});

describe('requireHps (submit)', () => {
    it('menolak nol dan negatif', () => {
        assert.equal(requireHps(10), 10);
        assert.throws(
            () => requireHps(0),
            (err: Error) => String(err.message).includes(REQUEST_MSG.HPS_ZERO),
        );
        assert.throws(() => requireHps(-1));
        assert.throws(() => requireHps(null));
    });
});

describe('parseOptionalDate', () => {
    it('menerima YYYY-MM-DD atau kosong', () => {
        assert.equal(parseOptionalDate('2026-09-08'), '2026-09-08');
        assert.equal(parseOptionalDate('2026-09-08T00:00:00.000Z'), '2026-09-08');
        assert.equal(parseOptionalDate(''), null);
        assert.equal(parseOptionalDate(null), null);
    });

    it('menolak tanggal tidak kalender', () => {
        assert.throws(
            () => parseOptionalDate('2026-13-01'),
            (err: Error) => String(err.message).includes(REQUEST_MSG.TANGGAL_INVALID),
        );
        assert.throws(() => parseOptionalDate('8 September 2026'));
    });
});

describe('planAutofillPatch', () => {
    it('mengisi field request dari paket RUP yang terisi', () => {
        const patch = planAutofillPatch({
            plan_item_nama: 'Pengadaan laptop',
            plan_item_uraian: 'Penggantian perangkat',
            jenis_pengadaan_id: '11111111-1111-4111-8111-111111111111',
            metode_id: '22222222-2222-4222-8222-222222222222',
            plan_item_lokasi: 'Jakarta',
            plan_item_sumber_anggaran: 'APBN',
            plan_item_kategori: 'capex',
            plan_item_pagu: 150000000,
            plan_item_tgl_mulai_pelaksanaan: '2026-03-01',
            plan_item_tgl_selesai: '2026-12-31',
        });
        assert.equal(patch.request_judul, 'Pengadaan laptop');
        assert.equal(patch.request_deskripsi, 'Penggantian perangkat');
        assert.equal(patch.jenis_pengadaan_id, '11111111-1111-4111-8111-111111111111');
        assert.equal(patch.metode_id, '22222222-2222-4222-8222-222222222222');
        assert.equal(patch.request_lokasi, 'Jakarta');
        assert.equal(patch.request_sumber_anggaran, 'APBN');
        assert.equal(patch.request_pagu, 150000000);
        assert.equal(patch.request_kode_anggaran, undefined);
        assert.equal(patch.request_target_pelaksanaan, '2026-03-01 s.d. 2026-12-31');
    });

    it('fallback sumber dari tipe+tahun bila sumber RUP kosong', () => {
        const patch = planAutofillPatch({
            plan_tipe: 'rup',
            plan_tahun: 2026,
        });
        assert.equal(patch.request_sumber_anggaran, 'RUP Tahun 2026');
        assert.equal(patch.request_judul, undefined);
    });

    it('mengembalikan objek kosong bila baris kosong', () => {
        assert.deepEqual(planAutofillPatch(null), {});
        assert.deepEqual(planAutofillPatch({}), {});
    });
});

describe('resolveRequestSort / formatRequestKode / assertRequestDeletable', () => {
    const j = { hasJenis: true, hasUnit: true };
    it('sort whitelist', () => {
        assert.deepEqual(resolveRequestSort('hps', 'desc', j), { column: 'r.request_hps', dir: 'desc' });
        assert.equal(resolveRequestSort('hps; drop table x', 'asc', j), null);
        assert.equal(resolveRequestSort('jenis', 'asc', { hasJenis: false, hasUnit: true }), null);
        assert.equal(resolveRequestSort('unit', 'asc', { hasJenis: true, hasUnit: false }), null);
        assert.equal(resolveRequestSort('judul', 'zzz', j)?.dir, 'asc');
    });
    it('format kode', () => {
        assert.equal(formatRequestKode(2026, 18), 'PR-2026-0018');
        assert.equal(formatRequestKode(2026, 12345), 'PR-2026-12345');
    });
    it('hapus hanya draft/dikembalikan/ditolak', () => {
        for (const s of ['draft', 'dikembalikan', 'ditolak']) assert.doesNotThrow(() => assertRequestDeletable(s));
        for (const s of ['pending', 'disetujui', 'dikirim', '']) assert.throws(() => assertRequestDeletable(s));
    });
});
