import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

/** Isian lengkap untuk uji kelengkapan dan simpan lanjut. */
const FULL = {
    contract_title: 'Pengadaan Jaringan',
    contract_type: 'jasa',
    owner_unit_id: '11111111-1111-4111-8111-111111111111',
    progress_method: 'weighted_milestone',
    payment_method: 'termin',
    pic_user_id: 'pic-01',
    nilai: 150000000,
    contract_mulai: '2026-01-01',
    contract_selesai: '2026-12-31',
    contract_mata_uang: 'IDR',
};

describe('evaluateForm', () => {
    it('isian kosong → 0% dan semua bagian belum lengkap', () => {
        const result = evaluateForm({});
        assert.equal(result.percent, 0);
        assert.equal(result.total, 9);
        assert.ok(result.sections.every((section) => !section.complete));
    });

    it('isian lengkap → maks. 90%', () => {
        const result = evaluateForm(FULL);
        assert.equal(result.percent, 90);
        assert.equal(result.filled, 9);
        assert.ok(result.sections.every((section) => section.complete));
    });

    it('nilai nol dianggap kosong', () => {
        const result = evaluateForm({ ...FULL, nilai: 0 });
        assert.deepEqual(result.sections.find((section) => section.key === 'nilai')?.missing, ['Nilai kontrak']);
    });
});

describe('validateForSave', () => {
    it('draf hanya butuh judul, tetapi menolak rentang tanggal terbalik', () => {
        assert.equal(validateForSave({ contract_title: 'A' }, 'draft'), null);
        assert.match(String(validateForSave({ contract_title: '  ' }, 'draft')), /Judul/);
        assert.match(
            String(validateForSave({
                contract_title: 'A',
                contract_mulai: '2026-05-02',
                contract_selesai: '2026-05-01',
            }, 'draft')),
            /selesai/,
        );
    });

    it('lanjut menolak bagian wajib yang kosong dan mata uang yang bukan tiga huruf', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        assert.match(String(validateForSave({ ...FULL, contract_type: '' }, 'lanjut')), /Jenis/);
        assert.match(String(validateForSave({ ...FULL, pic_user_id: '' }, 'lanjut')), /Penanggung jawab/);
        assert.match(String(validateForSave({ ...FULL, nilai: 0 }, 'lanjut')), /Nilai/);
        assert.match(String(validateForSave({ ...FULL, contract_mata_uang: 'RUPIAH' }, 'lanjut')), /Mata uang/);
        assert.match(
            String(validateForSave({
                ...FULL,
                contract_garansi_mulai: '2027-02-01',
                contract_garansi_selesai: '2027-01-01',
            }, 'lanjut')),
            /garansi/,
        );
    });
});
