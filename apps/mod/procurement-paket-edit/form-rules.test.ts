import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    evaluateForm,
    validateForSave,
    validateItemPr,
    validateStepInformasi,
    validateStepKonsolidasi,
} from './form-rules.js';

/** Isian lengkap untuk uji. */
const FULL = {
    proc_req_judul: 'Pengadaan ATK',
    tahun_anggaran: 2026,
    organisasi_id: 'org-1',
    item_count: 2,
    alokasi_valid: true,
    metode_id: 'm1',
    jenis_pengadaan_id: 'j1',
    kategori: 'Barang',
    proc_req_prioritas: 'Sedang',
    jenis_kontrak: 'harga-satuan',
    pagu: 1000,
    hps: 900,
    sumber_anggaran: 'RKAT 2026',
    pic_user_id: 'u1',
    tahap_count: 3,
    persyaratan_count: 2,
    tim_count: 1,
    vendor_count: 2,
};

describe('evaluateForm', () => {
    it('kosong → 0%, lengkap → 100%', () => {
        const kosong = evaluateForm({});
        assert.equal(kosong.percent, 0);
        assert.equal(kosong.total, 14); // konsolidasi 2 + informasi 7 + jadwal 2 + pic 1 + vendor 1 + review 1
        assert.ok(kosong.sections.every((s) => !s.complete));
        const penuh = evaluateForm(FULL);
        assert.equal(penuh.percent, 100);
        assert.ok(penuh.sections.every((s) => s.complete));
    });
    it('hitungan nol dan flag false dianggap kosong', () => {
        const r = evaluateForm({ ...FULL, item_count: 0, alokasi_valid: false, hps: 0 });
        assert.deepEqual(
            r.sections.find((s) => s.key === 'konsolidasi')?.missing,
            ['Minimal satu item PR', 'Jumlah alokasi lebih dari nol'],
        );
        assert.ok(r.sections.find((s) => s.key === 'review')?.missing?.includes('Estimasi HPS (dari item)'));
    });
});

describe('validateStepInformasi', () => {
    it('menolak field wajib kosong', () => {
        assert.match(String(validateStepInformasi({})), /Nama Kegiatan/);
        assert.match(String(validateStepInformasi({ proc_req_judul: 'A' })), /Jenis pengadaan/);
        assert.equal(
            validateStepInformasi({
                proc_req_judul: 'A',
                jenis_pengadaan_id: 'j1',
                kategori: 'Barang',
                proc_req_prioritas: 'Sedang',
                metode_id: 'm1',
                sumber_anggaran: 'RKAT',
            }),
            null,
        );
    });
    it('mode multi: wajib lingkup lengkap, jenis header diabaikan', () => {
        assert.match(
            String(
                validateStepInformasi({
                    proc_req_judul: 'A',
                    struktur_lingkup: 'multi',
                    lingkup_error: 'Minimal satu ruang lingkup wajib ada.',
                    proc_req_prioritas: 'Sedang',
                    metode_id: 'm1',
                    sumber_anggaran: 'RKAT',
                }),
            ),
            /ruang lingkup/,
        );
        assert.equal(
            validateStepInformasi({
                proc_req_judul: 'A',
                struktur_lingkup: 'multi',
                lingkup_error: null,
                lingkup_ok: true,
                proc_req_prioritas: 'Sedang',
                metode_id: 'm1',
                sumber_anggaran: 'RKAT',
            }),
            null,
        );
    });
});

describe('validateStepKonsolidasi', () => {
    it('wajib item + alokasi valid', () => {
        assert.match(String(validateStepKonsolidasi({ item_count: 0 })), /item/);
        assert.equal(validateStepKonsolidasi({ item_count: 1, alokasi_valid: true }), null);
    });
});

describe('validateForSave', () => {
    it('draf: konsolidasi dulu lalu informasi', () => {
        assert.equal(
            validateForSave(
                {
                    proc_req_judul: 'A',
                    jenis_pengadaan_id: 'j1',
                    kategori: 'Barang',
                    proc_req_prioritas: 'Sedang',
                    metode_id: 'm1',
                    sumber_anggaran: 'RKAT',
                    item_count: 1,
                    alokasi_valid: true,
                },
                'draft',
            ),
            null,
        );
        assert.match(String(validateForSave({ proc_req_judul: 'A' }, 'draft')), /item/);
        assert.match(
            String(
                validateForSave(
                    {
                        proc_req_judul: ' ',
                        item_count: 1,
                        alokasi_valid: true,
                    },
                    'draft',
                ),
            ),
            /Nama Kegiatan/,
        );
    });
    it('lanjut: HPS > 0', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        assert.match(String(validateForSave({ ...FULL, hps: 0 }, 'lanjut')), /estimasi/i);
    });
});

describe('validateItemPr', () => {
    const ok = { nama: 'Laptop', harga_satuan: 100, sources: [{ qty_alokasi: 2, sisa_qty: 5 }] };
    it('item lengkap valid; sisa tak diketahui tidak membatasi', () => {
        assert.equal(validateItemPr(ok), null);
        assert.equal(validateItemPr({ ...ok, sources: [{ qty_alokasi: 9 }] }), null);
        assert.equal(validateItemPr({ ...ok, sources: [], qty: 2 }), null);
    });
    it('menolak nama kosong, total nol, dan harga negatif; boleh melebihi sisa PR; item tambahan pakai qty', () => {
        assert.match(validateItemPr({ ...ok, nama: ' ' }) ?? '', /Nama/);
        assert.equal(validateItemPr({ ...ok, sources: [{ qty_alokasi: 6, sisa_qty: 5 }] }), null);
        assert.match(validateItemPr({ ...ok, sources: [{ qty_alokasi: 0, sisa_qty: 5 }] }) ?? '', /lebih dari nol/);
        assert.match(validateItemPr({ ...ok, harga_satuan: -1 }) ?? '', /Harga/);
        assert.equal(validateItemPr({ nama: 'Kabel', harga_satuan: 10, qty: 3, sources: [] }), null);
        assert.match(validateItemPr({ nama: 'Kabel', harga_satuan: 10, qty: 0, sources: [] }) ?? '', /lebih dari nol/);
    });
});
