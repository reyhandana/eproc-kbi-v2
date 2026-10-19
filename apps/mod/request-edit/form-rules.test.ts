import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, validateItemRincian } from './form-rules.js';

/** Isian lengkap untuk uji. */
const FULL = {
    request_judul: 'Pengadaan Laptop',
    request_tanggal: new Date(),
    organisasi_id: 'org-1',
    request_sumber_anggaran: 'CAPEX',
    request_pagu: 1000,
    total_hps: 900,
    request_lokasi: 'Jakarta',
    request_tgl_mulai_pengadaan: new Date('2026-06-01'),
    request_tgl_selesai_pengadaan: new Date('2026-12-31'),
    lingkup_lengkap: true,
};

describe('evaluateForm', () => {
    it('isian kosong → 0% dan semua bagian belum lengkap', () => {
        const r = evaluateForm({});
        assert.equal(r.percent, 0);
        assert.equal(r.total, 10);
        assert.ok(r.sections.every((s) => !s.complete));
    });
    it('isian lengkap → maks. 90%', () => {
        const r = evaluateForm(FULL);
        assert.equal(r.percent, 90);
        assert.ok(r.sections.every((s) => s.complete));
    });
    it('pagu/HPS nol dan flag false dianggap kosong', () => {
        const r = evaluateForm({ ...FULL, request_pagu: 0, total_hps: 0, lingkup_lengkap: false });
        assert.deepEqual(r.sections.find((s) => s.key === 'anggaran')?.missing, ['Pagu', 'HPS']);
        assert.equal(r.sections.find((s) => s.key === 'lingkup')?.complete, false);
    });
});

describe('validateForSave', () => {
    it('draf hanya butuh nama kegiatan', () => {
        assert.equal(validateForSave({ request_judul: 'A' }, 'draft'), null);
        assert.match(String(validateForSave({ request_judul: '  ' }, 'draft')), /Nama kegiatan/);
    });
    it('lanjut: lingkup lengkap dan HPS > 0', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        assert.match(String(validateForSave({ ...FULL, lingkup_lengkap: false }, 'lanjut')), /ruang lingkup/);
        assert.match(String(validateForSave({ ...FULL, total_hps: 0 }, 'lanjut')), /HPS/);
    });
    it('lanjut: menolak tanggal selesai sebelum mulai', () => {
        assert.match(
            String(
                validateForSave(
                    {
                        ...FULL,
                        request_tgl_mulai_pengadaan: new Date('2026-12-01'),
                        request_tgl_selesai_pengadaan: new Date('2026-06-01'),
                    },
                    'lanjut',
                ),
            ),
            /selesai/,
        );
    });
    it('lanjut: justifikasi wajib untuk penunjukan', () => {
        assert.match(
            String(validateForSave({ ...FULL, justifikasi_wajib: true, request_justifikasi: '' }, 'lanjut')),
            /Justifikasi/,
        );
        assert.equal(validateForSave({ ...FULL, justifikasi_wajib: true, request_justifikasi: 'x' }, 'lanjut'), null);
    });
});

describe('validateItemRincian', () => {
    const ok = { request_lingkup_item_nama: 'Laptop', request_lingkup_item_qty: 2, request_lingkup_item_harga_satuan: 15000000 };
    it('baris lengkap valid; harga boleh kosong', () => {
        assert.equal(validateItemRincian(ok), null);
        assert.equal(validateItemRincian({ ...ok, request_lingkup_item_harga_satuan: null }), null);
        // Draf: jumlah boleh kosong/nol.
        assert.equal(validateItemRincian({ ...ok, request_lingkup_item_qty: null }), null);
        assert.equal(validateItemRincian({ ...ok, request_lingkup_item_qty: 0 }), null);
    });
    it('menolak nama kosong, jumlah negatif/bukan angka, dan harga negatif', () => {
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_nama: '  ' }) ?? '', /Nama/);
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_qty: -1 }) ?? '', /Jumlah/);
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_qty: 'abc' }) ?? '', /Jumlah/);
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_harga_satuan: -5 }) ?? '', /Harga/);
    });
});
