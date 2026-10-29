import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { kelengkapanPercentForVendor } from './eprocVendorListEnrichment.js';

describe('eprocVendorListEnrichment', () => {
    it('kelengkapanPercentForVendor — perorangan tanpa NIB tetap dihitung', () => {
        const v = {
            vendor_nama: 'Budi',
            vendor_npwp: '1234567890123456',
            vendor_kategori: ['jasa'],
            vendor_email: 'a@b.com',
            vendor_telp: '081',
            vendor_tipe: 'perorangan',
        };
        const agg = {
            pic_count: 1,
            pengurus_count: 0,
            bank_count: 1,
            pengalaman_count: 0,
            dokumen: { nib: 0, izin: 1, akta: 0, pajak: 0, keuangan: 0 },
            alamat_kantor: 'Jl. A',
            vendor_bidang_usaha: 'IT',
            vendor_kbli_len: 0,
        };
        const pct = kelengkapanPercentForVendor(v, agg);
        assert.ok(pct > 0 && pct <= 100);
    });
});
