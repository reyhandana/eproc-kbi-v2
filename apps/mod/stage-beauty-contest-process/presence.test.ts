import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
    joinPresence,
    leavePresence,
    listOnline,
    ONLINE_TTL_MS,
    refreshPresence,
    resetPresenceForTests,
    sweepPresence,
} from './presence.js';

/** Entri contoh penyedia. */
const vendor = { userId: 'u1', nama: 'Vendor A', tipe: 'vendor' as const, vendorId: 'v1' };
/** Entri contoh panitia. */
const panitia = { userId: 'u2', nama: 'Panitia B', tipe: 'panitia' as const, vendorId: null };

describe('presence ruang E-Beauty Contest', () => {
    beforeEach(() => resetPresenceForTests());

    it('join pertama = baru; join ulang masih segar = bukan baru', () => {
        assert.equal(joinPresence('r1', vendor, 1000), true);
        assert.equal(joinPresence('r1', vendor, 2000), false);
        assert.equal(listOnline('r1', 2000).length, 1);
    });

    it('refresh memperpanjang; tanpa ping lewat TTL = offline', () => {
        joinPresence('r1', vendor, 0);
        assert.equal(refreshPresence('r1', 'u1', ONLINE_TTL_MS - 1), true);
        assert.equal(listOnline('r1', ONLINE_TTL_MS * 2 - 2).length, 1);
        assert.equal(listOnline('r1', ONLINE_TTL_MS * 3).length, 0);
        assert.equal(refreshPresence('r1', 'u1', ONLINE_TTL_MS * 3), false);
    });

    it('leave menghapus peserta; ruang terpisah', () => {
        joinPresence('r1', vendor, 0);
        joinPresence('r1', panitia, 0);
        joinPresence('r2', vendor, 0);
        assert.equal(leavePresence('r1', 'u1'), true);
        assert.equal(leavePresence('r1', 'u1'), false);
        assert.deepEqual(listOnline('r1', 0).map((e) => e.userId), ['u2']);
        assert.equal(listOnline('r2', 0).length, 1);
    });

    it('sweep membuang entri kedaluwarsa', () => {
        joinPresence('r1', vendor, 0);
        sweepPresence(ONLINE_TTL_MS + 1);
        assert.equal(listOnline('r1', ONLINE_TTL_MS + 1).length, 0);
    });
});
