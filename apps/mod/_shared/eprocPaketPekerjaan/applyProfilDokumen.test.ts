import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    dedupeProfilDokumen,
    dokumenRelevanPersyaratan,
    inferVendorKelengkapanKodes,
    isDokumenProfilAktif,
    profilOptionsForPersyaratan,
    splitPersyaratanNama,
    type ProfilDokumenRow,
} from './applyProfilDokumen.js';

const today = '2026-11-03';

function doc(partial: Partial<ProfilDokumenRow>): ProfilDokumenRow {
    return {
        vendor_dokumen_id: '1',
        vendor_dokumen_jenis: 'NIB',
        vendor_dokumen_kategori: 'nib',
        vendor_dokumen_nomor: '8120309876545',
        vendor_dokumen_berlaku_sampai: null,
        vendor_dokumen_url: '/storage/vendor/v/nib.pdf',
        requirement_type_id: 't-nib',
        review_status: 'approved',
        versi: 1,
        kelengkapan_kode: 'NIB',
        ...partial,
    };
}

describe('splitPersyaratanNama', () => {
    it('memecah nama gabungan', () => {
        assert.deepEqual(splitPersyaratanNama('NIB / Izin Usaha'), ['NIB', 'Izin Usaha']);
    });
});

describe('isDokumenProfilAktif', () => {
    it('hanya disetujui dengan URL', () => {
        assert.equal(isDokumenProfilAktif(doc({ review_status: 'draft' }), today, true), false);
        assert.equal(isDokumenProfilAktif(doc({ review_status: 'approved' }), today, true), true);
        assert.equal(isDokumenProfilAktif(doc({ vendor_dokumen_url: '' }), today, true), false);
    });

    it('menolak yang sudah kedaluwarsa', () => {
        assert.equal(isDokumenProfilAktif(doc({ vendor_dokumen_berlaku_sampai: '2026-01-01' }), today, true), false);
    });
});

describe('dokumenRelevanPersyaratan', () => {
    it('NIB / Izin Usaha hanya NIB dan IZIN', () => {
        const allowed = new Set(['NIB', 'IZIN']);
        assert.equal(dokumenRelevanPersyaratan(doc({ kelengkapan_kode: 'NIB' }), allowed, 'NIB / Izin Usaha'), true);
        assert.equal(dokumenRelevanPersyaratan(doc({ kelengkapan_kode: 'AKTA_PENDIRIAN', vendor_dokumen_jenis: 'Akta' }), allowed, 'NIB / Izin Usaha'), false);
    });
});

describe('profilOptionsForPersyaratan', () => {
    it('menyaring dan dedupe', () => {
        const rows = [
            doc({ vendor_dokumen_id: 'a', versi: 1 }),
            doc({ vendor_dokumen_id: 'b', versi: 2 }),
            doc({ vendor_dokumen_id: 'c', kelengkapan_kode: 'NPWP', vendor_dokumen_jenis: 'NPWP' }),
        ];
        const opts = profilOptionsForPersyaratan({ nama: 'NIB / Izin Usaha' }, rows, new Set(['NIB', 'IZIN']), today, true);
        assert.equal(opts.length, 1);
        assert.equal(opts[0]?.vendor_dokumen_id, 'b');
    });
});

describe('inferVendorKelengkapanKodes', () => {
    it('mengenali NPWP', () => {
        assert.ok(inferVendorKelengkapanKodes('NPWP').has('NPWP'));
    });
});

describe('dedupeProfilDokumen', () => {
    it('mempertahankan versi tertinggi', () => {
        const out = dedupeProfilDokumen([doc({ vendor_dokumen_id: '1', versi: 1 }), doc({ vendor_dokumen_id: '2', versi: 3 })]);
        assert.equal(out.length, 1);
        assert.equal(out[0]?.vendor_dokumen_id, '2');
    });
});
