import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    beritaTayangUntukPublik,
    beritaVisibleToReader,
    classifyInboxSumber,
    describeAudiens,
    inboxSumberLabel,
    nextKategoriKode,
    normalizeAudiens,
    normalizeInboxBaca,
    normalizeInboxCakupan,
    slugifyBerita,
    validateKategoriKode,
    type ReaderLens,
} from './eprocBeritaHelpers.js';

/** Pembaca tanpa unit dan tanpa vendor. */
const kosong: ReaderLens = {
    ancestorOrgIds: [],
    hasUnit: false,
    vendorId: null,
    vendorKategori: [],
    hasPaketAktif: false,
    paketIkutIds: [],
};

describe('kategori berita berjenjang', () => {
    it('menolak kode akar bertitik dan menerima anak satu tingkat', () => {
        assert.equal(validateKategoriKode('01', null), '01');
        assert.equal(validateKategoriKode('01.02', '01'), '01.02');
        assert.throws(() => validateKategoriKode('01.02', null), /tingkat pertama/);
        assert.throws(() => validateKategoriKode('01.02.03', '01'), /satu tingkat/);
        assert.throws(() => validateKategoriKode('02.01', '01'), /satu tingkat/);
    });

    it('mengusulkan kode berikutnya pada tingkat yang sama', () => {
        assert.equal(nextKategoriKode(null, ['01', '03']), '04');
        assert.equal(nextKategoriKode('01', ['01.01', '01.09', '02']), '01.10');
        assert.equal(nextKategoriKode('02', []), '02.01');
    });
});

describe('audiens dan tayang publik', () => {
    it('menyusun slug dan membuang duplikat sasaran', () => {
        assert.equal(slugifyBerita('Pengumuman  Harga!'), 'pengumuman-harga');
        assert.equal(slugifyBerita('OK'), 'ok-info');
        const rules = normalizeAudiens([
            { jenis: 'publik' },
            { jenis: 'publik' },
            { jenis: 'unit', ref_id: '11111111-1111-4111-8111-111111111111' },
            { jenis: 'vendor_kategori', teks: 'Konstruksi' },
        ]);
        assert.equal(rules.length, 3);
        assert.equal(describeAudiens([{ jenis: 'publik' }, { jenis: 'unit', teks: 'Keuangan' }]), 'Halaman publik, Unit Keuangan');
    });

    it('membuka tulisan publik yang terbit di dalam jadwal', () => {
        const now = new Date('2026-10-25T00:00:00.000Z');
        assert.equal(
            beritaTayangUntukPublik(
                { status: 'terbit', audiens: [{ jenis: 'publik' }], mulai: null, selesai: null },
                now,
            ),
            true,
        );
        assert.equal(
            beritaTayangUntukPublik(
                { status: 'draf', audiens: [{ jenis: 'publik' }], mulai: null, selesai: null },
                now,
            ),
            false,
        );
        assert.equal(
            beritaTayangUntukPublik(
                {
                    status: 'terbit',
                    audiens: [{ jenis: 'unit_semua' }],
                    mulai: null,
                    selesai: null,
                },
                now,
            ),
            false,
        );
    });

    it('mencocokkan unit rekursif, kategori vendor, dan peserta pengadaan', () => {
        const unit = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const paket = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        assert.equal(
            beritaVisibleToReader([{ jenis: 'unit', ref_id: unit, teks: null }], { ...kosong, hasUnit: true, ancestorOrgIds: [unit] }),
            true,
        );
        assert.equal(
            beritaVisibleToReader([{ jenis: 'unit', ref_id: unit, teks: null }], { ...kosong, hasUnit: true, ancestorOrgIds: ['lain'] }),
            false,
        );
        assert.equal(
            beritaVisibleToReader([{ jenis: 'vendor_kategori', ref_id: null, teks: 'Jasa' }], {
                ...kosong,
                vendorId: 'v1',
                vendorKategori: ['Jasa'],
            }),
            true,
        );
        assert.equal(
            beritaVisibleToReader([{ jenis: 'vendor_pengadaan_aktif', ref_id: null, teks: null }], {
                ...kosong,
                vendorId: 'v1',
                hasPaketAktif: true,
            }),
            true,
        );
        assert.equal(
            beritaVisibleToReader([{ jenis: 'vendor_pengadaan', ref_id: paket, teks: null }], {
                ...kosong,
                vendorId: 'v1',
                paketIkutIds: [paket],
            }),
            true,
        );
        assert.equal(beritaVisibleToReader([{ jenis: 'publik', ref_id: null, teks: null }], kosong), true);
    });
});

describe('asal kotak masuk', () => {
    const unit = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const vendor = {
        ...kosong,
        vendorId: 'v1',
        vendorKategori: ['Jasa'],
        hasPaketAktif: true,
    };

    it('membedakan publik, untuk Anda, dan keduanya', () => {
        assert.equal(normalizeInboxCakupan('untuk_anda'), 'untuk_anda');
        assert.equal(normalizeInboxCakupan('lain'), 'semua');
        assert.equal(normalizeInboxBaca('belum'), 'belum');
        assert.equal(normalizeInboxBaca(''), '');
        assert.equal(
            classifyInboxSumber([{ jenis: 'publik', ref_id: null, teks: null }], kosong),
            'publik',
        );
        assert.equal(
            classifyInboxSumber([{ jenis: 'unit', ref_id: unit, teks: null }], { ...kosong, hasUnit: true, ancestorOrgIds: [unit] }),
            'untuk_anda',
        );
        assert.equal(
            classifyInboxSumber(
                [
                    { jenis: 'publik', ref_id: null, teks: null },
                    { jenis: 'vendor_semua', ref_id: null, teks: null },
                ],
                vendor,
            ),
            'keduanya',
        );
        assert.equal(inboxSumberLabel('keduanya'), 'Publik dan untuk Anda');
        assert.equal(inboxSumberLabel('untuk_anda'), 'Untuk Anda');
    });
});
