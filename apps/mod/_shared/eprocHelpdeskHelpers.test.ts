import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    allowedHelpdeskActions,
    applyHelpdeskStatusAction,
    canEditHelpdeskTicket,
    canReplyHelpdesk,
    formatHelpdeskKode,
    helpdeskHtmlHasText,
    resolveHelpdeskSort,
    statusAfterHelpdeskReply,
} from './eprocHelpdeskHelpers.js';

describe('status helpdesk berputar', () => {
    it('mengembalikan bola dari penyedia ke pengadaan dan sebaliknya', () => {
        assert.equal(statusAfterHelpdeskReply('menunggu_vendor', 'vendor'), 'menunggu_pengadaan');
        assert.equal(statusAfterHelpdeskReply('menunggu_pengadaan', 'pengadaan'), 'menunggu_vendor');
        assert.equal(statusAfterHelpdeskReply('terbuka', 'pengadaan'), 'menunggu_vendor');
        assert.equal(statusAfterHelpdeskReply('diproses', 'pengadaan'), 'menunggu_vendor');
        assert.equal(canReplyHelpdesk('menunggu_pengadaan', 'vendor'), false);
        assert.equal(canReplyHelpdesk('selesai', 'pengadaan'), false);
    });

    it('membuka kembali tiket selesai atau ditutup ke terbuka', () => {
        assert.equal(applyHelpdeskStatusAction('selesai', 'buka_kembali', 'vendor'), 'terbuka');
        assert.equal(applyHelpdeskStatusAction('ditutup', 'buka_kembali', 'pengadaan'), 'terbuka');
        assert.equal(applyHelpdeskStatusAction('terbuka', 'proses', 'pengadaan'), 'diproses');
        assert.equal(applyHelpdeskStatusAction('menunggu_vendor', 'selesai', 'pengadaan'), 'selesai');
        assert.equal(applyHelpdeskStatusAction('selesai', 'tutup', 'pengadaan'), 'ditutup');
        assert.equal(applyHelpdeskStatusAction('terbuka', 'selesai', 'vendor'), null);
        assert.ok(allowedHelpdeskActions('selesai', 'vendor').includes('buka_kembali'));
        assert.equal(allowedHelpdeskActions('terbuka', 'vendor').length, 0);
    });

    it('mengunci isi setelah pengadaan membalas', () => {
        assert.equal(canEditHelpdeskTicket('draft', 0), true);
        assert.equal(canEditHelpdeskTicket('terbuka', 0), true);
        assert.equal(canEditHelpdeskTicket('terbuka', 1), false);
        assert.equal(canEditHelpdeskTicket('menunggu_vendor', 0), false);
    });
});

describe('bantuan daftar helpdesk', () => {
    it('menyusun kode dan mengabaikan kolom urut asing', () => {
        assert.equal(formatHelpdeskKode(2026, 7), 'HD-2026-0007');
        assert.deepEqual(resolveHelpdeskSort('judul', 'asc'), { column: 't.helpdesk_tiket_judul', dir: 'asc' });
        assert.equal(resolveHelpdeskSort('rahasia', 'asc').column, 't.updated_at');
        assert.equal(helpdeskHtmlHasText('<p><br></p>'), false);
        assert.equal(helpdeskHtmlHasText('<p>Butuh bantuan</p>'), true);
    });
});
