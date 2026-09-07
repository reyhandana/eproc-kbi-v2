import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    buildDasarRanking,
    canApplyRekomendasi,
    canApplyTetapkan,
    EPROC_PENETAPAN_MSG,
    fase2Stub,
    penetapanStatusSeverity,
    unwrapList,
} from './helpers.js';

describe('buildDasarRanking', () => {
    it('menyalin ranking ringkas tanpa menghitung ulang', () => {
        const dasar = buildDasarRanking(
            [
                {
                    evaluasi_hasil_id: 'eh-1',
                    vendor_id: 'v-a',
                    vendor_nama: 'Vendor A',
                    evaluasi_hasil_rank: 1,
                    evaluasi_hasil_nilai_akhir: 95,
                },
                {
                    evaluasi_hasil_id: 'eh-2',
                    vendor_id: 'v-b',
                    vendor_nama: 'Vendor B',
                    evaluasi_hasil_rank: 2,
                    evaluasi_hasil_nilai_akhir: 80,
                },
            ],
            { paket_id: 'paket-1', copied_at: '2026-09-07T00:00:00.000Z' },
        );

        assert.equal(dasar.source, 'evaluasi_hasil');
        assert.equal(dasar.paket_id, 'paket-1');
        assert.equal(dasar.copied_at, '2026-09-07T00:00:00.000Z');
        const ranking = dasar.ranking as Array<Record<string, unknown>>;
        assert.equal(ranking.length, 2);
        assert.equal(ranking[0].vendor_id, 'v-a');
        assert.equal(ranking[0].rank, 1);
        assert.equal(ranking[0].nilai_akhir, 95);
        assert.equal(ranking[1].rank, 2);
    });
});

describe('status gates', () => {
    it('rekomendasi hanya sebelum ditetapkan', () => {
        assert.equal(canApplyRekomendasi('draft'), true);
        assert.equal(canApplyRekomendasi('direkomendasikan'), true);
        assert.equal(canApplyRekomendasi('pending_approval'), true);
        assert.equal(canApplyRekomendasi('ditetapkan'), false);
        assert.equal(canApplyRekomendasi('dibatalkan'), false);
    });

    it('tetapkan dari draft/rekomendasi/pending', () => {
        assert.equal(canApplyTetapkan('draft'), true);
        assert.equal(canApplyTetapkan('direkomendasikan'), true);
        assert.equal(canApplyTetapkan('pending_approval'), true);
        assert.equal(canApplyTetapkan('ditetapkan'), false);
        assert.equal(canApplyTetapkan('dibatalkan'), false);
    });
});

describe('helpers misc', () => {
    it('unwrapList + fase2 stub + severity', () => {
        assert.deepEqual(unwrapList([1]), [1]);
        assert.deepEqual(unwrapList({ result: [2] }), [2]);
        assert.equal(penetapanStatusSeverity('ditetapkan'), 'success');
        assert.throws(() => fase2Stub(), (err: Error) => {
            assert.ok(String(err.message).includes(EPROC_PENETAPAN_MSG.FASE2_STUB));
            return true;
        });
    });
});
