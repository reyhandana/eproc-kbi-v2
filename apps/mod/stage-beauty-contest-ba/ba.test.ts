import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { describe, it } from 'node:test';
import { buildBeritaAcaraDocx, crc32, xmlEscape, type BaDokumen } from './ba-docx.js';
import { BA_STATUS_BOLEH, bolehDibuat, defaultNomorBa, kehadiranLabel, normalizeBaInput, tanggalLabelId, waktuLabelId } from './ba-helpers.js';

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
    nomor: 'BA/BC-2026-0001',
    paketKode: 'PKT-001',
    paketJudul: 'Pengadaan <Server> & Jaringan',
    metodeLabel: 'Onsite',
    tanggalLabel: 'Kamis, 22 Oktober 2026',
    tempat: 'Ruang rapat',
    penyedia: 'PT Alpha',
    kehadiranLabel: 'Hadir',
    waktuLabel: '22 Okt 2026 10.00 s.d. 22 Okt 2026 11.00',
    penilaian: { skor: 88.5, catatan: 'Presentasi baik', jadwal: null },
    pembahasan: 'Baris satu\nBaris dua',
    kesimpulan: 'Disepakati.',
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
        assert.ok(doc.includes('BERITA ACARA PRESENTASI (BEAUTY CONTEST)'));
        assert.ok(doc.includes('Pengadaan &lt;Server&gt; &amp; Jaringan'));
        assert.ok(doc.includes('PT Alpha'));
        assert.ok(doc.includes('88.5'));
        assert.ok(doc.includes('Presentasi baik'));
        assert.ok(doc.includes('<w:br/>'));
    });

    it('menangani tanpa skor, pembahasan, kesimpulan, dan panitia', () => {
        const doc = bacaZip(
            buildBeritaAcaraDocx({ ...contoh, penilaian: { skor: null, catatan: '', jadwal: null }, pembahasan: '', kesimpulan: '', panitia: [] }),
        ).get('word/document.xml')!;
        assert.ok(!doc.includes('Pembahasan'));
        assert.ok(!doc.includes('Kesimpulan'));
        assert.ok(!doc.includes('Tim Pengadaan'));
    });
});

describe('xmlEscape', () => {
    it('meloloskan karakter khusus', () => {
        assert.equal(xmlEscape('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    });
});

describe('normalizeBaInput', () => {
    it('tempat wajib', () => {
        assert.throws(() => normalizeBaInput({ tempat: ' ' }));
    });
    it('isian dipangkas', () => {
        const r = normalizeBaInput({ tempat: ' R1 ', nomor: ' BA/1 ', pembahasan: ' p ', kesimpulan: ' k ' });
        assert.deepEqual(r, { nomor: 'BA/1', tempat: 'R1', pembahasan: 'p', kesimpulan: 'k' });
    });
    it('menolak teks terlalu panjang', () => {
        assert.throws(() => normalizeBaInput({ tempat: 'R', pembahasan: 'x'.repeat(5001) }));
    });
});

describe('bolehDibuat', () => {
    it('hanya setelah sesi ditandai selesai', () => {
        for (const s of BA_STATUS_BOLEH) assert.equal(bolehDibuat(s).ok, true);
        assert.equal(bolehDibuat('berlangsung').ok, false);
        assert.equal(bolehDibuat('dijadwalkan').ok, false);
        assert.equal(bolehDibuat('dibatalkan').ok, false);
        assert.ok(bolehDibuat('dibatalkan').alasan);
    });
});

describe('helper lain', () => {
    it('nomor bawaan', () => {
        assert.equal(defaultNomorBa('BC-2026-0001', 'x'), 'BA/BC-2026-0001');
        assert.equal(defaultNomorBa('', 'abcdef123456'), 'BA/BEAUTY-CONTEST/ABCDEF12');
    });
    it('label kehadiran', () => {
        assert.equal(kehadiranLabel('hadir'), 'Hadir');
        assert.equal(kehadiranLabel(null), 'Belum presensi');
    });
    it('tanggal Indonesia', () => {
        assert.equal(tanggalLabelId('2026-10-22T03:00:00Z'), 'Kamis, 22 Oktober 2026');
        assert.equal(waktuLabelId(null), '-');
    });
});
