import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAlurFlags, parseJenisDokumenPicks, parseLevelPayload, planReorder } from './alur-helpers.js';

/** UUID contoh valid untuk referensi langkah. */
const UID = '11111111-1111-4111-8111-111111111111';
const UID2 = '22222222-2222-4222-8222-222222222222';

describe('parseLevelPayload', () => {
    it('Level menyimpan organisasi_level_id dan mengosongkan referensi lain', () => {
        const p = parseLevelPayload({
            alur_step: 'Level',
            alur_level_deskripsi: 'Periksa berkas',
            organisasi_level_id: UID,
            organisasi_id: UID2,
            jabatan_id: UID2,
            pilihan_flag: 'x',
        });
        assert.equal(p.organisasi_level_id, UID);
        assert.equal(p.organisasi_id, null);
        assert.equal(p.jabatan_id, null);
        assert.equal(p.pilihan_flag, null);
        assert.equal(p.alur_aksi, 'next');
        assert.equal(p.alur_level_active, 1);
    });

    it('Jabatan wajib jabatan_id', () => {
        assert.throws(() =>
            parseLevelPayload({ alur_step: 'Jabatan', alur_level_deskripsi: 'Setujui', organisasi_id: UID }),
        );
    });

    it('menolak deskripsi < 3 karakter, tipe dan aksi tidak dikenal', () => {
        assert.throws(() => parseLevelPayload({ alur_step: 'Pilihan', alur_level_deskripsi: 'ab', pilihan_flag: 'p' }));
        assert.throws(() => parseLevelPayload({ alur_step: 'Lain', alur_level_deskripsi: 'abc' }));
        assert.throws(() =>
            parseLevelPayload({ alur_step: 'Pilihan', alur_level_deskripsi: 'abc', pilihan_flag: 'p', alur_aksi: 'x' }),
        );
    });

    it('flag centang string 1/0 dan boolean dikonversi ke 0/1', () => {
        const p = parseLevelPayload({
            alur_step: 'Organisasi',
            alur_level_deskripsi: 'Tembusan',
            organisasi_id: UID,
            approval: '1',
            tembusan: true,
            sign: '0',
            alur_level_active: false,
        });
        assert.deepEqual([p.approval, p.tembusan, p.sign, p.alur_level_active], [1, 1, 0, 0]);
    });
});

describe('parseAlurFlags', () => {
    it('menormalkan, membuang duplikat dan kosong', () => {
        assert.deepEqual(parseAlurFlags([' Surat Masuk ', 'surat-masuk', '', 'plan']), ['surat-masuk', 'plan']);
    });
    it('menerima string JSON atau dipisah koma', () => {
        assert.deepEqual(parseAlurFlags('["a","b"]'), ['a', 'b']);
        assert.deepEqual(parseAlurFlags('a, b'), ['a', 'b']);
    });
    it('menolak karakter tidak valid', () => {
        assert.throws(() => parseAlurFlags(['a;drop']));
    });
});

describe('parseJenisDokumenPicks', () => {
    it('membuang id ganda dan membaca as_default', () => {
        const r = parseJenisDokumenPicks([
            { jenis_dokumen_id: UID, as_default: 1 },
            { jenis_dokumen_id: UID, as_default: 0 },
            { jenis_dokumen_id: UID2 },
        ]);
        assert.deepEqual(r, [
            { jenis_dokumen_id: UID, as_default: true },
            { jenis_dokumen_id: UID2, as_default: false },
        ]);
    });
});

describe('planReorder', () => {
    it('renumber 1..n bila himpunan id sama', () => {
        assert.deepEqual(planReorder([UID2, UID], [UID, UID2]), [
            { id: UID2, sort: 1 },
            { id: UID, sort: 2 },
        ]);
    });
    it('menolak id asing, kurang, atau ganda', () => {
        assert.throws(() => planReorder([UID], [UID, UID2]));
        assert.throws(() => planReorder([UID, UID], [UID, UID2]));
        assert.throws(() => planReorder([UID, 'x'], [UID, UID2]));
        assert.throws(() => planReorder([], []));
    });
});
