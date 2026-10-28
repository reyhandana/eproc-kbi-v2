import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    decisionMessage,
    mapDecideError,
    parseApprovalStatus,
    resolveApprovalSort,
    parseCatatan,
    parseKeputusan,
    PROC_REQ_APPROVAL_MSG,
} from './procurement-request-approval-helpers.js';

describe('parseKeputusan', () => {
    it('menerima approve|reject|kembali', () => {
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
        assert.equal(parseCatatan('kembali', 'Lengkapi HPS'), 'Lengkapi HPS');
    });
});

describe('parseApprovalStatus', () => {
    it('default menunggu; status valid dikenali', () => {
        assert.equal(parseApprovalStatus(undefined), 'menunggu');
        assert.equal(parseApprovalStatus('xyz'), 'menunggu');
        assert.equal(parseApprovalStatus('Disetujui'), 'disetujui');
        assert.equal(parseApprovalStatus('dikembalikan'), 'dikembalikan');
        assert.equal(parseApprovalStatus('semua'), 'semua');
        assert.equal(parseApprovalStatus('selesai'), 'selesai');
    });
});

describe('resolveApprovalSort', () => {
    it('kunci whitelist + arah', () => {
        assert.deepEqual(resolveApprovalSort('hps', 'desc', true), { column: 'p.paket_hps', dir: 'desc' });
        assert.deepEqual(resolveApprovalSort('DIAJUKAN', 'x', true), { column: 'i.created_at', dir: 'asc' });
        assert.deepEqual(resolveApprovalSort('judul', 'asc', false), { column: 'p.paket_judul', dir: 'asc' });
        assert.deepEqual(resolveApprovalSort('unit', 'asc', false), { column: 'org.organisasi_nama', dir: 'asc' });
    });
    it('kunci asing → null', () => {
        assert.equal(resolveApprovalSort('p.paket_judul; drop table x', 'asc', true), null);
        assert.equal(resolveApprovalSort('', 'asc', true), null);
    });
    it('metode tanpa join master → null', () => {
        assert.equal(resolveApprovalSort('metode', 'asc', false), null);
    });
});

describe('mapDecideError', () => {
    it('memetakan pesan engine ke pesan pengguna', () => {
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval bukan milik user')),
            (e: Error) => e.message.includes(PROC_REQ_APPROVAL_MSG.NOT_OWNER),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: tugas approval sudah diputuskan')),
            (e: Error) => e.message.includes(PROC_REQ_APPROVAL_MSG.SUDAH_DIPUTUSKAN),
        );
        assert.throws(
            () => mapDecideError(new Error('ERR_VALIDATE_422: level approval sebelumnya belum selesai')),
            (e: Error) => e.message.includes(PROC_REQ_APPROVAL_MSG.LEVEL_SEBELUMNYA),
        );
    });
    it('error lain diteruskan', () => {
        assert.throws(() => mapDecideError(new Error('boom')), /boom/);
    });
});

describe('PROC_REQ_APPROVAL_MSG.INSTANSI', () => {
    it('memakai istilah instansi, bukan tenant', () => {
        assert.match(PROC_REQ_APPROVAL_MSG.INSTANSI, /Instansi/);
        assert.doesNotMatch(PROC_REQ_APPROVAL_MSG.INSTANSI, /tenant/i);
    });
});

describe('decisionMessage', () => {
    it('pesan per keputusan (publish / tolak / koreksi)', () => {
        assert.match(decisionMessage('approve'), /dipublish|publish/i);
        assert.match(decisionMessage('reject'), /ditolak/);
        assert.match(decisionMessage('kembali'), /koreksi|diperbaiki/i);
    });
});
