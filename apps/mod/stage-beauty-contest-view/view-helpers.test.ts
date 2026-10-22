import assert from 'node:assert/strict';
import test from 'node:test';
import { METODE_LABEL, durasiMenit, ringkasanBaView } from './view-helpers.js';

test('METODE_LABEL: kode DB dipetakan ke label produk', () => {
    assert.equal(METODE_LABEL.offline, 'Onsite');
    assert.equal(METODE_LABEL.online, 'Online');
    assert.equal(METODE_LABEL.hybrid, 'E-Beauty Contest');
});

test('ringkasanBaView: objek / string JSON / sampah', () => {
    const r = ringkasanBaView({ penyedia: 'PT A', kehadiran: 'hadir', skor: '88.5', catatan: 'bagus' });
    assert.equal(r.penyedia, 'PT A');
    assert.equal(r.skor, 88.5);
    assert.equal(ringkasanBaView('{"penyedia":"PT B","skor":null}').skor, null);
    assert.equal(ringkasanBaView('bukan json').penyedia, '-');
    assert.equal(ringkasanBaView(null).catatan, '');
    assert.equal(ringkasanBaView([1, 2]).penyedia, '-');
});

test('durasiMenit: normal, kosong, terbalik', () => {
    assert.equal(durasiMenit('2026-01-01T10:00:00Z', '2026-01-01T11:30:00Z'), 90);
    assert.equal(durasiMenit(null, '2026-01-01T11:30:00Z'), null);
    assert.equal(durasiMenit('2026-01-01T12:00:00Z', '2026-01-01T11:30:00Z'), null);
});
