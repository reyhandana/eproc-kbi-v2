import assert from 'node:assert/strict';
import test from 'node:test';
import { susunRepoTree } from './eprocPaketRepoTree.js';

test('folder kosong tidak muncul dan vendor terurut nama', () => {
    const tree = susunRepoTree({
        unit: {
            pr: [{ nomor: 'PR-2026-0001', berkas: [] }],
            paket: [{ id: 'd1', nama: 'HPS.pdf', url: '/f/hps.pdf', sumber: 'Dokumen paket' }],
            tahap: [{ nama: 'Aanwijzing', berkas: [] }],
        },
        vendor: [
            { id: 'b', nama: 'Beta', pendaftaran: [], penawaran: [], kualifikasi: [], aanwijzing: [], sanggah: [] },
            {
                id: 'a',
                nama: 'Alfa',
                pendaftaran: [{ id: 'a1', nama: 'SIUP.pdf', url: '/f/siup.pdf', sumber: 'Pendaftaran' }],
                penawaran: [],
                kualifikasi: [],
                aanwijzing: [],
                sanggah: [],
            },
        ],
    });
    assert.deepEqual(
        tree.map((n) => n.nama),
        ['Unit kerja', 'Vendor'],
    );
    const unit = tree[0].anak ?? [];
    assert.deepEqual(
        unit.map((n) => n.nama),
        ['Dokumen paket'],
    );
    const vendors = tree[1].anak ?? [];
    assert.deepEqual(
        vendors.map((n) => n.nama),
        ['Alfa'],
    );
    assert.equal(vendors[0].anak?.[0].anak?.[0].jenis, 'berkas');
});

test('tanpa berkas tidak ada akar', () => {
    assert.deepEqual(
        susunRepoTree({
            unit: { pr: [], paket: [], tahap: [] },
            vendor: [],
        }),
        [],
    );
});
