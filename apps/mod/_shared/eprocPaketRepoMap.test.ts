import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { barisKeMasukan } from './eprocPaketRepoMap.js';

describe('barisKeMasukan', () => {
    it('menggabungkan PR bernomor sama dan membuang URL kosong', () => {
        const masukan = barisKeMasukan([
            {
                kelompok: 'pr',
                nomor_pr: 'PR-2026-0001',
                berkas: { id: 'b1', nama: 'A.pdf', url: '/a.pdf', sumber: 'Purchase Request' },
            },
            {
                kelompok: 'pr',
                nomor_pr: 'PR-2026-0001',
                berkas: { id: 'b2', nama: 'B.pdf', url: '/b.pdf', sumber: 'Purchase Request' },
            },
            {
                kelompok: 'pr',
                nomor_pr: 'PR-2026-0001',
                berkas: { id: 'b1', nama: 'A.pdf', url: '/a.pdf', sumber: 'Purchase Request' },
            },
            {
                kelompok: 'pr',
                nomor_pr: 'PR-2026-0001',
                berkas: { id: 'b3', nama: 'Kosong', url: '  ', sumber: 'Purchase Request' },
            },
            {
                kelompok: 'paket',
                berkas: { id: 'p1', nama: 'HPS', url: '', sumber: 'Dokumen paket' },
            },
        ]);
        assert.equal(masukan.unit.pr.length, 1);
        assert.deepEqual(
            masukan.unit.pr[0].berkas.map((b) => b.id),
            ['b1', 'b2'],
        );
        assert.equal(masukan.unit.paket.length, 0);
    });

    it('menaruh berkas penyedia pada ember yang sesuai', () => {
        const masukan = barisKeMasukan([
            {
                kelompok: 'pendaftaran',
                vendor_id: 'v1',
                vendor_nama: 'Alfa',
                berkas: { id: 'a1', nama: 'SIUP.pdf', url: '/siup.pdf', sumber: 'Pendaftaran' },
            },
            {
                kelompok: 'penawaran',
                vendor_id: 'v1',
                vendor_nama: 'Alfa',
                berkas: { id: 'a2', nama: 'Harga.pdf', url: '/harga.pdf', sumber: 'Penawaran' },
            },
            {
                kelompok: 'sanggah',
                vendor_id: '',
                vendor_nama: 'Tanpa id',
                berkas: { id: 'x', nama: 'Sanggah.pdf', url: '/s.pdf', sumber: 'Sanggah' },
            },
        ]);
        assert.equal(masukan.vendor.length, 1);
        assert.equal(masukan.vendor[0].pendaftaran.length, 1);
        assert.equal(masukan.vendor[0].penawaran.length, 1);
        assert.equal(masukan.vendor[0].sanggah.length, 0);
    });
});
