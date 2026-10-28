import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    decisionMessage,
    mapDecideError,
    mapWmeTaskStatusUi,
    parseApprovalStatus,
    parseNextRouting,
    resolveApprovalSort,
    parseCatatan,
    parseKeputusan,
    REQUEST_APPROVAL_MSG,
} from './request-approval-helpers.js';

describe('parseKeputusan', () => {
    it('menerima approve|verify|reject|kembali', () => {
        assert.equal(parseKeputusan('approve'), 'approve');
        assert.equal(parseKeputusan(' Verify '), 'verify');
        assert.equal(parseKeputusan(' Reject '), 'reject');
        assert.equal(parseKeputusan('KEMBALI'), 'kembali');
    });
    it('menolak nilai lain', () => {
        assert.throws(() => parseKeputusan('setuju'), /tidak valid/);
        assert.throws(() => parseKeputusan(''), /tidak valid/);
    });
});

describe('parseCatatan', () => {
    it('setuju/verifikasi: catatan opsional', () => {
        assert.equal(parseCatatan('approve', ''), null);
        assert.equal(parseCatatan('verify', ''), null);
        assert.equal(parseCatatan('approve', ' ok '), 'ok');
    });
    it('tolak/kembalikan: wajib minimal 3 karakter', () => {
        assert.throws(() => parseCatatan('reject', ''), /Catatan wajib/);
        assert.throws(() => parseCatatan('kembali', 'ab'), /Catatan wajib/);
        assert.equal(parseCatatan('kembali', 'Lengkapi HPS'), 'Lengkapi HPS');
    });
});

describe('parseNextRouting', () => {
    it('null bila kosong; id bila ada', () => {
        assert.equal(parseNextRouting(null), null);
        assert.equal(parseNextRouting({}), null);
        assert.deepEqual(parseNextRouting({ selected_option_id: ' go_anggaran ' }), {
            selected_option_id: 'go_anggaran',
        });
    });
});

describe('mapWmeTaskStatusUi', () => {
    it('OPEN/CLAIMED → menunggu; COMPLETED + keputusan → label inbox', () => {
        assert.equal(mapWmeTaskStatusUi('OPEN'), 'menunggu');
        assert.equal(mapWmeTaskStatusUi('CLAIMED'), 'menunggu');
        assert.equal(mapWmeTaskStatusUi('COMPLETED', 'APPROVE'), 'disetujui');
        assert.equal(mapWmeTaskStatusUi('COMPLETED', 'VERIFY'), 'disetujui');
        assert.equal(mapWmeTaskStatusUi('COMPLETED', 'REJECT'), 'ditolak');
        assert.equal(mapWmeTaskStatusUi('COMPLETED', 'RETURN_FOR_REVISION'), 'dikembalikan');
    });
});

describe('parseApprovalStatus', () => {
    it('default semua; status valid dikenali', () => {
        assert.equal(parseApprovalStatus(undefined), 'semua');
        assert.equal(parseApprovalStatus(''), 'semua');
        assert.equal(parseApprovalStatus('Disetujui'), 'disetujui');
        assert.equal(parseApprovalStatus('ditolak'), 'ditolak');
        assert.equal(parseApprovalStatus('dikembalikan'), 'dikembalikan');
        assert.equal(parseApprovalStatus('semua'), 'semua');
        assert.equal(parseApprovalStatus('selesai'), 'selesai');
    });
});

describe('resolveApprovalSort', () => {
    it('kunci whitelist + arah', () => {
        assert.deepEqual(resolveApprovalSort('anggaran', 'desc'), { column: 'r.request_pagu', dir: 'desc' });
        assert.deepEqual(resolveApprovalSort('hps', 'desc'), { column: 'r.request_pagu', dir: 'desc' });
        assert.deepEqual(resolveApprovalSort('DIAJUKAN', 'x'), { column: 'i.created_at', dir: 'asc' });
        assert.deepEqual(resolveApprovalSort('judul', 'asc'), { column: 'r.request_judul', dir: 'asc' });
        assert.deepEqual(resolveApprovalSort('unit', 'asc', true), { column: 'org.organisasi_nama', dir: 'asc' });
        assert.deepEqual(resolveApprovalSort('konseptor', 'asc'), { column: 'u.nama', dir: 'asc' });
    });
    it('kunci asing → null', () => {
        assert.equal(resolveApprovalSort('r.request_judul; drop table x', 'asc'), null);
        assert.equal(resolveApprovalSort('', 'asc'), null);
        assert.equal(resolveApprovalSort('metode', 'asc'), null);
        assert.equal(resolveApprovalSort('unit', 'asc', false), null);
    });
});

describe('mapDecideError', () => {
    it('memetakan pesan engine ke pesan pengguna', () => {
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval bukan milik user')),
            (e: Error) => e.message.includes(REQUEST_APPROVAL_MSG.NOT_OWNER),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval sudah diputuskan')),
            (e: Error) => e.message.includes(REQUEST_APPROVAL_MSG.SUDAH_DIPUTUSKAN),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: level approval sebelumnya belum selesai')),
            (e: Error) => e.message.includes(REQUEST_APPROVAL_MSG.LEVEL_SEBELUMNYA),
        );
    });
    it('error lain diteruskan', () => {
        assert.throws(() => mapDecideError(new Error('boom')), /boom/);
    });
});

describe('decisionMessage', () => {
    it('pesan per keputusan menyebut Purchase Request', () => {
        assert.match(decisionMessage('approve'), /disetujui/i);
        assert.match(decisionMessage('verify'), /diverifikasi/i);
        assert.match(decisionMessage('reject'), /ditolak/i);
        assert.match(decisionMessage('kembali'), /dikembalikan/i);
    });
});
