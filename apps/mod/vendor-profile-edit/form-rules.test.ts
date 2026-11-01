import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, validateTabStep } from './form-rules.js';

describe('form profil penyedia', () => {
    it('simpan lanjut tidak menuntut alamat kantor; alamat ada di tab sendiri', () => {
        const msg = validateForSave(
            {
                vendor_nama: 'PT A',
                vendor_npwp: '123456789012345',
                vendor_kategori: ['barang'],
                vendor_email: 'a@b.co',
                vendor_telp: '08123456789',
                alamat_kantor: '',
            },
            'lanjut',
        );
        assert.equal(msg, null);
    });

    it('draf tidak divalidasi; lanjut menolak NPWP yang bukan 15 digit', () => {
        const base = { vendor_nama: '', vendor_npwp: '12345' };
        assert.equal(validateForSave({ ...base, vendor_email: 'bukan-email', vendor_telp: '' }, 'draft'), null);
        assert.match(validateForSave({ ...base, vendor_nama: 'PT A' }, 'lanjut') ?? '', /15 digit/);
    });

    it('menghitung kelengkapan 0 bila kosong', () => {
        const out = evaluateForm({ perorangan: true });
        assert.equal(out.percent, 0);
        assert.ok(out.sections.length > 0);
        assert.equal(out.sections.some((s) => s.key === 'pic'), false);
    });

    it('pindah tab tidak menahan alamat yang belum lengkap', () => {
        const msg = validateTabStep(
            'alamat',
            { vendor_nama: 'PT A', vendor_npwp: '123456789012345', vendor_kategori: ['barang'], alamat_kantor: '' },
            'step',
        );
        assert.equal(msg, null);
    });

    it('langkah identitas memakai validasi lanjut', () => {
        assert.match(validateTabStep('identitas', { vendor_nama: '', vendor_npwp: '123456789012345' }, 'step') ?? '', /Nama/);
    });

    it('pajak dan keuangan badan dihitung per bulan, dua berkas sebulan tetap satu', () => {
        const kurang = evaluateForm({
            perorangan: false,
            dokumen: [
                { jenis_kode: 'LAP_PAJAK', vendor_dokumen_kategori: 'pajak', period_key: '2026-01', vendor_dokumen_url: 'a' },
                { jenis_kode: 'LAP_PAJAK', vendor_dokumen_kategori: 'pajak', period_key: '2026-01', vendor_dokumen_url: 'b' },
                { jenis_kode: 'LAP_KEUANGAN', vendor_dokumen_kategori: 'keuangan', period_key: '2026-07', vendor_dokumen_url: 'c' },
                { jenis_kode: 'LAP_KEUANGAN_AUDIT', vendor_dokumen_kategori: 'keuangan', period_key: '2026-07', vendor_dokumen_url: 'd' },
            ],
        });
        const pajak = kurang.sections.find((s) => s.key === 'pajak');
        const keuangan = kurang.sections.find((s) => s.key === 'keuangan');
        assert.deepEqual([pajak?.filled, pajak?.total], [1, 3]);
        assert.equal(keuangan?.filled, 1);
        assert.equal(evaluateForm({ perorangan: true }).sections.some((s) => s.key === 'pajak'), false);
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
        assert.equal(belumAhu.sections.find((s) => s.key === 'akta')?.complete, true);
        const ahu = belumAhu.sections.find((s) => s.key === 'akta_ahu');
        assert.equal(ahu?.complete, false);
        assert.match(ahu?.missing.join(' ') ?? '', /AHU/);
        const lengkap = evaluateForm(
            { perorangan: false, type_counts: { AKTA_PENDIRIAN: 1, AKTA_AHU: 1 }, akta_count: 2 },
            { jenisKelengkapan: jenisWajibAhu },
        );
        assert.equal(lengkap.sections.find((s) => s.key === 'akta')?.complete, true);
        assert.equal(lengkap.sections.find((s) => s.key === 'akta_ahu')?.complete, true);
    });
});
