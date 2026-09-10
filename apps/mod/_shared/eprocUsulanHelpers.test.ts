import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    USULAN_MSG,
    assertLingkupForSubmit,
    clampLingkupListForJenisKontrak,
    computeItemSubtotal,
    isJenisKontrakLumpsum,
    parseOptionalDate,
    rencanaAutofillPatch,
    requireHps,
    sumLingkupHps,
} from './eprocUsulanHelpers.js';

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
                { usulan_lingkup_item_subtotal: 370000000 },
                { usulan_lingkup_item_subtotal: 40000000 },
            ]),
            410000000,
        );
    });
});

describe('assertLingkupForSubmit', () => {
    /** Satu lingkup valid untuk tes lolos. */
    const okLingkup = [
        {
            usulan_lingkup_nama: 'Perangkat end-user',
            items: [
                {
                    usulan_lingkup_item_nama: 'Laptop Business Class',
                    usulan_lingkup_item_qty: 20,
                    usulan_lingkup_item_satuan: 'Unit',
                    usulan_lingkup_item_harga_satuan: 18500000,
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
            (err: Error) => String(err.message).includes(USULAN_MSG.LINGKUP_REQUIRED),
        );
    });

    it('menolak lingkup tanpa nama', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    { usulan_lingkup_nama: '  ', items: okLingkup[0].items },
                ]),
            (err: Error) => String(err.message).includes(USULAN_MSG.LINGKUP_NAMA_REQUIRED),
        );
    });

    it('menolak lingkup tanpa item', () => {
        assert.throws(
            () => assertLingkupForSubmit([{ usulan_lingkup_nama: 'A', items: [] }]),
            (err: Error) => String(err.message).includes(USULAN_MSG.LINGKUP_ITEM_REQUIRED),
        );
    });

    it('menolak item tidak lengkap', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        usulan_lingkup_nama: 'A',
                        items: [
                            {
                                usulan_lingkup_item_nama: '',
                                usulan_lingkup_item_qty: 1,
                                usulan_lingkup_item_satuan: 'Unit',
                                usulan_lingkup_item_harga_satuan: 1,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes(USULAN_MSG.LINGKUP_ITEM_INCOMPLETE),
        );
    });

    it('menolak qty ≤ 0', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        usulan_lingkup_nama: 'A',
                        items: [
                            {
                                usulan_lingkup_item_nama: 'X',
                                usulan_lingkup_item_qty: 0,
                                usulan_lingkup_item_satuan: 'Unit',
                                usulan_lingkup_item_harga_satuan: 1,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes(USULAN_MSG.LINGKUP_ITEM_INCOMPLETE),
        );
    });

    it('menolak harga satuan negatif', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        usulan_lingkup_nama: 'A',
                        items: [
                            {
                                usulan_lingkup_item_nama: 'X',
                                usulan_lingkup_item_qty: 1,
                                usulan_lingkup_item_satuan: 'Unit',
                                usulan_lingkup_item_harga_satuan: -1,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes(USULAN_MSG.LINGKUP_HARGA_INVALID),
        );
    });

    it('menolak bila jumlah subtotal 0', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit([
                    {
                        usulan_lingkup_nama: 'A',
                        items: [
                            {
                                usulan_lingkup_item_nama: 'X',
                                usulan_lingkup_item_qty: 1,
                                usulan_lingkup_item_satuan: 'Unit',
                                usulan_lingkup_item_harga_satuan: 0,
                            },
                        ],
                    },
                ]),
            (err: Error) => String(err.message).includes(USULAN_MSG.HPS_ZERO),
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
                        { usulan_lingkup_nama: 'Lain', items: okLingkup[0].items },
                    ],
                    { jenisKontrak: 'Lumpsum' },
                ),
            (err: Error) => String(err.message).includes(USULAN_MSG.LUMPSUM_LINGKUP),
        );
    });

    it('lumpsum: menolak lebih dari 1 baris', () => {
        assert.throws(
            () =>
                assertLingkupForSubmit(
                    [
                        {
                            usulan_lingkup_nama: 'A',
                            items: [
                                okLingkup[0].items[0],
                                {
                                    usulan_lingkup_item_nama: 'Y',
                                    usulan_lingkup_item_qty: 1,
                                    usulan_lingkup_item_satuan: 'Unit',
                                    usulan_lingkup_item_harga_satuan: 1000,
                                },
                            ],
                        },
                    ],
                    { jenisKontrak: 'lumpsum' },
                ),
            (err: Error) => String(err.message).includes(USULAN_MSG.LUMPSUM_ITEM),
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
                { usulan_lingkup_nama: 'A', items: [{ n: 1 }, { n: 2 }] },
                { usulan_lingkup_nama: 'B', items: [{ n: 3 }] },
            ],
            'Lumpsum',
        ) as Array<{ usulan_lingkup_nama: string; items: unknown[] }>;
        assert.equal(clamped.length, 1);
        assert.equal(clamped[0].usulan_lingkup_nama, 'A');
        assert.equal(clamped[0].items.length, 1);
    });
});

