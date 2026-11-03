import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPaktaIntegritasPdf, validatePaktaBasahUpload } from './applyPaktaPdf.js';

describe('buildPaktaIntegritasPdf', () => {
    it('menghasilkan buffer PDF valid', async () => {
        const buf = await buildPaktaIntegritasPdf({
            vendorNama: 'PT Contoh',
            paketKode: 'PRQ-2026-0001',
            paketJudul: 'Pengadaan Contoh',
            pengumumanNomor: 'PENG/01/2026',
            versi: '2026.1',
            generatedAt: new Date('2026-11-03T08:00:00Z'),
        });
        assert.ok(Buffer.isBuffer(buf));
        assert.ok(buf.length > 500);
        assert.equal(buf.toString('ascii', 0, 5), '%PDF-');
    });
});

describe('validatePaktaBasahUpload', () => {
    it('menerima PDF minimal', () => {
        const pdf = Buffer.from('%PDF-1.4\n');
        const r = validatePaktaBasahUpload('pakta.pdf', pdf);
        assert.equal(r.ext, 'pdf');
    });

    it('menolak ekstensi tidak didukung', () => {
        assert.throws(() => validatePaktaBasahUpload('a.docx', Buffer.from('%PDF-1.4\n')));
    });
});
