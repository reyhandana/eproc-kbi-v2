import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { previewReviewTotal, validateReviewForSave } from './form-rules.js';

const CONTRACT_ID = '11111111-1111-4111-8111-111111111111';

/** Lima indikator contoh requirement. */
function scores(nilai: number[]) {
    const bobot = [35, 25, 20, 10, 10];
    return bobot.map((weight, index) => ({
        criterion_id: `11111111-1111-4111-8111-11111111111${index}`,
        bobot: weight,
        nilai: nilai[index],
        catatan: '',
    }));
}

describe('validateReviewForSave', () => {
    it('menghitung total berbobot 78', () => {
        const values = {
            contract_id: CONTRACT_ID,
            review_jenis: 'final',
            score_scale: '0-100',
            nilai_lulus: 70,
            scores: scores([80, 60, 90, 70, 100]),
        };
        assert.equal(validateReviewForSave(values), null);
        assert.equal(previewReviewTotal(values), 78);
    });

    it('menolak revisi final tanpa alasan', () => {
        const message = validateReviewForSave({
            contract_id: CONTRACT_ID,
            review_jenis: 'final',
            status: 'finalized',
            revision_reason: ' ',
            scores: scores([80, 60, 90, 70, 100]),
        });
        assert.match(String(message), /alasan/);
    });
});