describe('requireHps (submit)', () => {
    it('menolak nol dan negatif', () => {
        assert.equal(requireHps(10), 10);
        assert.throws(
            () => requireHps(0),
            (err: Error) => String(err.message).includes(USULAN_MSG.HPS_ZERO),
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
            (err: Error) => String(err.message).includes(USULAN_MSG.TANGGAL_INVALID),
        );
        assert.throws(() => parseOptionalDate('8 September 2026'));
    });
});

describe('rencanaAutofillPatch', () => {
    it('mengisi field usulan dari paket RUP yang terisi', () => {
        const patch = rencanaAutofillPatch({
            rencana_item_nama: 'Pengadaan laptop',
            rencana_item_uraian: 'Penggantian perangkat',
            jenis_pengadaan_id: '11111111-1111-4111-8111-111111111111',
            metode_id: '22222222-2222-4222-8222-222222222222',
            rencana_item_lokasi: 'Jakarta',
            rencana_item_sumber_anggaran: 'APBN',
            rencana_item_kode_anggaran: '5.1.02',
            rencana_item_pagu: 150000000,
            rencana_item_jenis_kontrak: 'Lumpsum',
            rencana_item_pic: 'Andi',
            rencana_item_tgl_mulai_pelaksanaan: '2026-03-01',
            rencana_item_tgl_selesai: '2026-12-31',
        });
        assert.equal(patch.usulan_judul, 'Pengadaan laptop');
        assert.equal(patch.usulan_deskripsi, 'Penggantian perangkat');
        assert.equal(patch.jenis_pengadaan_id, '11111111-1111-4111-8111-111111111111');
        assert.equal(patch.metode_id, '22222222-2222-4222-8222-222222222222');
        assert.equal(patch.usulan_lokasi, 'Jakarta');
        assert.equal(patch.usulan_sumber_anggaran, 'APBN');
        assert.equal(patch.usulan_kode_anggaran, '5.1.02');
        assert.equal(patch.usulan_pagu, 150000000);
        assert.equal(patch.usulan_jenis_kontrak, 'Lumpsum');
        assert.equal(patch.usulan_pic, 'Andi');
        assert.equal(patch.usulan_target_pelaksanaan, '2026-03-01 s.d. 2026-12-31');
    });

    it('fallback sumber dari tipe+tahun bila sumber RUP kosong', () => {
        const patch = rencanaAutofillPatch({
            rencana_tipe: 'rup',
            rencana_tahun: 2026,
        });
        assert.equal(patch.usulan_sumber_anggaran, 'RUP Tahun 2026');
        assert.equal(patch.usulan_judul, undefined);
    });

    it('mengembalikan objek kosong bila baris kosong', () => {
        assert.deepEqual(rencanaAutofillPatch(null), {});
        assert.deepEqual(rencanaAutofillPatch({}), {});
    });
});
