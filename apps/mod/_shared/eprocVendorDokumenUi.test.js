import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canShowAddRowTab } from './eprocVendorDokumenUi.js';

const aktaDef = {
    kategori: 'akta',
    fields: [{ key: 'vendor_dokumen_jenis' }, { key: 'vendor_dokumen_nomor' }],
};

describe('canShowAddRowTab', () => {
    it('tab tanpa kategori (PIC) selalu boleh tambah', () => {
        assert.equal(canShowAddRowTab({ kategori: undefined, fields: [] }, [], []), true);
    });

    it('akta tetap boleh tambah bila katalog habis tapi ada isian jenis manual', () => {
        const jenis = [{ kategori: 'akta', nama: 'Pendirian', vendor_requirement_type_id: '1', is_repeatable: false }];
        const dokumen = [{ vendor_dokumen_kategori: 'akta', requirement_type_id: '1' }];
        assert.equal(canShowAddRowTab(aktaDef, jenis, dokumen), true);
    });

    it('NIB kedua disembunyikan bila katalog NIB sudah terpakai', () => {
        const nibDef = { kategori: 'nib', fields: [{ key: 'vendor_dokumen_nomor' }] };
        const jenis = [{ kategori: 'nib', nama: 'NIB', vendor_requirement_type_id: 'n', is_repeatable: false }];
        const dokumen = [{ vendor_dokumen_kategori: 'nib', requirement_type_id: 'n' }];
        assert.equal(canShowAddRowTab(nibDef, jenis, dokumen, 1), false);
    });
});
