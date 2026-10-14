import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    canBukaLelang,
    canKonfigurasiLelang,
    canTutupLelang,
    computeMinNextBid,
    extendSelesaiAktual,
    foldLelangCounts,
    isBidBelowMinimum,
    optHarga,
    parseLelangFilter,
    parseWaktuLelang,
    requireHarga,
    requireLelangFormat,
    requirePenurunanTipe,
    requireVisibilitas,
    resolveLelangSort,
    shapeLeaderboard,
    shouldExtendAuction,
    sudahBerakhir,
    validateJadwalLelang,
} from './eprocLelangHelpers.js';

describe('parser konfigurasi', () => {
    it('format/penurunan/visibilitas', () => {
        assert.equal(requireLelangFormat(''), 'english');
        assert.throws(() => requireLelangFormat('x'));
        assert.equal(requirePenurunanTipe('persentase'), 'persentase');
        assert.throws(() => requirePenurunanTipe(''));
        assert.equal(requireVisibilitas(undefined), 'rank_saja');
        assert.throws(() => requireVisibilitas('x'));
    });
    it('harga dan waktu', () => {
        assert.equal(requireHarga('1000'), 1000);
        assert.throws(() => requireHarga(''));
        assert.throws(() => requireHarga(-1));
        assert.equal(optHarga(''), null);
        assert.equal(optHarga('5'), 5);
        assert.equal(parseWaktuLelang(''), null);
        assert.ok(parseWaktuLelang('2026-10-05T09:00:00Z') instanceof Date);
        assert.throws(() => parseWaktuLelang('bukan'));
        const a = new Date('2026-10-05T09:00:00Z');
        const b = new Date('2026-10-05T11:00:00Z');
        assert.throws(() => validateJadwalLelang(b, a));
        assert.throws(() => validateJadwalLelang(a, a));
        assert.doesNotThrow(() => validateJadwalLelang(a, b));
        assert.doesNotThrow(() => validateJadwalLelang(null, b));
    });
});

describe('aturan bid', () => {
    it('penurunan minimal nominal dan persentase', () => {
        assert.equal(computeMinNextBid(1000, 'nominal', 50), 950);
        assert.equal(computeMinNextBid(1000, 'persentase', 5), 950);
        assert.equal(isBidBelowMinimum(949, 950), true);
        assert.equal(isBidBelowMinimum(950, 950), false);
        assert.equal(isBidBelowMinimum(Number.NaN, 950), false);
    });
    it('anti-sniping', () => {
        const selesai = new Date('2026-10-05T10:00:00Z');
        assert.equal(shouldExtendAuction(selesai, new Date('2026-10-05T09:58:00Z'), 5), true);
        assert.equal(shouldExtendAuction(selesai, new Date('2026-10-05T09:00:00Z'), 5), false);
        assert.equal(shouldExtendAuction(selesai, new Date('2026-10-05T09:59:00Z'), 0), false);
        assert.equal(extendSelesaiAktual(selesai, 5).toISOString(), '2026-10-05T10:05:00.000Z');
    });
    it('lelang habis waktu hanya bila berjalan dan lewat', () => {
        const now = new Date('2026-10-05T10:00:00Z');
        assert.equal(sudahBerakhir('ongoing', '2026-10-05T09:00:00Z', now), true);
        assert.equal(sudahBerakhir('ongoing', '2026-10-05T11:00:00Z', now), false);
        assert.equal(sudahBerakhir('closed', '2026-10-05T09:00:00Z', now), false);
        assert.equal(sudahBerakhir('ongoing', null, now), false);
    });
});

describe('leaderboard', () => {
    const bids = [
        { vendor_id: 'a', lelang_bid_harga: 900, lelang_bid_rank: 1 },
        { vendor_id: 'b', lelang_bid_harga: 950, lelang_bid_rank: 2 },
    ];
    it('panitia melihat semua termasuk reserve', () => {
        const v = shapeLeaderboard({ bids, mode: 'rank_saja', isVendor: false, ownVendorId: null, hargaPembuka: 1000, hargaReserve: 800 });
        assert.equal(v.harga_reserve, 800);
        assert.equal((v.bids as unknown[]).length, 2);
        assert.equal(v.harga_terendah, 900);
    });
    it('penyedia: reserve tertutup; rank_saja menyembunyikan harga; anonim menyembunyikan identitas lain', () => {
        const rank = shapeLeaderboard({ bids, mode: 'rank_saja', isVendor: true, ownVendorId: 'b', hargaPembuka: 1000, hargaReserve: 800 });
        assert.equal(rank.harga_reserve, null);
        assert.equal(rank.harga_terendah, null);
        assert.equal(rank.rank_saya, 2);
        assert.equal((rank.bids as { lelang_bid_harga: unknown }[])[0]!.lelang_bid_harga, null);
        const anon = shapeLeaderboard({ bids, mode: 'anonim', isVendor: true, ownVendorId: 'b', hargaPembuka: 1000, hargaReserve: null });
        assert.equal((anon.bids as { vendor_id: unknown }[])[0]!.vendor_id, null);
        assert.equal((anon.bids as { vendor_id: unknown }[])[1]!.vendor_id, 'b');
        const penuh = shapeLeaderboard({ bids, mode: 'harga_penuh', isVendor: true, ownVendorId: 'b', hargaPembuka: 1000, hargaReserve: 800 });
        assert.equal(penuh.harga_terendah, 900);
        assert.equal((penuh.bids as { lelang_bid_harga: unknown }[])[1]!.lelang_bid_harga, 950);
    });
});

describe('daftar lelang', () => {
    it('urut whitelist dan filter', () => {
        assert.deepEqual(resolveLelangSort('mulai', 'desc'), { column: 'l.lelang_mulai', dir: 'desc' });
        assert.equal(resolveLelangSort('x; drop', 'asc'), null);
        assert.equal(parseLelangFilter('BELUM'), 'belum');
        assert.equal(parseLelangFilter(''), '');
        assert.throws(() => parseLelangFilter('x'));
    });
    it('hitungan memuat semua status', () => {
        assert.deepEqual(foldLelangCounts([{ status: null, c: 2 }, { status: 'ongoing', c: '1' }]), { belum: 2, scheduled: 0, ongoing: 1, closed: 0 });
    });
    it('aturan boleh-aksi', () => {
        assert.equal(canKonfigurasiLelang(null), true);
        assert.equal(canKonfigurasiLelang('scheduled'), true);
        assert.equal(canKonfigurasiLelang('ongoing'), false);
        assert.equal(canBukaLelang('scheduled'), true);
        assert.equal(canBukaLelang('ongoing'), false);
        assert.equal(canTutupLelang('ongoing'), true);
        assert.equal(canTutupLelang('closed'), false);
    });
});
