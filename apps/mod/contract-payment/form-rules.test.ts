import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    validateDecideForSave,
    validateInvoiceForSave,
    validateRequirementForSave,
    validateSyncForSave,
    validateTermForSave,
} from './form-rules.js';

describe('validateTermForSave', () => {
    it('menolak urutan kosong dan menerima nilai termin', () => {
        assert.match(String(validateTermForSave({ urutan: null, tipe: 'term', nilai: 100 })), /Urutan/);
        assert.equal(validateTermForSave({ urutan: 1, tipe: 'term', nilai: 100_000 }), null);
        assert.match(String(validateTermForSave({ urutan: 1, tipe: 'term' })), /Nilai atau persentase/);
    });
});

describe('validateInvoiceForSave', () => {
    it('mewajibkan nomor, tanggal, dan nilai tagihan', () => {
        assert.match(String(validateInvoiceForSave({ nomor: '', tanggal: '2026-10-01', klaim: 10 })), /Nomor/);
        assert.equal(validateInvoiceForSave({
            nomor: 'INV-1',
            tanggal: '2026-10-01',
            klaim: 250_000,
        }), null);
    });
});

describe('validateSyncForSave', () => {
    it('menolak pembayaran tanpa id eksternal', () => {
        assert.match(String(validateSyncForSave({
            external_transaction_id: '  ',
            paid_amount: 10,
            status: 'paid',
        })), /eksternal/);
        assert.equal(validateSyncForSave({
            external_transaction_id: 'FIN-9',
            paid_amount: 10,
            status: 'paid',
        }), null);
    });
});

describe('validateDecideForSave', () => {
    it('mewajibkan nilai disetujui saat menyetujui', () => {
        assert.match(String(validateDecideForSave({ decision: 'approve', approved_amount: null, klaim: 100 })), /disetujui/);
        assert.equal(validateDecideForSave({ decision: 'reject', approved_amount: null, klaim: 100 }), null);
        assert.match(String(validateDecideForSave({
            decision: 'approve',
            approved_amount: 100,
            klaim: 100,
            override: true,
            catatan: ' ',
        })), /Catatan/);
    });
});

describe('validateRequirementForSave', () => {
    it('menerima syarat manual dan menolak jenis asing', () => {
        assert.equal(validateRequirementForSave({ tipe: 'manual', status: 'pending' }), null);
        assert.match(String(validateRequirementForSave({ tipe: 'lain' })), /syarat/);
    });
});
