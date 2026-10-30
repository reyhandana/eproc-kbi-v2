import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, validateTabStep } from './form-rules.js';

describe('form profil penyedia', () => {
    it('simpan lanjut tidak menuntut alamat kantor; alamat ada di tab sendiri', () => {
        const msg = validateForSave(
            { vendor_nama: 'PT A', vendor_npwp: '123456789012345', vendor_kategori: ['barang'], alamat_kantor: '' },
            'lanjut',
        );
        assert.equal(msg, null);
    });

    it('menghitung kelengkapan 0 bila kosong', () => {
        const out = evaluateForm({ perorangan: true });
        assert.equal(out.percent, 0);
        assert.ok(out.sections.length > 0);
    });

    it('langkah alamat menuntut alamat kantor', () => {
        const msg = validateTabStep(
            'alamat',
            { vendor_nama: 'PT A', vendor_npwp: '123456789012345', vendor_kategori: ['barang'], alamat_kantor: '' },
            'step',
        );
        assert.match(msg ?? '', /Alamat Kantor/);
    });

    it('langkah identitas memakai validasi lanjut', () => {
        assert.match(validateTabStep('identitas', { vendor_nama: '', vendor_npwp: '123456789012345' }, 'step') ?? '', /Nama/);
    });

    it('pajak dan keuangan lengkap bila ada minimal 3 laporan', () => {
        const kurang = evaluateForm({ perorangan: true, pajak_count: 2, keuangan_count: 1 });
        assert.equal(kurang.sections.find((s) => s.key === 'pajak')?.complete, false);
        assert.equal(kurang.sections.find((s) => s.key === 'keuangan')?.complete, false);
        const cukup = evaluateForm({ perorangan: true, pajak_count: 3, keuangan_count: 3 });
        assert.equal(cukup.sections.find((s) => s.key === 'pajak')?.complete, true);
        assert.equal(cukup.sections.find((s) => s.key === 'keuangan')?.complete, true);
    });

    it('tab akta menuntut jenis wajib onboarding (mis. AHU) bila dikonfigurasi', () => {
        const jenis = [
            { kode: 'AKTA_PENDIRIAN', nama: 'Akta Pendirian', kategori: 'akta', is_onboarding_required: true },
            { kode: 'AKTA_AHU', nama: 'Pengesahan/Penerimaan AHU', kategori: 'akta', is_onboarding_required: false },
        ];
        const opts = { jenisKelengkapan: jenis };
        const tanpaAhu = evaluateForm(
            { perorangan: false, type_counts: { AKTA_PENDIRIAN: 1, AKTA_AHU: 0 }, akta_count: 1 },
            opts,
        );
        assert.equal(tanpaAhu.sections.find((s) => s.key === 'akta')?.complete, true);
        const jenisWajibAhu = jenis.map((t) => (t.kode === 'AKTA_AHU' ? { ...t, is_onboarding_required: true } : t));
        const belumAhu = evaluateForm(
            { perorangan: false, type_counts: { AKTA_PENDIRIAN: 1, AKTA_AHU: 0 }, akta_count: 1 },
            { jenisKelengkapan: jenisWajibAhu },
        );
        const akta = belumAhu.sections.find((s) => s.key === 'akta');
        assert.equal(akta?.complete, false);
        assert.match(akta?.missing.join(' ') ?? '', /AHU/);
    });
});
