import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { drafBelumDiajukanChanges, hasPerubahanPenting, perluKonfirmasiBatal } from './vendorProfileEditSesiDiff.ts';

describe('perubahan penting profil penyedia', () => {
    const awal = { vendor_nama: 'PT A', vendor_email: 'a@b.co', nib_nomor: '1234567890123' };

    it('email saja tidak mengaktifkan ajukan', () => {
        assert.equal(hasPerubahanPenting(awal, { ...awal, vendor_email: 'baru@b.co' }), false);
    });

    it('nama, NIB, atau izin yang berubah mengaktifkan ajukan', () => {
        assert.equal(hasPerubahanPenting(awal, { ...awal, vendor_nama: 'PT B' }), true);
        assert.equal(hasPerubahanPenting(awal, { ...awal, nib_nomor: '9876543210123' }), true);
        assert.equal(hasPerubahanPenting(awal, { ...awal, izin_jumlah: 1 }), true);
    });

    it('draf yang belum diajukan tetap terhitung setelah form dibuka ulang', () => {
        const docs = [
            { vendor_dokumen_id: '1', vendor_dokumen_jenis: 'Izin Usaha', vendor_dokumen_nomor: 'SIUP-1', review_status: 'approved' },
            { vendor_dokumen_id: '2', vendor_dokumen_jenis: 'Izin Usaha', vendor_dokumen_nomor: 'BARU', review_status: 'draft' },
        ];
        const draf = drafBelumDiajukanChanges(docs);
        assert.equal(draf.length, 1);
        assert.equal(draf[0]?.label, 'Izin Usaha');
        assert.match(draf[0]?.after ?? '', /BARU/);
        assert.equal(drafBelumDiajukanChanges([{ review_status: 'pending_review' }]).length, 0);
    });

    it('batal minta konfirmasi bila form kotor atau ada baris baru sesi', () => {
        assert.equal(perluKonfirmasiBatal({ formKotor: false, dialogTerbuka: false, kbliBerubah: false, tanda: { baru: [] } }), false);
        assert.equal(perluKonfirmasiBatal({ formKotor: true, dialogTerbuka: false, kbliBerubah: false, tanda: { baru: [] } }), true);
        assert.equal(perluKonfirmasiBatal({
            formKotor: false,
            dialogTerbuka: false,
            kbliBerubah: false,
            tanda: { baru: [{ entity: 'vendor_dokumen', pk: 'vendor_dokumen_id', id: '1' }] },
        }), true);
    });
});
