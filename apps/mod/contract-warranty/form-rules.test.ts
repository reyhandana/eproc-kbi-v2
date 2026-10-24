import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    validateClaimForSave,
    validateResolveForSave,
    validateRetentionForSave,
    validateWarrantyForSave,
} from './form-rules.js';

const CONTRACT_ID = '11111111-1111-4111-8111-111111111111';

describe('validateWarrantyForSave', () => {
    it('menolak tanggal mulai kosong walaupun tanggal berita acara ada', () => {
        const message = validateWarrantyForSave({
            contract_id: CONTRACT_ID,
            judul: 'Garansi genset',
            starts_at: '',
            ends_at: '2027-01-01',
            bast_final_at: '2026-01-15',
        });
        assert.match(String(message), /bukan dari berita acara/);
    });

    it('menerima tanggal mulai eksplisit yang berbeda dari berita acara', () => {
        assert.equal(validateWarrantyForSave({
            contract_id: CONTRACT_ID,
            judul: 'Garansi genset',
            starts_at: '2026-06-01',
            ends_at: '2027-06-01',
            bast_final_at: '2026-01-15',
            retention_status: 'none',
        }), null);
    });
});

describe('validateClaimForSave', () => {
    it('menolak judul atau uraian kosong', () => {
        assert.match(String(validateClaimForSave({ judul: '', uraian: 'Rusak' })), /Judul/);
        assert.match(String(validateClaimForSave({ judul: 'Panel', uraian: '  ' })), /Uraian/);
    });
});

describe('validateResolveForSave', () => {
    it('mewajibkan catatan saat selesai atau ditolak', () => {
        assert.match(String(validateResolveForSave({ decision: 'resolved', catatan: '' })), /Catatan/);
        assert.equal(validateResolveForSave({ decision: 'in_progress', catatan: '' }), null);
    });
});

describe('validateRetentionForSave', () => {
    it('hanya melepas retensi yang masih ditahan', () => {
        assert.match(String(validateRetentionForSave({ retention_status: 'none', catatan: '' })), /tidak dapat dilepas/);
        assert.equal(validateRetentionForSave({ retention_status: 'held', catatan: 'Syarat terpenuhi' }), null);
    });
});
