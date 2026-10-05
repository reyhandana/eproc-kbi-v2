import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateVendorUpload, VENDOR_FILE_MAX_BYTES } from './vendorFileStorage.js';

/** Buffer PDF minimal valid-header. */
const PDF = Buffer.from('%PDF-1.4\nisi');
/** Buffer PNG minimal (signature). */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

describe('validateVendorUpload', () => {
    it('menerima PDF untuk dokumen dan PNG untuk logo', () => {
        assert.deepEqual(validateVendorUpload('dokumen', 'nib.PDF', PDF), { purpose: 'dokumen', ext: 'pdf', mime: 'application/pdf' });
        assert.equal(validateVendorUpload('logo', 'logo.png', PNG).mime, 'image/png');
    });
    it('menolak kosong, terlalu besar, ekstensi asing, dan isi tidak cocok', () => {
        assert.throws(() => validateVendorUpload('dokumen', 'a.pdf', Buffer.alloc(0)), /Pilih berkas/);
        assert.throws(() => validateVendorUpload('dokumen', 'a.pdf', Buffer.alloc(VENDOR_FILE_MAX_BYTES + 1)), /10 MB/);
        assert.throws(() => validateVendorUpload('dokumen', 'a.exe', PDF), /tidak didukung/);
        assert.throws(() => validateVendorUpload('dokumen', 'a.pdf', PNG), /tidak sesuai/);
    });
    it('logo/KOP wajib gambar; tujuan asing ditolak', () => {
        assert.throws(() => validateVendorUpload('kop', 'kop.pdf', PDF), /harus berupa gambar/);
        assert.throws(() => validateVendorUpload('rahasia', 'a.pdf', PDF), /tidak valid/);
    });
});
