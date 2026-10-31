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

    it('tiga periode pajak dan keuangan menaikkan persen daftar', () => {
        const v = {
            vendor_nama: 'PT Integra',
            vendor_npwp: '1012391231123132',
            vendor_kategori: ['Barang'],
            vendor_email: 'a@b.com',
            vendor_telp: '021',
            vendor_tipe: 'badan',
        };
        const agg = {
            pic_count: 1,
            pengurus_count: 1,
            bank_count: 0,
            pengalaman_count: 0,
            dokumen: { nib: 1, izin: 0, akta: 1, pajak: 3, keuangan: 3 },
            alamat_kantor: 'Jl. Sudirman',
            alamat_provinsi: 'DKI Jakarta',
            alamat_kabupaten: 'Jakarta Selatan',
            vendor_bidang_usaha: 'Pemrograman',
            vendor_kbli_len: 1,
        };
        const tanpa = kelengkapanPercentForVendor(v, agg);
        const months = ['2025-10', '2025-11', '2025-12'];
        const dokumen_rows = [
            ...months.map((period) => ({
                jenis_kode: 'LAP_PAJAK',
                vendor_dokumen_kategori: 'pajak',
                period_key: period,
                vendor_dokumen_nomor: period,
                vendor_dokumen_url: 'pajak.pdf',
                review_status: 'pending_review',
            })),
            ...months.map((period) => ({
                jenis_kode: 'LAP_KEUANGAN',
                vendor_dokumen_kategori: 'keuangan',
                period_key: period,
                vendor_dokumen_nomor: period,
                vendor_dokumen_url: 'lk.pdf',
                review_status: 'approved',
            })),
        ];
        const dengan = kelengkapanPercentForVendor(v, { ...agg, dokumen_rows });
        assert.ok(dengan > tanpa);
    });
});
