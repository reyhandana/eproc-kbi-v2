import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, previewReviewTotal, validateForSave } from './form-rules.js';

const CONTRACT_ID = '11111111-1111-4111-8111-111111111111';

/** Lima indikator contoh requirement. */
function scores(nilai: Array<number | null>) {
    const bobot = [35, 25, 20, 10, 10];
    const nama = ['Kualitas', 'Waktu', 'Komunikasi', 'K3', 'Administrasi'];
    return bobot.map((weight, index) => ({
        criterion_id: `11111111-1111-4111-8111-11111111111${index}`,
        nama: nama[index],
        bobot: weight,
        nilai: nilai[index],
        catatan: '',
    }));
}

/** Isian lengkap skala 0–100. */
function fullValues(extra: Record<string, unknown> = {}) {
    return {
        contract_id: CONTRACT_ID,
        review_jenis: 'final',
        score_scale: '0-100',
        nilai_lulus: 70,
        scores: scores([80, 60, 90, 70, 100]),
        ...extra,
    };
}

describe('contract-vendor-eval-edit form', () => {
    it('menghitung total berbobot 78 dan kelengkapan 90 persen', () => {
        const values = fullValues();
        assert.equal(validateForSave(values, 'lanjut'), null);
        assert.equal(validateForSave(values, 'draft'), null);
        assert.equal(previewReviewTotal(values), 78);
        assert.equal(evaluateForm(values).percent, 90);
    });

    it('menolak revisi final tanpa alasan', () => {
        const message = validateForSave(fullValues({ status: 'finalized', revision_reason: ' ' }), 'draft');
        assert.match(String(message), /alasan/);
        assert.equal(evaluateForm(fullValues({ status: 'finalized', revision_reason: '' })).sections.at(-1)?.complete, false);
    });

    it('menolak skor yang belum lengkap', () => {
        const values = fullValues({ scores: scores([80, null, 90, 70, 100]) });
        const message = validateForSave(values, 'lanjut');
        assert.ok(message);
        const skor = evaluateForm(values).sections.find((section) => section.key === 'skor');
        assert.equal(skor?.filled, 4);
        assert.deepEqual(skor?.missing, ['Waktu']);
    });
});
