import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { groupActivityFeed, phraseActivityLine } from './requestActivityFeed.ts';

describe('phraseActivityLine', () => {
    it('mengubah judul pasif menjadi frasa aktor', () => {
        assert.equal(phraseActivityLine({ judul: 'Lampiran ditambahkan' }), 'Menambahkan lampiran');
        assert.equal(phraseActivityLine({ judul: 'Data request diperbarui' }), 'Memperbarui data request');
        assert.equal(phraseActivityLine({ aksi: 'approval_approve', judul: 'Atasan disetujui' }), 'Menyetujui request');
    });
});

describe('groupActivityFeed', () => {
    it('mengelompokkan baris berurutan per aktor dan memberi tanggal di setiap kegiatan', () => {
        const groups = groupActivityFeed([
            { aktor_nama: 'Tono Wibowo', judul: 'Lampiran ditambahkan', waktu: '2026-10-28T12:09:00' },
            { aktor_nama: 'Tono Wibowo', judul: 'Data request diperbarui', waktu: '2026-10-28T12:18:00' },
            { aktor_nama: 'Tono Wibowo', judul: 'Data request diperbarui', waktu: '2026-10-28T12:19:00' },
            {
                aktor_nama: 'Siti Aminah',
                aksi: 'approval_approve',
                judul: 'Atasan disetujui',
                waktu: '2026-10-29T09:00:00',
            },
        ]);
        assert.equal(groups.length, 2);
        assert.equal(groups[0].aktor, 'Tono Wibowo');
        assert.equal(groups[0].lines.length, 3);
        assert.equal(groups[0].lines[0].text, 'Menambahkan lampiran');
        assert.ok(groups[0].lines[0].dateLabel);
        assert.equal(groups[0].lines[1].text, 'Memperbarui data request');
        assert.ok(groups[0].lines[1].dateLabel);
        assert.ok(groups[0].lines[2].dateLabel);
        assert.equal(groups[1].aktor, 'Siti Aminah');
        assert.equal(groups[1].lines[0].text, 'Menyetujui request');
        assert.ok(groups[1].lines[0].dateLabel);
    });
});
