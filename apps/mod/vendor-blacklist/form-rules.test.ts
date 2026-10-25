import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

const vendorId = '11111111-1111-4111-8111-111111111111';
const bukti = `/storage/vendor/${vendorId}/dokumen_1_ab.pdf`;

describe('vendor-blacklist form-rules', () => {
    it('evaluateForm naik saat isian wajib terisi', () => {
        const kosong = evaluateForm({});
        assert.equal(kosong.valid, false);
        assert.equal(kosong.percent, 0);
        const penuh = evaluateForm({
            vendor_id: vendorId,
            jenis: 'sementara',
            alasan: 'Wanprestasi',
            mulai: '2026-01-01',
            selesai: '2026-06-01',
            bukti_path: bukti,
        });
        assert.equal(penuh.valid, true);
        assert.equal(penuh.percent, 100);
    });

    it('validateForSave menolak bukti dan periode', () => {
        assert.match(
            validateForSave({
                vendor_id: vendorId,
                jenis: 'sementara',
                alasan: 'Wanprestasi',
                mulai: '2026-01-01',
                selesai: '',
                bukti_path: bukti,
            }) ?? '',
            /tanggal berakhir/i,
        );
        assert.equal(
            validateForSave({
                vendor_id: vendorId,
                jenis: 'permanen',
                alasan: 'Wanprestasi berulang',
                mulai: '2026-01-01',
                bukti_path: bukti,
            }),
            null,
        );
    });
});
