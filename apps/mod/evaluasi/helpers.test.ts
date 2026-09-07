import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    computeHargaOtomatisFromMap,
    skorHargaOtomatis,
} from './formulas/hargaOtomatis.js';
import {
    computeHeaTkdnPure,
    computeKoefisienPreferensi,
    preferensiTkdnToRatio,
} from './formulas/heaTkdn.js';
import { rankByLowestPrice } from './formulas/lowestPrice.js';
import {
    computeWeightedScoringPure,
    totalBobotSkor,
} from './formulas/weightedScoring.js';
import {
    assignRanks,
    EVALUASI_MSG,
    fase2Stub,
    requireSanggahStatus,
    unwrapList,
} from './helpers.js';

describe('hargaOtomatis', () => {
    it('skor = (harga_min / harga_vendor) * 100', () => {
        assert.equal(skorHargaOtomatis(100, 100), 100);
        assert.equal(skorHargaOtomatis(100, 200), 50);
        assert.equal(skorHargaOtomatis(80, 100), 80);
        assert.equal(skorHargaOtomatis(100, 0), 0);
    });

    it('computeHargaOtomatisFromMap — vendor termurah skor 100', () => {
        const scores = computeHargaOtomatisFromMap({
            v1: 100,
            v2: 200,
            v3: 125,
        });
        const byId = Object.fromEntries(scores.map((s) => [s.vendorId, s]));
        assert.equal(byId.v1.skor, 100);
        assert.equal(byId.v2.skor, 50);
        assert.equal(byId.v3.skor, 80);
    });
});

describe('lowest_price', () => {
    it('rank naik by harga (1 = termurah)', () => {
        const ranked = rankByLowestPrice([
            { vendorId: 'b', harga: 200 },
            { vendorId: 'a', harga: 100 },
            { vendorId: 'c', harga: 150 },
        ]);
        assert.deepEqual(
            ranked.map((r) => r.vendorId),
            ['a', 'c', 'b'],
        );
        assert.equal(ranked[0].nilaiAkhir, 100);
        assert.equal(ranked[0].detail.harga, 100);
    });
});

describe('weighted_scoring', () => {
    it('Σ skor×bobot/100; pass_fail fail → gugur; bobot skor 100', () => {
        const komponen = [
            {
                evaluasi_metode_komponen_id: 'k-admin',
                evaluasi_metode_komponen_nama: 'Admin',
                evaluasi_metode_komponen_tipe: 'pass_fail',
                evaluasi_metode_komponen_sumber: 'manual',
                evaluasi_metode_komponen_bobot: null,
            },
            {
                evaluasi_metode_komponen_id: 'k-teknis',
                evaluasi_metode_komponen_nama: 'Teknis',
                evaluasi_metode_komponen_tipe: 'skor',
                evaluasi_metode_komponen_sumber: 'manual',
                evaluasi_metode_komponen_bobot: 30,
            },
            {
                evaluasi_metode_komponen_id: 'k-harga',
                evaluasi_metode_komponen_nama: 'Harga',
                evaluasi_metode_komponen_tipe: 'skor',
                evaluasi_metode_komponen_sumber: 'harga_otomatis',
                evaluasi_metode_komponen_bobot: 70,
            },
        ];
        assert.equal(totalBobotSkor(komponen), 100);

        const skorHarga = computeHargaOtomatisFromMap({ v1: 100, v2: 200 });
        const results = computeWeightedScoringPure({
            komponen,
            skorManual: [
                {
                    vendor_id: 'v1',
                    evaluasi_metode_komponen_id: 'k-admin',
                    evaluasi_skor_nilai: 1,
                },
                {
                    vendor_id: 'v1',
                    evaluasi_metode_komponen_id: 'k-teknis',
                    evaluasi_skor_nilai: 80,
                },
                {
                    vendor_id: 'v2',
                    evaluasi_metode_komponen_id: 'k-admin',
                    evaluasi_skor_nilai: 0,
                },
                {
                    vendor_id: 'v2',
                    evaluasi_metode_komponen_id: 'k-teknis',
                    evaluasi_skor_nilai: 90,
                },
            ],
            skorHarga,
        });

        const byId = Object.fromEntries(results.map((r) => [r.vendorId, r]));
        // v1: 80*0.3 + 100*0.7 = 24 + 70 = 94
        assert.equal(byId.v1.nilaiAkhir, 94);
        assert.equal(byId.v1.detail.gugur, false);
        // v2 pass_fail 0 → gugur
        assert.equal(byId.v2.nilaiAkhir, -1);
        assert.equal(byId.v2.detail.gugur, true);
    });
});

describe('hea_tkdn', () => {
    it('KP = (TKDN/100) × preferensi; HEA = (1-KP) × harga', () => {
        assert.equal(preferensiTkdnToRatio(25), 0.25);
        assert.equal(preferensiTkdnToRatio(1), 1);
        assert.equal(computeKoefisienPreferensi(40, 25), 0.1);

        const results = computeHeaTkdnPure({
            preferensiMaks: 25,
            items: [
                { vendorId: 'a', harga: 1_000_000, tkdn: 40 },
                { vendorId: 'b', harga: 900_000, tkdn: 0 },
            ],
        });
        const byId = Object.fromEntries(results.map((r) => [r.vendorId, r]));
        assert.equal(byId.a.nilaiAkhir, 900_000);
        assert.equal(byId.b.nilaiAkhir, 900_000);
        assert.equal(byId.a.detail.kp, 0.1);
    });

    it('preferensi default 1 → TKDN penuh sebagai rasio', () => {
        const results = computeHeaTkdnPure({
            preferensiMaks: null,
            items: [{ vendorId: 'v', harga: 100, tkdn: 50 }],
        });
        assert.equal(results[0].nilaiAkhir, 50);
    });
});

describe('assignRanks / helpers', () => {
    it('assignRanks higherIsBetter + gugur di akhir', () => {
        const ranked = assignRanks(
            [
                { vendorId: 'a', nilaiAkhir: 90, detail: {} },
                { vendorId: 'b', nilaiAkhir: -1, detail: { gugur: true } },
                { vendorId: 'c', nilaiAkhir: 95, detail: {} },
            ],
            true,
        );
        assert.deepEqual(
            ranked.map((r) => r.vendorId),
            ['c', 'a', 'b'],
        );
        assert.equal(ranked[0].rank, 1);
    });

    it('assignRanks lowest_price (higherIsBetter false)', () => {
        const ranked = assignRanks(
            [
                { vendorId: 'a', nilaiAkhir: 200, detail: {} },
                { vendorId: 'b', nilaiAkhir: 100, detail: {} },
            ],
            false,
        );
        assert.equal(ranked[0].vendorId, 'b');
        assert.equal(ranked[0].rank, 1);
    });

    it('unwrapList + fase2 stub message', () => {
        assert.deepEqual(unwrapList([1]), [1]);
        assert.deepEqual(unwrapList({ result: [2] }), [2]);
        assert.throws(() => fase2Stub(), (err: Error) => {
            assert.ok(String(err.message).includes(EVALUASI_MSG.FASE2_STUB));
            return true;
        });
    });

    it('requireSanggahStatus — valid + default diajukan', () => {
        assert.equal(requireSanggahStatus('diterima'), 'diterima');
        assert.equal(requireSanggahStatus(''), 'diajukan');
        assert.throws(() => requireSanggahStatus('invalid'));
    });
});
