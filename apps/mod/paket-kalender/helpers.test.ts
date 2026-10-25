/**
 * Tes murni kalender paket: minggu, irisan tahun, tampilan tahap, urutan.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assembleKalenderRows,
    barPercents,
    buildWeeks,
    clipRange,
    legendItems,
    resolveKalenderTahun,
    tampilanStatus,
    toYmd,
    warnaTahap,
} from './helpers.js';

describe('resolveKalenderTahun / toYmd', () => {
    it('kosong memakai tahun Jakarta dari now', () => {
        assert.equal(resolveKalenderTahun('', new Date('2026-06-01T00:00:00+07:00')), 2026);
    });
    it('menerima angka dan spasi', () => {
        assert.equal(resolveKalenderTahun(' 2026 '), 2026);
        assert.equal(resolveKalenderTahun(2026), 2026);
    });
    it('menolak di luar 2000–2100 dan pecahan', () => {
        assert.throws(() => resolveKalenderTahun('1999'), /INVALID_TAHUN/);
        assert.throws(() => resolveKalenderTahun('2101'), /INVALID_TAHUN/);
        assert.throws(() => resolveKalenderTahun('2026.5'), /INVALID_TAHUN/);
    });
    it('menjadikan tengah malam UTC sebagai tanggal Jakarta', () => {
        assert.equal(toYmd('2025-12-31T17:00:00.000Z'), '2026-01-01');
        assert.equal(toYmd('2026-03-15'), '2026-03-15');
        assert.equal(toYmd(''), null);
    });
});

describe('buildWeeks', () => {
    it('2026 dimulai Senin 29 Des 2025 dan menutup 31 Des', () => {
        const weeks = buildWeeks(2026);
        assert.equal(weeks[0].start, '2025-12-29');
        assert.equal(weeks[0].end, '2026-01-04');
        assert.equal(weeks[weeks.length - 1].start, '2026-12-28');
        assert.equal(weeks[weeks.length - 1].end, '2027-01-03');
        assert.equal(weeks.length, 53);
        for (const w of weeks) {
            const [y, m, d] = w.start.split('-').map(Number);
            assert.equal(new Date(Date.UTC(y, m - 1, d)).getUTCDay(), 1);
            const [ey, em, ed] = w.end.split('-').map(Number);
            const endUtc = Date.UTC(ey, em - 1, ed);
            const startUtc = Date.UTC(y, m - 1, d);
            assert.equal(Math.round((endUtc - startUtc) / 86_400_000), 6);
        }
        for (let i = 1; i < weeks.length; i++) {
            const [y, m, d] = weeks[i - 1].end.split('-').map(Number);
            const next = new Date(Date.UTC(y, m - 1, d));
            next.setUTCDate(next.getUTCDate() + 1);
            const ymd = next.toISOString().slice(0, 10);
            assert.equal(weeks[i].start, ymd);
        }
    });
});

describe('clipRange', () => {
    it('memotong di tepi tahun', () => {
        assert.deepEqual(clipRange('2025-11-01', '2026-02-01', 2026), { start: '2026-01-01', end: '2026-02-01' });
        assert.deepEqual(clipRange('2026-12-20', '2027-02-01', 2026), { start: '2026-12-20', end: '2026-12-31' });
        assert.equal(clipRange('2025-01-01', '2025-06-01', 2026), null);
    });
    it('satu tanggal menjadi satu hari; akhir sebelum awal menempel ke awal', () => {
        assert.deepEqual(clipRange('2026-03-01', null, 2026), { start: '2026-03-01', end: '2026-03-01' });
        assert.deepEqual(clipRange(null, '2026-03-01', 2026), { start: '2026-03-01', end: '2026-03-01' });
        assert.deepEqual(clipRange('2026-05-10', '2026-05-01', 2026), { start: '2026-05-10', end: '2026-05-10' });
        assert.equal(clipRange(null, null, 2026), null);
    });
});

describe('tampilan dan warna', () => {
    it('memetakan status ke solid atau garis miring; pending tidak dipudar', () => {
        assert.equal(tampilanStatus('pending'), 'solid');
        assert.equal(tampilanStatus('ongoing'), 'solid');
        assert.equal(tampilanStatus('closed'), 'solid');
        assert.equal(tampilanStatus('skipped'), 'hatch');
        assert.equal(tampilanStatus('aneh'), 'solid');
    });
    it('kode dikenal punya kelas; yang lain jatuh ke lain', () => {
        assert.equal(warnaTahap('pengumuman'), 'pengumuman');
        assert.equal(warnaTahap('penawaran_harga'), 'bidding');
        assert.equal(warnaTahap('prakualifikasi'), 'kualifikasi');
        assert.equal(warnaTahap('tidak-ada'), 'lain');
    });
});

describe('legendItems / barPercents / assembleKalenderRows', () => {
    it('legenda urut urutan minimum dan memakai nama tahap', () => {
        const items = legendItems([
            { tahapan: [{ tahap_kode: 'bidding', tahap_nama: 'Bidding', urutan: 3 }, { tahap_kode: 'pengumuman', tahap_nama: 'Pengumuman', urutan: 1 }] },
            { tahapan: [{ tahap_kode: 'pengumuman', tahap_nama: 'Pengumuman', urutan: 9 }] },
        ]);
        assert.deepEqual(items.map((x) => x.tahap_kode), ['pengumuman', 'bidding']);
        assert.equal(items[0].warna, 'pengumuman');
    });
    it('persen batang dihitung dari sumbu minggu', () => {
        const pct = barPercents('2025-12-29', 371, { start: '2026-01-01', end: '2026-02-01' });
        assert.ok(Math.abs(pct.left - (3 / 371) * 100) < 0.001);
        assert.ok(Math.abs(pct.width - (32 / 371) * 100) < 0.001);
    });
    it('mengurutkan tanggal awal, menaruh yang kosong di bawah, dan memotong limit', () => {
        const out = assembleKalenderRows(
            [
                { paket_id: 'b', paket_kode: 'B', paket_judul: 'Beta', paket_status: 'published', metode_nama: 'Tender' },
                { paket_id: 'a', paket_kode: null, paket_judul: 'Alfa', paket_status: 'berjalan', metode_nama: null },
                { paket_id: 'c', paket_kode: 'C', paket_judul: 'Cahya', paket_status: 'published', metode_nama: 'PL' },
            ],
            [
                { paket_id: 'b', tahap_kode: 'bidding', tahap_nama: 'Bidding', mulai: '2026-04-01', selesai: '2026-04-10', paket_tahap_status: 'pending', urutan: 2 },
                { paket_id: 'b', tahap_kode: 'pengumuman', tahap_nama: 'Pengumuman', mulai: '2026-03-01T00:00:00+07:00', selesai: null, paket_tahap_status: 'closed', urutan: 1 },
                { paket_id: 'a', tahap_kode: 'aanwijzing', tahap_nama: 'Aanwijzing', mulai: null, selesai: null, paket_tahap_status: 'pending', urutan: 1 },
            ],
            2,
        );
        assert.equal(out.total, 3);
        assert.deepEqual(out.rows.map((r) => r.paket_id), ['b', 'a']);
        assert.equal(out.rows[0].tahapan[0].tahap_kode, 'pengumuman');
        assert.equal(out.rows[0].tahapan[0].mulai, '2026-03-01');
        assert.equal(out.rows[0].metode_nama, 'Tender');
        assert.equal(out.rows[1].metode_nama, '');
        assert.equal(out.rows[1].tahapan.length, 1);
        assert.equal(out.rows[1].tahapan[0].mulai, null);
    });
});
