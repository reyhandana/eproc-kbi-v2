import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

describe('evaluateForm', () => {
    it('kosong → 0%', () => {
        const r = evaluateForm({});
        assert.equal(r.percent, 0);
    });

    it('nama + tipe + justifikasi + pic → penuh', () => {
        const r = evaluateForm({
            vendor_tipe: 'badan',
            vendor_nama: 'PT Contoh',
            vendor_usulan_justifikasi: 'Sudah pernah bekerja sama',
            vendor_pic_nama: 'Budi',
        });
        assert.equal(r.percent, 100);
    });
});

describe('validateForSave', () => {
    it('tolak nama kosong', () => {
        assert.match(String(validateForSave({ vendor_nama: '  ' }, 'draft')), /Nama/);
    });

    it('draft terima tanpa justifikasi; lanjut wajib justifikasi', () => {
        assert.equal(validateForSave({ vendor_nama: 'PT A', vendor_tipe: 'badan' }, 'draft'), null);
        assert.match(String(validateForSave({ vendor_nama: 'PT A' }, 'lanjut')), /Justifikasi/);
        assert.equal(
            validateForSave({ vendor_nama: 'PT A', vendor_usulan_justifikasi: 'Kebutuhan unit' }, 'lanjut'),
            null,
        );
    });
});
