import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertChatTerbuka, BC_CHAT_MSG, chatState, normalizePesan, PESAN_MAX } from './chat-rules.js';

describe('chat ruang E-Beauty Contest — aturan', () => {
    it('chat aktif hanya untuk metode hybrid yang berlangsung', () => {
        assert.equal(chatState('hybrid', 'berlangsung'), 'aktif');
        assert.equal(chatState('hybrid', 'dijadwalkan'), 'belum');
        assert.equal(chatState('hybrid', 'selesai'), 'selesai');
        assert.equal(chatState('hybrid', 'dibatalkan'), 'dibatalkan');
        assert.equal(chatState('offline', 'berlangsung'), 'tidak_tersedia');
        assert.equal(chatState('online', 'berlangsung'), 'tidak_tersedia');
    });

    it('assertChatTerbuka menolak selain aktif dengan pesan ramah', () => {
        assert.doesNotThrow(() => assertChatTerbuka('hybrid', 'berlangsung'));
        assert.throws(() => assertChatTerbuka('hybrid', 'dijadwalkan'), new RegExp(BC_CHAT_MSG.BELUM_DIMULAI));
        assert.throws(() => assertChatTerbuka('hybrid', 'selesai'), new RegExp(BC_CHAT_MSG.SUDAH_SELESAI));
        assert.throws(() => assertChatTerbuka('hybrid', 'dibatalkan'), new RegExp(BC_CHAT_MSG.DIBATALKAN));
        assert.throws(() => assertChatTerbuka('offline', 'berlangsung'), new RegExp(BC_CHAT_MSG.TIDAK_TERSEDIA));
    });

    it('normalizePesan: trim, wajib isi, batas panjang', () => {
        assert.equal(normalizePesan('  halo  '), 'halo');
        assert.throws(() => normalizePesan('   '), new RegExp(BC_CHAT_MSG.PESAN_REQUIRED));
        assert.throws(() => normalizePesan(null), new RegExp(BC_CHAT_MSG.PESAN_REQUIRED));
        assert.equal(normalizePesan('a'.repeat(PESAN_MAX)).length, PESAN_MAX);
        assert.throws(() => normalizePesan('a'.repeat(PESAN_MAX + 1)), new RegExp(BC_CHAT_MSG.PESAN_TERLALU_PANJANG));
    });
});
