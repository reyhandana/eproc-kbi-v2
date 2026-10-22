import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { butirView, durasiMenit, pesertaView, ringkasKehadiran } from './view-helpers.js';

describe('butirView / pesertaView', () => {
    it('menerima array maupun string JSON, membuang yang tidak valid', () => {
        assert.deepEqual(butirView([{ penyedia: 'PT A', pertanyaan: 'Q', jawaban: 'J', forum_id: 'x' }]), [{ penyedia: 'PT A', pertanyaan: 'Q', jawaban: 'J' }]);
        assert.deepEqual(butirView('[{"penyedia":"B","pertanyaan":"q","jawaban":"j"}]').length, 1);
        assert.deepEqual(butirView('bukan json'), []);
        assert.deepEqual(butirView(null), []);
        assert.deepEqual(pesertaView([{ nama: 'PT A', hadir: true }, { nama: 'PT B' }, 5]), [
            { nama: 'PT A', hadir: true },
            { nama: 'PT B', hadir: false },
        ]);
    });
});

describe('ringkasKehadiran', () => {
    it('menghitung per status; ditolak dihitung tidak hadir', () => {
        const r = ringkasKehadiran([{ status: 'hadir' }, { status: 'hadir' }, { status: 'menunggu' }, { status: 'ditolak' }, { status: 'tidak_hadir' }, {}]);
        assert.deepEqual(r, { total: 6, hadir: 2, menunggu: 1, tidak_hadir: 2 });
    });
});

describe('durasiMenit', () => {
    it('menghitung menit; kosong/terbalik = null', () => {
        assert.equal(durasiMenit('2026-10-22T08:00:00Z', '2026-10-22T09:30:00Z'), 90);
        assert.equal(durasiMenit(null, '2026-10-22T09:30:00Z'), null);
        assert.equal(durasiMenit('2026-10-22T10:00:00Z', '2026-10-22T09:30:00Z'), null);
        assert.equal(durasiMenit('x', 'y'), null);
    });
});
