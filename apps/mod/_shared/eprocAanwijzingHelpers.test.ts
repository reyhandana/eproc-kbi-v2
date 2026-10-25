import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertBolehDibatalkan,
    assertBolehDiubah,
    isSesiSelesai,
    canTandaiSelesai,
    isAanwijzingDimulai,
    assertSesiBolehDibuka,
    assertSesiBolehDitutup,
    assertSesiForumTerbuka,
    sesiStatusOf,
    canSetupAanwijzing,
    normalizeAanwijzingAkses,
    parseStatusFilter,
    resolveAanwijzingSort,
    statusRiwayatTampil,
} from './eprocAanwijzingHelpers.js';

describe('resolveAanwijzingSort', () => {
    it('hanya kunci whitelist; arah default asc', () => {
        assert.deepEqual(resolveAanwijzingSort('jadwal', 'desc'), { column: 'a.aanwijzing_mulai', dir: 'desc' });
        assert.deepEqual(resolveAanwijzingSort('paket', ''), { column: 'p.paket_judul', dir: 'asc' });
        assert.equal(resolveAanwijzingSort('p.paket_judul; drop table x', 'asc'), null);
        assert.equal(resolveAanwijzingSort(undefined, undefined), null);
    });
});

describe('parseStatusFilter', () => {
    it('kosong → semua; nilai dikenal lolos; asing ditolak', () => {
        assert.equal(parseStatusFilter(''), '');
        assert.equal(parseStatusFilter('BELUM'), 'belum');
        assert.equal(parseStatusFilter('selesai'), 'selesai');
        assert.throws(() => parseStatusFilter('apa-saja'));
    });
});

describe('canSetupAanwijzing', () => {
    it('butuh paket diumumkan; selesai tidak boleh diubah; dibatalkan boleh buat baru', () => {
        assert.equal(canSetupAanwijzing('published', undefined), true);
        assert.equal(canSetupAanwijzing('berjalan', 'berlangsung'), true);
        assert.equal(canSetupAanwijzing('berjalan', 'dibatalkan'), true);
        assert.equal(canSetupAanwijzing('draft', undefined), false);
        assert.equal(canSetupAanwijzing('berjalan', 'selesai'), false);
    });
});

describe('sesi E-Aanwijzing', () => {
    const t = new Date().toISOString();
    const belum = { aanwijzing_status: 'dijadwalkan' };
    const dibuka = { aanwijzing_status: 'berlangsung', aanwijzing_sesi_dibuka_pada: t };
    const ditutup = { ...dibuka, aanwijzing_sesi_ditutup_pada: t };

    it('status sesi turunan dari jejak waktu', () => {
        assert.equal(sesiStatusOf(belum), 'belum');
        assert.equal(sesiStatusOf(dibuka), 'dibuka');
        assert.equal(sesiStatusOf(ditutup), 'ditutup');
    });

    it('forum hanya terbuka saat sesi dibuka', () => {
        assert.throws(() => assertSesiForumTerbuka(belum));
        assert.doesNotThrow(() => assertSesiForumTerbuka(dibuka));
        assert.throws(() => assertSesiForumTerbuka(ditutup));
        assert.throws(() => assertSesiForumTerbuka({ ...dibuka, aanwijzing_status: 'dibatalkan' }));
    });

    it('buka boleh berulang setelah ditutup; tutup hanya saat dibuka', () => {
        assert.doesNotThrow(() => assertSesiBolehDibuka(belum));
        assert.throws(() => assertSesiBolehDibuka(dibuka));
        assert.doesNotThrow(() => assertSesiBolehDibuka(ditutup));
        assert.throws(() => assertSesiBolehDibuka({ ...ditutup, aanwijzing_status: 'selesai' }));
        assert.throws(() => assertSesiBolehDitutup(belum));
        assert.doesNotThrow(() => assertSesiBolehDitutup(dibuka));
        assert.throws(() => assertSesiBolehDitutup(ditutup));
    });
});

describe('pembatalan aanwijzing', () => {
    it('hanya boleh sebelum dimulai', () => {
        assert.doesNotThrow(() => assertBolehDibatalkan({ aanwijzing_status: 'dijadwalkan' }));
        assert.throws(() => assertBolehDibatalkan({ aanwijzing_status: 'berlangsung' }));
        assert.throws(() => assertBolehDibatalkan({ aanwijzing_status: 'dijadwalkan', aanwijzing_sesi_dibuka_pada: '2026-10-22T01:00:00Z' }));
        assert.throws(() => assertBolehDibatalkan({ aanwijzing_status: 'dibatalkan' }));
        assert.equal(isAanwijzingDimulai({ aanwijzing_status: 'dijadwalkan' }), false);
    });
});

