import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    validateMilestoneForSave,
    validateReportForSave,
    validateVerifyForSave,
    validateWeightBatch,
} from './form-rules.js';

describe('validateMilestoneForSave', () => {
    it('menolak judul kosong dan bobot di luar 0–100', () => {
        assert.match(String(validateMilestoneForSave({ judul: '  ', bobot: 40 })), /wajib/i);
        assert.match(String(validateMilestoneForSave({ judul: 'Pondasi', bobot: 120 })), /0 dan 100/);
        assert.equal(validateMilestoneForSave({ judul: 'Pondasi', bobot: 40 }), null);
    });
});

describe('validateWeightBatch', () => {
    it('menerima 40+60 dan menolak 90+20', () => {
        assert.equal(validateWeightBatch([{ weight: 40 }, { weight: 60 }]), null);
        assert.match(String(validateWeightBatch([{ weight: 90 }, { weight: 20 }])), /100/);
    });
});

describe('validateReportForSave', () => {
    it('menolak klaim yang membuat kumulatif melewati 100', () => {
        assert.equal(validateReportForSave({
            periode: '2026-10-01',
            klaim: 30,
            uraian: 'Pekerjaan minggu ini',
            verified_so_far: 60,
        }), null);
        assert.match(String(validateReportForSave({
            periode: '2026-10-01',
            klaim: 30,
            uraian: 'Pekerjaan minggu ini',
            verified_so_far: 90,
        })), /100/);
    });
});

describe('validateVerifyForSave', () => {
    it('mewajibkan catatan pada revisi dan angka pada penerimaan sebagian', () => {
        assert.match(String(validateVerifyForSave({ decision: 'rejected', catatan: '' })), /Catatan/);
        assert.match(String(validateVerifyForSave({
            decision: 'partial',
            klaim: 30,
            approved_progress: null,
            catatan: 'cek',
        })), /sebagian/);
        assert.equal(validateVerifyForSave({
            decision: 'accepted',
            klaim: 30,
            approved_progress: 30,
            catatan: '',
        }), null);
    });
});
