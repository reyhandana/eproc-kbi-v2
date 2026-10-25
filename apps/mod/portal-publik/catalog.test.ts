import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import { dispatchPortalPublic } from './portal-publik.js';
import {
    mapBerita,
    mapPengadaan,
    pageWindow,
    parsePublicTenantId,
    publicBeritaId,
    publicKode,
    publicStatus,
    stripPublicText,
} from './publicShape.js';

describe('bentuk data portal publik', () => {
    it('menolak tenant dan kode yang bukan pengenal publik', () => {
        assert.equal(parsePublicTenantId('bukan-uuid'), null);
        assert.equal(parsePublicTenantId('11111111-1111-4111-8111-111111111111'), '11111111-1111-4111-8111-111111111111');
        assert.equal(publicKode({ kode: '' }), null);
        assert.equal(publicKode({ kode: 'a'.repeat(81) }), null);
        assert.equal(publicKode({ kode: 'PKT-2026-0001' }), 'PKT-2026-0001');
        assert.equal(publicBeritaId({ id: '0' }), null);
        assert.equal(publicBeritaId({ id: '12' }), 12);
        assert.equal(publicStatus({ status: 'rahasia' }), null);
        assert.equal(publicStatus({ status: 'Dibuka' }), 'Dibuka');
    });

    it('membuang HTML dan tidak menyalin nilai perkiraan', () => {
        const row = mapPengadaan({
            pengumuman_nomor: 'PKT-2026-0001',
            pengumuman_judul: '<b>Jaringan</b>',
            pengumuman_uraian: '<script>alert(1)</script><p>Uraian resmi</p>',
            pengumuman_mulai: '2020-01-01T00:00:00.000Z',
            pengumuman_batas_akhir: '2099-01-01T00:00:00.000Z',
            metode_nama: 'Tender',
            jenis_pengadaan_nama: 'Barang',
            paket_hps: 999,
            created_by: 'admin',
        });
        assert.equal(row?.title, 'Jaringan');
        assert.equal(row?.description, 'Uraian resmi');
        assert.equal(row?.status, 'Dibuka');
        assert.equal('paket_hps' in (row ?? {}), false);
        assert.equal(Object.keys(row ?? {}).includes('created_by'), false);
    });

    it('menandai paket yang belum dibuka atau sudah lewat', () => {
        const nanti = mapPengadaan(
            {
                paket_kode: 'PKT-1',
                pengumuman_mulai: '2099-01-01T00:00:00.000Z',
                pengumuman_batas_akhir: '2099-02-01T00:00:00.000Z',
            },
            new Date('2026-01-01T00:00:00.000Z'),
        );
        const tutup = mapPengadaan(
            {
                paket_kode: 'PKT-2',
                pengumuman_batas_akhir: '2020-01-01T00:00:00.000Z',
            },
            new Date('2026-01-01T00:00:00.000Z'),
        );
        assert.equal(nanti?.status, 'Akan Datang');
        assert.equal(tutup?.status, 'Ditutup');
        assert.equal(mapPengadaan({ pengumuman_judul: 'Tanpa nomor' }), null);
    });

    it('berita hanya berisi teks polos dan id angka', () => {
        const row = mapBerita({ id: 4, judul: 'Info', ringkasan: 'Ringkas', isi: '<p>Isi</p>', published_at: '2026-10-01T00:00:00.000Z' });
        assert.equal(row?.body, 'Isi');
        assert.equal(row?.id, 4);
        assert.equal(mapBerita({ id: 'x' }), null);
        assert.equal(mapBerita({ slug: 'info-resmi', berita_judul: 'Info', berita_isi: '<p>Isi</p>' })?.id, 'info-resmi');
        assert.equal(stripPublicText('<style>x</style>Halo'), 'Halo');
    });

    it('membatasi halaman', () => {
        const window = pageWindow({ page: 9999, limit: 500 });
        assert.equal(window.page, 200);
        assert.equal(window.limit, 50);
    });

    it('menolak action yang tidak terdaftar tanpa membuka database', async () => {
        await assert.rejects(() => dispatchPortalPublic({} as Knex, 'pengadaan', 'hapus', {}), /ERR_ACTION_404/);
        await assert.rejects(() => dispatchPortalPublic({} as Knex, 'pengadaan', 'get', { kode: '' }), /Data tidak ditemukan/);
        await assert.rejects(() => dispatchPortalPublic({} as Knex, 'pengumuman', 'get', { id: 'abc' }), /Data tidak ditemukan/);
    });
});
