import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    decisionMessage,
    mapDecideError,
    parseApprovalFilter,
    parseCatatan,
    parseKeputusan,
    PLAN_APPROVAL_MSG,
} from './plan-approval-helpers.js';

describe('parseKeputusan', () => {
    it('menerima approve|reject|kembali (huruf besar-kecil diabaikan)', () => {
        assert.equal(parseKeputusan('approve'), 'approve');
        assert.equal(parseKeputusan(' Reject '), 'reject');
        assert.equal(parseKeputusan('KEMBALI'), 'kembali');
    });
    it('menolak nilai lain', () => {
        assert.throws(() => parseKeputusan('setuju'), /tidak valid/);
        assert.throws(() => parseKeputusan(''), /tidak valid/);
    });
});

describe('parseCatatan', () => {
    it('setuju: catatan opsional', () => {
        assert.equal(parseCatatan('approve', ''), null);
        assert.equal(parseCatatan('approve', ' ok '), 'ok');
    });
    it('tolak/kembalikan: wajib minimal 3 karakter', () => {
        assert.throws(() => parseCatatan('reject', ''), /Catatan wajib/);
        assert.throws(() => parseCatatan('kembali', 'ab'), /Catatan wajib/);
        assert.equal(parseCatatan('kembali', 'Lengkapi jadwal'), 'Lengkapi jadwal');
    });
});

describe('parseApprovalFilter', () => {
    it('default menunggu; selesai dikenali', () => {
        assert.equal(parseApprovalFilter(undefined), 'menunggu');
        assert.equal(parseApprovalFilter('xyz'), 'menunggu');
        assert.equal(parseApprovalFilter('Selesai'), 'selesai');
    });
});

describe('mapDecideError', () => {
    it('memetakan pesan engine ke pesan pengguna', () => {
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval bukan milik user')),
            (e: Error) => e.message.includes(PLAN_APPROVAL_MSG.NOT_OWNER),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval sudah diputuskan')),
            (e: Error) => e.message.includes(PLAN_APPROVAL_MSG.SUDAH_DIPUTUSKAN),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: level approval sebelumnya belum selesai')),
            (e: Error) => e.message.includes(PLAN_APPROVAL_MSG.LEVEL_SEBELUMNYA),
        );
    });
    it('error lain diteruskan apa adanya', () => {
        assert.throws(() => mapDecideError(new Error('boom')), /boom/);
    });
});

describe('decisionMessage', () => {
    it('pesan per keputusan', () => {
        assert.match(decisionMessage('approve'), /disetujui/);
        assert.match(decisionMessage('reject'), /ditolak/);
        assert.match(decisionMessage('kembali'), /dikembalikan/);
    });
});
