import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { describe, it } from 'node:test';
import { buildBeritaAcaraDocx, crc32, xmlEscape, type BaDokumen } from './ba-docx.js';
import { defaultNomorBa, isEAanwijzing, normalizeBaInput, tanggalLabelId } from './ba-helpers.js';

/** Baca isi ZIP (via central directory) → peta nama → isi, sekaligus memverifikasi CRC. */
function bacaZip(buf: Buffer): Map<string, string> {
    const out = new Map<string, string>();
    const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.ok(eocd >= 0, 'EOCD ada');
    const jumlah = buf.readUInt16LE(eocd + 10);
    let p = buf.readUInt32LE(eocd + 16);
    for (let i = 0; i < jumlah; i += 1) {
        assert.equal(buf.readUInt32LE(p), 0x02014b50);
        const crc = buf.readUInt32LE(p + 16);
        const csize = buf.readUInt32LE(p + 20);
        const usize = buf.readUInt32LE(p + 24);
        const nlen = buf.readUInt16LE(p + 28);
        const off = buf.readUInt32LE(p + 42);
        const nama = buf.subarray(p + 46, p + 46 + nlen).toString('ascii');
        const lnlen = buf.readUInt16LE(off + 26);
        const data = buf.subarray(off + 30 + lnlen, off + 30 + lnlen + csize);
        const isi = inflateRawSync(data);
        assert.equal(isi.length, usize);
        assert.equal(crc32(isi), crc, `CRC ${nama}`);
        out.set(nama, isi.toString('utf8'));
        p += 46 + nlen;
    }
    return out;
}

/** Dokumen contoh. */
const contoh: BaDokumen = {
    nomor: 'BA/AANW-2026-0001',
    paketKode: 'PKT-001',
    paketJudul: 'Pengadaan <Server> & Jaringan',
    metodeLabel: 'E-Aanwijzing',
    tanggalLabel: 'Kamis, 22 Oktober 2026',
    tempat: 'Ruang daring',
    pembahasan: 'Baris satu\nBaris dua',
    kesimpulan: 'Disepakati.',
    peserta: [
        { nama: 'PT Alpha', hadir: true },
        { nama: 'PT Beta', hadir: false },
    ],
    butir: [{ penyedia: 'PT Alpha', pertanyaan: 'Apakah boleh?', jawaban: 'Boleh.' }],
    panitia: ['Budi'],
};

describe('crc32', () => {
    it('cocok dengan nilai baku', () => {
        assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
    });
});

describe('buildBeritaAcaraDocx', () => {
    it('menghasilkan paket docx valid berisi isi berita acara', () => {
        const zip = bacaZip(buildBeritaAcaraDocx(contoh));
        for (const n of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml']) assert.ok(zip.has(n), n);
        const doc = zip.get('word/document.xml')!;
        assert.ok(doc.includes('BERITA ACARA PENJELASAN PEKERJAAN (AANWIJZING)'));
        assert.ok(doc.includes('Pengadaan &lt;Server&gt; &amp; Jaringan'));
        assert.ok(doc.includes('PT Beta'));
        assert.ok(doc.includes('Tidak hadir'));
        assert.ok(doc.includes('Apakah boleh?'));
        assert.ok(doc.includes('<w:br/>'));
    });

    it('menangani tanpa butir dan tanpa pembahasan', () => {
        const doc = bacaZip(buildBeritaAcaraDocx({ ...contoh, butir: [], pembahasan: '', kesimpulan: '', panitia: [] })).get('word/document.xml')!;
        assert.ok(doc.includes('Tidak ada pertanyaan'));
        assert.ok(!doc.includes('Pembahasan'));
    });
});

describe('xmlEscape', () => {
    it('meloloskan karakter khusus', () => {
        assert.equal(xmlEscape('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    });
});

describe('normalizeBaInput', () => {
    it('offline: tempat wajib', () => {
        assert.throws(() => normalizeBaInput({ tempat: ' ' }, false));
    });
    it('offline: butir separuh terisi ditolak, baris kosong diabaikan', () => {
        assert.throws(() => normalizeBaInput({ tempat: 'R1', butir: [{ pertanyaan: 'x', jawaban: '' }] }, false));
        const r = normalizeBaInput({ tempat: 'R1', butir: [{ pertanyaan: '', jawaban: '' }, { pertanyaan: 'q', jawaban: 'a' }] }, false);
        assert.equal(r.butirManual.length, 1);
    });
    it('offline: kehadiran dinormalisasi', () => {
        const r = normalizeBaInput({ tempat: 'R1', peserta: [{ vendor_id: 'v1', hadir: true }, { vendor_id: '', hadir: true }] }, false);
        assert.deepEqual(r.peserta, [{ vendor_id: 'v1', hadir: true }]);
    });
    it('e-aanwijzing: tempat opsional, id forum unik, butir manual diabaikan', () => {
        const r = normalizeBaInput({ forum_ids: ['a', 'a', 'b'], butir: [{ pertanyaan: 'q', jawaban: 'a' }] }, true);
        assert.deepEqual(r.forumIds, ['a', 'b']);
        assert.equal(r.butirManual.length, 0);
    });
    it('menolak teks terlalu panjang', () => {
        assert.throws(() => normalizeBaInput({ tempat: 'R', pembahasan: 'x'.repeat(5001) }, false));
    });
});

describe('helper lain', () => {
    it('isEAanwijzing hanya hybrid', () => {
        assert.equal(isEAanwijzing('hybrid'), true);
        assert.equal(isEAanwijzing('offline'), false);
    });
    it('nomor bawaan', () => {
        assert.equal(defaultNomorBa('AANW-2026-0001', 'x'), 'BA/AANW-2026-0001');
        assert.equal(defaultNomorBa('', 'abcdef123456'), 'BA/AANWIJZING/ABCDEF12');
    });
    it('tanggal Indonesia', () => {
        assert.equal(tanggalLabelId('2026-10-22T03:00:00Z'), 'Kamis, 22 Oktober 2026');
    });
});