describe('normalizeAanwijzingAkses', () => {
    it('online wajib link http(s); map dikosongkan', () => {
        assert.throws(() => normalizeAanwijzingAkses('online', { link: '' }));
        assert.throws(() => normalizeAanwijzingAkses('online', { link: 'meet.google.com/x' }));
        const ok = normalizeAanwijzingAkses('online', { link: 'https://meet.google.com/abc', lokasi: 'catatan' });
        assert.equal(ok.link, 'https://meet.google.com/abc');
        assert.equal(ok.lokasi, 'catatan');
        assert.equal(ok.map_url, null);
    });

    it('offline wajib lokasi; map URL opsional http(s)', () => {
        assert.throws(() => normalizeAanwijzingAkses('offline', { lokasi: '' }));
        assert.throws(() => normalizeAanwijzingAkses('offline', { lokasi: 'Jl. A', map_url: 'maps.google.com' }));
        const ok = normalizeAanwijzingAkses('offline', {
            lokasi: 'Jl. Merdeka 1',
            map_url: 'https://maps.google.com/?q=-6.2,106.8',
        });
        assert.equal(ok.lokasi, 'Jl. Merdeka 1');
        assert.equal(ok.link, null);
        assert.match(String(ok.map_url), /^https:\/\//);
    });

    it('hybrid tidak wajib link/map', () => {
        const ok = normalizeAanwijzingAkses('hybrid', {});
        assert.equal(ok.link, null);
        assert.equal(ok.map_url, null);
        assert.equal(ok.lokasi, null);
    });
});

describe('statusRiwayatTampil', () => {
    it('meeting aktif pada tahap ditutup tampil selesai', () => {
        assert.equal(statusRiwayatTampil('berlangsung', 'closed'), 'selesai');
        assert.equal(statusRiwayatTampil('dijadwalkan', 'closed'), 'selesai');
    });

    it('status lain tidak berubah', () => {
        assert.equal(statusRiwayatTampil('dibatalkan', 'closed'), 'dibatalkan');
        assert.equal(statusRiwayatTampil('selesai', 'closed'), 'selesai');
        assert.equal(statusRiwayatTampil('berlangsung', 'ongoing'), 'berlangsung');
        assert.equal(statusRiwayatTampil(null, 'closed'), null);
    });
});

describe('assertBolehDiubah', () => {
    it('hanya aktif dan belum dimulai', () => {
        assert.doesNotThrow(() => assertBolehDiubah({ aanwijzing_status: 'dijadwalkan' }));
        assert.throws(() => assertBolehDiubah({ aanwijzing_status: 'berlangsung' }));
        assert.throws(() => assertBolehDiubah({ aanwijzing_status: 'dijadwalkan', aanwijzing_sesi_dibuka_pada: '2026-10-22T01:00:00Z' }));
        assert.throws(() => assertBolehDiubah({ aanwijzing_status: 'dibatalkan' }));
    });
});

describe('isSesiSelesai', () => {
    const now = new Date('2026-10-22T12:00:00Z');

    it('E-Aanwijzing: hanya setelah sesi ditutup', () => {
        const base = { aanwijzing_metode: 'hybrid', aanwijzing_status: 'berlangsung', aanwijzing_selesai: '2026-10-01T00:00:00Z' };
        assert.equal(isSesiSelesai(base, now), false);
        assert.equal(isSesiSelesai({ ...base, aanwijzing_sesi_dibuka_pada: '2026-10-22T01:00:00Z' }, now), false);
        assert.equal(isSesiSelesai({ ...base, aanwijzing_sesi_dibuka_pada: '2026-10-22T01:00:00Z', aanwijzing_sesi_ditutup_pada: '2026-10-22T02:00:00Z' }, now), true);
    });

    it('tatap muka/daring: hanya setelah ditandai selesai (bukan karena jadwal lewat)', () => {
        assert.equal(isSesiSelesai({ aanwijzing_metode: 'offline', aanwijzing_status: 'selesai' }, now), true);
        assert.equal(isSesiSelesai({ aanwijzing_metode: 'online', aanwijzing_status: 'dijadwalkan', aanwijzing_selesai: '2026-10-22T10:00:00Z' }, now), false);
        assert.equal(isSesiSelesai({ aanwijzing_metode: 'offline', aanwijzing_status: 'dijadwalkan', aanwijzing_mulai: '2026-10-22T10:00:00Z' }, now), false);
        assert.equal(
            isSesiSelesai(
                { aanwijzing_metode: 'offline', aanwijzing_status: 'berlangsung', aanwijzing_sesi_ditutup_pada: '2026-10-22T11:00:00Z' },
                now,
            ),
            true,
        );
    });

    it('canTandaiSelesai: tatap muka/daring setelah jadwal mulai, belum ditandai', () => {
        const mulai = { aanwijzing_metode: 'offline', aanwijzing_status: 'dijadwalkan', aanwijzing_mulai: '2026-10-22T10:00:00Z' };
        assert.equal(canTandaiSelesai(mulai, now), true);
        assert.equal(canTandaiSelesai({ ...mulai, aanwijzing_mulai: '2026-10-22T14:00:00Z' }, now), false);
        assert.equal(canTandaiSelesai({ ...mulai, aanwijzing_metode: 'hybrid' }, now), false);
        assert.equal(canTandaiSelesai({ ...mulai, aanwijzing_sesi_ditutup_pada: '2026-10-22T11:00:00Z' }, now), false);
    });

    it('dibatalkan tidak pernah selesai', () => {
        assert.equal(isSesiSelesai({ aanwijzing_metode: 'offline', aanwijzing_status: 'dibatalkan', aanwijzing_selesai: '2026-10-01T00:00:00Z' }, now), false);
    });
});
