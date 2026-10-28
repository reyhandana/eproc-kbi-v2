import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, type PlanFormValues } from './form-rules.js';

/** Semua 12 isian lengkap. */
const FULL: PlanFormValues = {
    plan_tahun: 2026,
    organisasi_id: '9af62bab-9128-fa8c-17bc-1a78c6c0b132',
    plan_item_unit: 'Direktorat Pengadaan',
    plan_item_nama: 'Pengadaan Laptop',
    plan_item_pic: 'Rina',
    jenis_pengadaan_id: '11111111-1111-4111-8111-111111111111',
    metode_id: '22222222-2222-4222-8222-222222222222',
    plan_item_sumber_anggaran: 'RKAP 2026',
    plan_item_pagu: 850000000,
    plan_item_tgl_mulai_pengadaan: '2026-10-15',
    plan_item_tgl_selesai_pengadaan: '2026-11-10',
    plan_item_tgl_target_kontrak: '2026-11-20',
    plan_item_uraian: 'Pengadaan 50 unit laptop',
};

describe('evaluateForm', () => {
    it('form kosong = 0% dan semua bagian tidak lengkap', () => {
        const r = evaluateForm({});
        assert.equal(r.percent, 0);
        assert.equal(r.filled, 0);
        assert.equal(r.total, 12);
        assert.ok(r.sections.every((s) => !s.complete));
    });

    it('form lengkap = 90% (10% dicadangkan untuk dokumen), hitungan per bagian sesuai desain', () => {
        const r = evaluateForm(FULL);
        assert.equal(r.percent, 90);
        assert.deepEqual(
            r.sections.map((s) => `${s.filled}/${s.total}`),
            ['4/4', '3/3', '1/1', '3/3', '1/1'],
        );
        assert.ok(r.sections.every((s) => s.complete && s.missing.length === 0));
    });

    it('mencatat field kosong per bagian; teks spasi dan pagu 0 dianggap kosong', () => {
        const r = evaluateForm({ ...FULL, plan_item_pic: '   ', plan_item_pagu: 0 });
        assert.deepEqual(r.sections[0].missing, ['Penanggung Jawab']);
        assert.deepEqual(r.sections[2].missing, ['Pagu']);
        assert.equal(r.filled, 10);
        assert.equal(r.percent, Math.round((10 / 12) * 90));
    });
});

describe('validateForSave', () => {
    it('draft: hanya tahun, nama, pagu ≥ 0', () => {
        assert.equal(validateForSave({ plan_tahun: 2026, plan_item_nama: 'X', plan_item_pagu: 0 }, 'draft'), null);
        const missingTahun = validateForSave({ plan_item_nama: 'X', plan_item_pagu: 1 }, 'draft') ?? '';
        assert.match(missingTahun, /Lengkapi isian yang wajib/);
        assert.match(missingTahun, /Tahun/);
        assert.match(validateForSave({ plan_tahun: 2026, plan_item_pagu: 1 }, 'draft') ?? '', /Nama/);
        assert.match(validateForSave({ plan_tahun: 2026, plan_item_nama: 'X' }, 'draft') ?? '', /Pagu/);
        assert.match(validateForSave({ plan_tahun: 2026, plan_item_nama: 'X', plan_item_pagu: -5 }, 'draft') ?? '', /Pagu/);
    });

    it('lanjut: semua 12 isian wajib dan pesan menyebut yang kurang', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        const msg = validateForSave({ ...FULL, plan_item_uraian: '', metode_id: null }, 'lanjut') ?? '';
        assert.match(msg, /^Lengkapi isian yang wajib:/);
        assert.match(msg, /Saran Metode Pengadaan/);
        assert.match(msg, /Uraian Singkat/);
        assert.doesNotMatch(msg, /Nama Paket/);
    });

    it('lanjut: pagu 0 ditolak', () => {
        assert.match(validateForSave({ ...FULL, plan_item_pagu: 0 }, 'lanjut') ?? '', /Pagu/);
    });
});
